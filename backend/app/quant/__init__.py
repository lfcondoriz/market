"""
app.quant - Quantitative and Financial Engineering Domain Package
Pure deterministic mathematical models for Funding Carry, Statistical Metrics, and Arbitrage.
"""

from app.quant.arbitrage_calc import (
    ArbitrageMetrics,
    StrategyDirection,
    calculate_delta_neutral_arbitrage,
)
from app.quant.carry_metrics import (
    FundingTrend,
    calculate_annualized_apr,
    calculate_breakeven_days,
    calculate_breakeven_hours,
    calculate_carry_quality_score,
    calculate_decay_ratio,
    calculate_intervals_per_day,
    detect_funding_trend,
)

__all__ = [
    "ArbitrageMetrics",
    "StrategyDirection",
    "calculate_delta_neutral_arbitrage",
    "FundingTrend",
    "calculate_annualized_apr",
    "calculate_breakeven_days",
    "calculate_breakeven_hours",
    "calculate_carry_quality_score",
    "calculate_decay_ratio",
    "calculate_intervals_per_day",
    "detect_funding_trend",
]
