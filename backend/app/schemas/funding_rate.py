from datetime import datetime

from pydantic import BaseModel, ConfigDict


class FundingRatePoint(BaseModel):
    time: int  # Unix timestamp in seconds (TradingView Lightweight Charts format)
    timestamp_iso: datetime
    value: float  # Funding rate value as float for chart rendering
    funding_rate: float | None = None  # Optional alias/backward compatibility
    funding_rate_percentage: float  # Percentage format (value * 100)

    model_config = ConfigDict(from_attributes=True)


class FundingRateHistoryResponse(BaseModel):
    exchange: str = "bybit"
    category: str
    symbol: str
    count: int
    data: list[FundingRatePoint]


class FundingRateSummaryItem(BaseModel):
    exchange: str = "bybit"
    symbol: str
    category: str
    symbol_type: str | None = None
    display_name: str | None = None
    api_symbol: str | None = None
    funding_interval: int | None = None  # Minutes between settlements (e.g. 480 for 8h, 240 for 4h, 60 for 1h)

    # Live market ticker fields (Bybit / BingX)
    last_price: float | None = None
    price_24h_pct: float | None = None
    turnover_24h: float | None = None  # 24h Volume in USDT
    volume_24h: float | None = None  # 24h Volume in Base Coin
    open_interest: float | None = None  # Contracts
    open_interest_value: float | None = None  # OI in USDT
    oi_vol_ratio: float | None = None  # Ratio OI / 24h Turnover
    is_market_closed: bool = False  # True when contract is outside trading hours and price is from last close

    # Live estimated rate
    live_funding_rate: float
    live_funding_rate_pct: float
    live_annualized_apr_pct: float

    # Settled 8h rate
    settled_funding_rate: float | None = None
    settled_funding_rate_pct: float | None = None
    settled_annualized_apr_pct: float | None = None

    # Real historical aggregations from database
    sum_7d_pct: float | None = None
    sum_30d_pct: float | None = None
    sum_90d_pct: float | None = None
    sum_180d_pct: float | None = None
    sum_1y_pct: float | None = None
    sum_total_pct: float | None = None
    avg_7d_pct: float | None = None
    avg_30d_pct: float | None = None
    avg_90d_pct: float | None = None
    avg_180d_pct: float | None = None
    avg_1y_pct: float | None = None
    avg_total_pct: float | None = None
    history_count: int | None = None

    # Quality & Risk Analytics
    pos_count: int | None = None
    neg_count: int | None = None
    zero_count: int | None = None
    pos_ratio_pct: float | None = None  # % of positive funding periods over active (non-zero)
    total_pos_ratio_pct: float | None = None  # % of positive funding over total historical
    history_days: float | None = None  # Track record in days
    funding_stddev: float | None = None  # Volatility of funding rate
    stability_score: float | None = None  # Funding Sharpe ratio (Mean / StdDev)
    break_even_days: float | None = None  # Days to recover 0.10% trading fee
    breakeven_hours: float | None = None  # Hours to recover trading fee

    # Advanced Microstructure & Predictive Metrics
    median_7d_pct: float | None = None  # Median funding rate over last 7 days
    median_30d_pct: float | None = None  # Median funding rate over last 30 days
    decay_ratio: float | None = None  # Ratio between last 24h avg and 7d avg
    funding_trend: str | None = None  # ACCELERATING, STEADY, DECAYING, REVERSAL_RISK
    recent_24h_sum_pct: float | None = None  # Sum of funding over last 24h
    recent_3d_sum_pct: float | None = None  # Sum of funding over last 3 days
    carry_quality_score: float | None = None  # Synthetic score (0-100) combining yield, stability & low friction

    # Compatibility fields
    latest_funding_rate: float
    latest_funding_rate_pct: float
    annualized_apr_pct: float
    next_funding_time: datetime | None = None
    last_updated: datetime


class MarketSummaryResponse(BaseModel):
    exchange: str = "all"
    total_symbols: int
    average_funding_rate_pct: float = 0.0
    average_apr_pct: float = 0.0
    top_positive: list[FundingRateSummaryItem] = []
    top_negative: list[FundingRateSummaryItem] = []
    items: list[FundingRateSummaryItem] = []


class ArbitrageLeg(BaseModel):
    exchange: str
    symbol: str
    last_price: float | None = None
    live_funding_rate_pct: float = 0.0
    live_annualized_apr_pct: float = 0.0
    settled_funding_rate_pct: float | None = None
    settled_annualized_apr_pct: float | None = None
    avg_30d_pct: float | None = None
    next_funding_time: datetime | None = None


class ArbitrageSpreadPoint(BaseModel):
    time: int
    timestamp_iso: datetime
    bybit_rate_pct: float | None = None
    bingx_rate_pct: float | None = None
    spread_pct: float  # bybit - bingx
    spread_apr_pct: float  # abs(bybit_apr - bingx_apr)


class FundingArbitrageResponse(BaseModel):
    base_asset: str
    bybit_symbol: str
    bingx_symbol: str
    bybit_leg: ArbitrageLeg
    bingx_leg: ArbitrageLeg
    live_spread_pct: float
    live_spread_apr_pct: float
    recommended_strategy: str  # e.g. "Long Bybit / Short BingX" or "Long BingX / Short Bybit"
    historical_spread: list[ArbitrageSpreadPoint] = []
