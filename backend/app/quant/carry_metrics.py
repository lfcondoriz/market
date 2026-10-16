"""
carry_metrics.py - Pure Quantitative Domain Logic for Funding Carry Analysis
Zero database or network dependencies.
Deterministic, robust, and unit-tested mathematical algorithms.
"""

from typing import Literal

FundingTrend = Literal["STEADY", "ACCELERATING", "DECAYING", "REVERSAL_RISK"]


def calculate_intervals_per_day(interval_minutes: int | None = 480) -> float:
    """Returns number of funding intervals per 24-hour day."""
    mins = interval_minutes if (interval_minutes and interval_minutes > 0) else 480
    return round(1440.0 / mins, 2)


def calculate_annualized_apr(rate_pct: float, interval_minutes: int | None = 480) -> float:
    """
    Annualized simple APR (%) based on the funding interval.
    Example: +0.01% every 8h -> 0.01 * 3 * 365 = 10.95% APR.
    """
    intervals_per_day = calculate_intervals_per_day(interval_minutes)
    return round(rate_pct * intervals_per_day * 365.0, 2)


def calculate_breakeven_hours(
    rate_pct: float,
    total_roundtrip_fee_pct: float = 0.10,
    interval_minutes: int | None = 480,
) -> float | None:
    """
    Calculates number of holding hours required for funding income to absorb total fees.
    Works for both positive and negative rates by using the absolute rate magnitude.
    Returns None if rate is 0.0.
    """
    if rate_pct == 0 or abs(rate_pct) < 1e-8:
        return None
    mins = interval_minutes if (interval_minutes and interval_minutes > 0) else 480
    intervals_needed = total_roundtrip_fee_pct / abs(rate_pct)
    hours = intervals_needed * (mins / 60.0)
    return round(hours, 1)


def calculate_breakeven_days(
    rate_pct: float,
    total_roundtrip_fee_pct: float = 0.10,
    interval_minutes: int | None = 480,
) -> float | None:
    """
    Calculates number of days needed to break even.
    Returns None if rate is <= 0.
    """
    if rate_pct <= 0:
        return None
    intervals_per_day = calculate_intervals_per_day(interval_minutes)
    daily_yield = rate_pct * intervals_per_day
    if daily_yield <= 0:
        return None
    return round(total_roundtrip_fee_pct / daily_yield, 1)


def calculate_decay_ratio(avg_24h: float | None, avg_7d: float | None) -> float:
    """
    Calculates the 24h to 7d rate ratio to detect acceleration or decay.
    Ratio > 1.30: ACCELERATING
    Ratio < 0.65: DECAYING
    Default / neutral: 1.0
    """
    if avg_7d is not None and avg_7d != 0 and avg_24h is not None:
        try:
            return round(avg_24h / avg_7d, 2)
        except ZeroDivisionError:
            return 1.0
    return 1.0


def detect_funding_trend(
    live_rate_pct: float,
    settled_rate_pct: float,
    median_7d_pct: float | None,
    pos_ratio_pct: float | None = None,
    decay_ratio: float | None = None,
) -> FundingTrend:
    """
    Microstructural funding trend detection based on sign consistency and decay ratio.
    """
    pos_ratio = pos_ratio_pct if pos_ratio_pct is not None else 100.0
    med_7d = median_7d_pct if median_7d_pct is not None else 0.0
    decay = decay_ratio if decay_ratio is not None else 1.0

    # Risk of imminent reversal:
    # 1. Historical consistency under 75%
    # 2. Or sudden sign divergence between settled, live, and 7d median
    if pos_ratio < 75.0 or (settled_rate_pct < 0 and med_7d > 0) or (med_7d < 0 and live_rate_pct > 0):
        return "REVERSAL_RISK"

    if decay < 0.65:
        return "DECAYING"
    if decay > 1.30:
        return "ACCELERATING"
    return "STEADY"


def calculate_carry_quality_score(
    pos_ratio_pct: float | None,
    avg_total: float | None,
    std_dev: float | None,
    median_7d_pct: float | None,
    sum_24h_pct: float | None,
) -> float:
    """
    Carry Quality Score (CQS) bounded in [0.0, 100.0].
    Evaluates historical sign consistency (35%), Sharpe-like stability (25%),
    weekly yield level (25%), and recent penalty/bonus (15%).
    """
    pos_ratio = (pos_ratio_pct or 0.0) / 100.0
    if pos_ratio >= 0.90:
        c1 = 35.0
    elif pos_ratio >= 0.80:
        c1 = 25.0
    elif pos_ratio >= 0.70:
        c1 = 15.0
    else:
        c1 = 0.0

    # Stability Sharpe-like component
    if std_dev is not None and std_dev > 0 and avg_total is not None:
        sharpe = (avg_total / std_dev) * 15.0
        c2 = min(25.0, max(0.0, sharpe))
    else:
        c2 = 10.0

    # 7D Median yield component
    if median_7d_pct is not None and median_7d_pct > 0:
        c3 = min(25.0, (median_7d_pct / 0.06) * 20.0)
    else:
        c3 = 0.0

    # Recent health penalty or bonus
    if (median_7d_pct is not None and median_7d_pct <= 0) or (sum_24h_pct is not None and sum_24h_pct < 0):
        c4 = -30.0
    else:
        c4 = 15.0

    score = c1 + c2 + c3 + c4
    return round(min(100.0, max(0.0, score)), 1)
