import pytest
from app.quant.arbitrage_calc import calculate_delta_neutral_arbitrage


def test_arbitrage_positive_funding_short_perp():
    # Example: Perp Bid=51.80, Perp Ask=51.85, QF Bid=51.70, QF Ask=51.74
    # Funding rate raw: +0.0017 (0.17%)
    res = calculate_delta_neutral_arbitrage(
        perp_bid=51.80,
        perp_ask=51.85,
        qf_bid=51.70,
        qf_ask=51.74,
        funding_rate_raw=0.0017,
        base_taker_fee=0.00055,
        referral_discount_pct=10.0,
        capital_usd=10000.0,
    )

    # Direction should be Short Perp + Long QF
    assert res.strategy_direction == "SHORT_PERP_LONG_QF"
    assert res.ref_price == 51.80
    assert res.spread_in_usd == round(51.80 - 51.74, 4)  # 0.06
    assert res.spread_out_usd == round(51.70 - 51.85, 4)  # -0.15
    assert res.spread_total_usd == round(0.06 - 0.15, 4)  # -0.09
    assert res.funding_1c_usd > 0
    assert res.units == round(10000.0 / 51.80, 4)
    assert res.total_funding_1c_usd > 0
    assert res.breakeven_cycles > 0


def test_arbitrage_negative_funding_long_perp():
    # Example: Funding is negative (-0.05% -> -0.0005)
    res = calculate_delta_neutral_arbitrage(
        perp_bid=188.80,
        perp_ask=189.10,
        qf_bid=189.00,
        qf_ask=189.05,
        funding_rate_raw=-0.0005,
        base_taker_fee=0.00055,
        referral_discount_pct=0.0,
        capital_usd=10000.0,
    )

    # Direction should invert to Long Perp + Short QF
    assert res.strategy_direction == "LONG_PERP_SHORT_QF"
    assert res.ref_price == 189.10  # buy perp at ask
    assert res.funding_1c_usd > 0  # Income is positive in earning direction
    assert res.breakeven_cycles > 0


def test_arbitrage_profitability_flags():
    # Extreme positive funding that overwhelms spread and fees in 1 cycle
    res_prof = calculate_delta_neutral_arbitrage(
        perp_bid=100.0,
        perp_ask=100.05,
        qf_bid=100.0,
        qf_ask=100.05,
        funding_rate_raw=0.02,  # 2.0% funding
        base_taker_fee=0.0005,
        capital_usd=10000.0,
    )
    assert res_prof.is_profitable_1c is True
    assert res_prof.is_profitable_3c is True
    assert res_prof.breakeven_cycles <= 1.0
    assert res_prof.total_net_1c_usd > 0

    # Tiny funding rate with wide spread that cannot profit in 1 cycle
    res_loss = calculate_delta_neutral_arbitrage(
        perp_bid=100.0,
        perp_ask=102.0,
        qf_bid=98.0,
        qf_ask=100.0,
        funding_rate_raw=0.0001,  # 0.01%
        base_taker_fee=0.0005,
        capital_usd=10000.0,
    )
    assert res_loss.is_profitable_1c is False
    assert res_loss.breakeven_cycles > 10.0
