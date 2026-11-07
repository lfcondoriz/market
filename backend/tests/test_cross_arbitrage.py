import pytest
from app.quant.cross_arbitrage_calc import (
    calculate_cross_arbitrage,
    get_effective_fee_rate,
)


def test_effective_fee_rate():
    # Quantfury is always 0
    assert get_effective_fee_rate("quantfury", "market") == 0.0
    assert get_effective_fee_rate("quantfury", "limit") == 0.0

    # Bybit: maker 0.02%, taker 0.055%
    assert pytest.approx(get_effective_fee_rate("bybit", "market", 0.0), 1e-6) == 0.00055
    assert pytest.approx(get_effective_fee_rate("bybit", "limit", 0.0), 1e-6) == 0.00020

    # Bybit with 45% referral discount
    assert pytest.approx(get_effective_fee_rate("bybit", "market", 45.0), 1e-6) == 0.00055 * 0.55
    assert pytest.approx(get_effective_fee_rate("bybit", "limit", 45.0), 1e-6) == 0.00020 * 0.55


def test_calculate_cross_arbitrage_market_mode():
    # Coin X:
    # Long on BingX (lower funding 0.01% per 8h), Ask: 100.05, Bid: 99.95
    # Short on Bybit (higher funding 0.05% per 8h), Ask: 100.10, Bid: 100.00
    res = calculate_cross_arbitrage(
        long_exchange="bingx",
        short_exchange="bybit",
        long_bid=99.95,
        long_ask=100.05,
        short_bid=100.00,
        short_ask=100.10,
        funding_rate_long_raw=0.0001,  # 0.01%
        funding_rate_short_raw=0.0005,  # 0.05%
        interval_long_hours=8,
        interval_short_hours=8,
        execution_mode="market",
        capital_usd=10000.0,
        leverage=1,
        referral_discount_pct=0.0,
    )

    # In market mode:
    # Long enters at Ask (100.05) and exits at Bid (99.95) -> -0.10 spread loss on long
    # Short enters at Bid (100.00) and exits at Ask (100.10) -> -0.10 spread loss on short
    # Total spread = -0.20 USD
    assert res.price_long_in == 100.05
    assert res.price_short_in == 100.00
    assert pytest.approx(res.spread_total_usd, 1e-4) == -0.20

    # Net Funding Spread 8h = 0.05% - 0.01% = 0.04%
    assert pytest.approx(res.funding_spread_8h_pct, 1e-4) == 0.04
    assert pytest.approx(res.funding_spread_24h_pct, 1e-4) == 0.12
    assert pytest.approx(res.funding_spread_apr_pct, 1e-2) == 43.80

    # Commissions:
    # BingX taker roundtrip: (100.05 + 99.95) * 0.00050 = 200.0 * 0.0005 = 0.10 USD
    # Bybit taker roundtrip: (100.00 + 100.10) * 0.00055 = 200.1 * 0.00055 = 0.110055 USD
    assert pytest.approx(res.fee_long_roundtrip_usd, 1e-4) == 0.10
    assert pytest.approx(res.fee_short_roundtrip_usd, 1e-4) == 0.1101
    assert pytest.approx(res.fee_total_usd, 1e-4) == 0.2101

    # Units on 10,000 USD (5,000 per leg at 1x) -> ~50 units
    assert pytest.approx(res.margin_long_usd, 1e-2) == 5000.0
    assert pytest.approx(res.margin_short_usd, 1e-2) == 5000.0
    assert pytest.approx(res.notional_per_leg_usd, 1e-2) == 5000.0


def test_calculate_cross_arbitrage_limit_mode():
    # Same prices in limit mode:
    # Long enters at Bid (99.95), exits at Ask (100.05)
    # Short enters at Ask (100.10), exits at Bid (100.00)
    res = calculate_cross_arbitrage(
        long_exchange="bingx",
        short_exchange="bybit",
        long_bid=99.95,
        long_ask=100.05,
        short_bid=100.00,
        short_ask=100.10,
        funding_rate_long_raw=0.0001,
        funding_rate_short_raw=0.0005,
        interval_long_hours=8,
        interval_short_hours=8,
        execution_mode="limit",
        capital_usd=10000.0,
        leverage=2,  # 2x leverage
        referral_discount_pct=0.0,
    )

    # In limit mode:
    # Basis in = 100.10 - 99.95 = +0.15 USD
    # Basis out = 100.05 - 100.00 = +0.05 USD
    # Total spread = +0.20 USD (captured spread!)
    assert res.price_long_in == 99.95
    assert res.price_short_in == 100.10
    assert pytest.approx(res.spread_total_usd, 1e-4) == 0.20

    # Commissions use maker fees:
    # BingX maker roundtrip: (99.95 + 100.05) * 0.00020 = 0.04 USD
    # Bybit maker roundtrip: (100.10 + 100.00) * 0.00020 = 0.04 USD
    assert pytest.approx(res.fee_total_usd, 1e-4) == 0.08

    # In this case, captured spread (+0.20) > fee (0.08), so breakeven is 0 hours!
    assert res.breakeven_hours == 0.0

    # Leverage 2x: notional per leg = 5000 * 2 = 10,000 USD
    assert res.notional_per_leg_usd == 10000.0
    assert res.leverage == 2

    # Liquidation check for 2x leverage:
    # Short enters at 100.10, can rise by ~ (1/2 - 0.005) = 49.5% -> liq around 149.65
    assert res.liq_price_short is not None
    assert res.liq_price_short > 149.0
    assert pytest.approx(res.safety_buffer_pct, 1e-1) == 49.5


def test_cross_frequency_hyperliquid_vs_bybit():
    # Hyperliquid 1h funding vs Bybit 8h funding:
    # Long on Hyperliquid: funding is -0.0025% per 1 hour -> normalized to 8h: -0.020% (received!)
    # Short on Bybit: funding is +0.030% per 8 hours (received!)
    # Net Spread 8h = +0.030% - (-0.020%) = +0.050%
    res = calculate_cross_arbitrage(
        long_exchange="hyperliquid",
        short_exchange="bybit",
        long_bid=10.0,
        long_ask=10.01,
        short_bid=10.0,
        short_ask=10.01,
        funding_rate_long_raw=-0.000025,  # -0.0025% per 1h
        funding_rate_short_raw=0.000300,  # +0.0300% per 8h
        interval_long_hours=1,
        interval_short_hours=8,
        execution_mode="market",
        capital_usd=10000.0,
        leverage=1,
    )

    assert pytest.approx(res.funding_spread_8h_pct, 1e-4) == 0.05
    assert pytest.approx(res.funding_spread_24h_pct, 1e-4) == 0.15
    assert pytest.approx(res.funding_spread_apr_pct, 1e-2) == 54.75
