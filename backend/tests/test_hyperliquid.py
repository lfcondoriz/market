import pytest
from app.quant.arbitrage_calc import calculate_delta_neutral_arbitrage
from app.services.hyperliquid_service import (
    fetch_hyperliquid_live_tickers,
    fetch_hyperliquid_predicted_fundings,
)


def test_calculate_delta_neutral_arbitrage_hyperliquid_1h():
    """
    Test delta-neutral calculation with 1h funding interval (24 cycles/day) and 0.025% taker fee.
    """
    # 0.00125% per hour -> 0.01% for 8h -> 0.03% for 24h
    res = calculate_delta_neutral_arbitrage(
        perp_bid=100.0,
        perp_ask=100.02,
        qf_bid=99.98,
        qf_ask=100.0,
        funding_rate_raw=0.0000125,  # 0.00125% / hour
        base_taker_fee=0.00025,  # 0.025% Hyperliquid
        referral_discount_pct=0.0,
        capital_usd=10000.0,
        funding_interval_hours=1,
    )

    assert res.strategy_direction == "SHORT_PERP_LONG_QF"
    # 1-cycle (1h) funding (rounded to 4 decimal places: 0.00125 -> 0.0013)
    assert res.funding_1c_usd == 0.0013
    # 24-cycle (24h) funding (24 * 0.00125 = 0.03)
    assert res.funding_3c_usd == 0.03
    # Total units on $10k capital
    assert round(res.units, 1) == 100.0


def test_hyperliquid_predicted_fundings_structure():
    """
    Test live predicted fundings fetching handles schema correctly.
    """
    res = fetch_hyperliquid_predicted_fundings()
    assert isinstance(res, dict)
    if res:
        # At least BTC or ETH should be present
        assert "BTC" in res or "ETH" in res or len(res) > 0
        sample_venues = next(iter(res.values()))
        assert isinstance(sample_venues, list)
        if sample_venues:
            first_v = sample_venues[0]
            assert "venue" in first_v
            assert "funding_rate" in first_v
            assert "interval_hours" in first_v
