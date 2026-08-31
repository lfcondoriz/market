from datetime import datetime

from pydantic import BaseModel, ConfigDict


class FundingRatePoint(BaseModel):
    time: int  # Unix timestamp in seconds (TradingView Lightweight Charts format)
    timestamp_iso: datetime
    value: float  # Funding rate value as float for chart rendering
    funding_rate_percentage: float  # Percentage format (value * 100)

    model_config = ConfigDict(from_attributes=True)


class FundingRateHistoryResponse(BaseModel):
    category: str
    symbol: str
    count: int
    data: list[FundingRatePoint]


class FundingRateSummaryItem(BaseModel):
    symbol: str
    category: str
    symbol_type: str | None = None
    # Live estimated current rate from Bybit
    live_funding_rate: float
    live_funding_rate_pct: float
    live_annualized_apr_pct: float
    # Historical settled rate from last 8h cycle
    settled_funding_rate: float | None = None
    settled_funding_rate_pct: float | None = None
    settled_annualized_apr_pct: float | None = None
    # Legacy compatibility fields
    latest_funding_rate: float
    latest_funding_rate_pct: float
    annualized_apr_pct: float
    next_funding_time: datetime | None = None
    last_updated: datetime


class MarketSummaryResponse(BaseModel):
    total_symbols: int
    average_funding_rate_pct: float = 0.0
    average_apr_pct: float = 0.0
    top_positive: list[FundingRateSummaryItem] = []
    top_negative: list[FundingRateSummaryItem] = []
    items: list[FundingRateSummaryItem] = []
