import pytest
from app.quant.carry_metrics import (
    calculate_annualized_apr,
    calculate_breakeven_days,
    calculate_breakeven_hours,
    calculate_carry_quality_score,
    calculate_decay_ratio,
    calculate_intervals_per_day,
    detect_funding_trend,
)


def test_calculate_intervals_per_day():
    assert calculate_intervals_per_day(480) == 3.0
    assert calculate_intervals_per_day(240) == 6.0
    assert calculate_intervals_per_day(60) == 24.0
    assert calculate_intervals_per_day(None) == 3.0
    assert calculate_intervals_per_day(0) == 3.0


def test_calculate_annualized_apr():
    # 0.01% every 8h -> 0.01 * 3 * 365 = 10.95%
    assert calculate_annualized_apr(0.01, 480) == 10.95
    # Negative rate: -0.0457% every 8h -> -50.04%
    assert calculate_annualized_apr(-0.0457, 480) == -50.04
    # Zero rate
    assert calculate_annualized_apr(0.0, 480) == 0.0


def test_calculate_breakeven_hours():
    # Rate of 0.10% absorbs 0.10% total fee in exactly 1 cycle (8.0 hours)
    assert calculate_breakeven_hours(0.10, total_roundtrip_fee_pct=0.10, interval_minutes=480) == 8.0
    # Rate of 0.05% takes 2 cycles (16.0 hours)
    assert calculate_breakeven_hours(0.05, total_roundtrip_fee_pct=0.10, interval_minutes=480) == 16.0
    # Negative rate absorbs same fee magnitude in earning direction
    assert calculate_breakeven_hours(-0.05, total_roundtrip_fee_pct=0.10, interval_minutes=480) == 16.0
    # Zero rate cannot break even
    assert calculate_breakeven_hours(0.0) is None
    assert calculate_breakeven_hours(1e-9) is None


def test_calculate_breakeven_days():
    # 0.10% per cut, 3 cuts/day -> 0.30%/day -> 0.10 / 0.30 = 0.3 days
    assert calculate_breakeven_days(0.10, total_roundtrip_fee_pct=0.10, interval_minutes=480) == 0.3
    # Negative rate cannot break even via positive days
    assert calculate_breakeven_days(-0.05) is None
    assert calculate_breakeven_days(0.0) is None


def test_calculate_decay_ratio():
    assert calculate_decay_ratio(0.15, 0.10) == 1.5
    assert calculate_decay_ratio(0.05, 0.10) == 0.5
    assert calculate_decay_ratio(None, 0.10) == 1.0
    assert calculate_decay_ratio(0.10, 0.0) == 1.0
    assert calculate_decay_ratio(0.10, None) == 1.0


def test_detect_funding_trend():
    # Low consistency -> REVERSAL_RISK
    assert detect_funding_trend(0.05, 0.05, 0.05, pos_ratio_pct=60.0) == "REVERSAL_RISK"

    # Sudden sign change -> REVERSAL_RISK
    assert detect_funding_trend(0.05, -0.02, 0.03, pos_ratio_pct=95.0) == "REVERSAL_RISK"
    assert detect_funding_trend(0.05, 0.02, -0.01, pos_ratio_pct=95.0) == "REVERSAL_RISK"

    # Decay ratio based
    assert detect_funding_trend(0.05, 0.05, 0.05, pos_ratio_pct=95.0, decay_ratio=0.50) == "DECAYING"
    assert detect_funding_trend(0.05, 0.05, 0.05, pos_ratio_pct=95.0, decay_ratio=1.45) == "ACCELERATING"
    assert detect_funding_trend(0.05, 0.05, 0.05, pos_ratio_pct=95.0, decay_ratio=1.0) == "STEADY"


def test_calculate_carry_quality_score():
    # Top-tier asset (high consistency 95%, good Sharpe, positive median, positive 24h sum)
    high_score = calculate_carry_quality_score(
        pos_ratio_pct=95.0,
        avg_total=0.08,
        std_dev=0.04,
        median_7d_pct=0.09,
        sum_24h_pct=0.25,
    )
    assert 70.0 <= high_score <= 100.0

    # Toxic asset (negative median and negative 24h sum)
    low_score = calculate_carry_quality_score(
        pos_ratio_pct=40.0,
        avg_total=-0.05,
        std_dev=0.10,
        median_7d_pct=-0.02,
        sum_24h_pct=-0.15,
    )
    assert low_score == 0.0

    # Boundary tests (always between 0.0 and 100.0)
    assert 0.0 <= calculate_carry_quality_score(None, None, None, None, None) <= 100.0
    assert 0.0 <= calculate_carry_quality_score(100.0, 10.0, 0.01, 10.0, 10.0) <= 100.0
