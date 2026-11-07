"""
cross_arbitrage.py - Pydantic schemas for Cross-Exchange Delta-Neutral Arbitrage Engine.
"""

from typing import Literal
from pydantic import BaseModel, Field

ExecutionMode = Literal["market", "limit"]


class ArbitrageLeg(BaseModel):
    exchange: str = Field(..., description="Exchange identifier: bybit | bingx | hyperliquid | binance | quantfury")
    action: Literal["LONG", "SHORT"] = Field(..., description="Trade side: LONG | SHORT")
    symbol: str = Field(..., description="Native exchange contract symbol, e.g. BTCUSDT, BTC-USDT, BTC-PERP")
    price_in: float = Field(..., description="Entry execution price (Ask in market, Bid in limit for Long)")
    price_out: float = Field(..., description="Exit execution price (Bid in market, Ask in limit for Long)")
    bid: float = Field(..., description="Best Bid in order book")
    ask: float = Field(..., description="Best Ask in order book")
    last_price: float = Field(..., description="Last traded price")
    funding_rate_pct: float = Field(..., description="Current native funding rate in percent")
    funding_interval_hours: int = Field(8, description="Funding settlement interval (1, 4, 8 hours)")
    next_funding_time_ms: int | None = Field(None, description="Next settlement epoch timestamp in milliseconds")
    funding_countdown: str = Field("--:--:--", description="Formatted countdown to next settlement")
    fee_rate_pct: float = Field(..., description="Effective one-way fee rate percentage with discount")
    margin_usd: float = Field(..., description="Allocated margin capital on this exchange in USD")
    notional_usd: float = Field(..., description="Position notional size in USD (margin * leverage)")
    liq_price: float | None = Field(None, description="Estimated liquidation price on this exchange")


class CrossArbitrageItem(BaseModel):
    id: str = Field(..., description="Unique opportunity ID, e.g. btc_long_bingx_short_bybit_market")
    canonical_symbol: str = Field(..., description="Canonical asset symbol, e.g. BTC, ETH, SOL, NVDA")
    asset_name: str = Field(..., description="Asset display name")
    category: str = Field("crypto", description="Asset category: crypto | stock | etf | commodity")
    execution_mode: ExecutionMode = Field("market", description="Execution mode: market | limit")

    # Legs
    long_leg: ArbitrageLeg
    short_leg: ArbitrageLeg
    direction_label: str = Field(..., description="E.g. Long BingX / Short Bybit")

    # Reference & Spread Metrics
    ref_price: float = Field(..., description="Reference mid price")
    basis_in_pct: float = Field(..., description="Entry price basis divergence % ((Short In - Long In) / Ref * 100)")
    spread_total_pct: float = Field(..., description="Total round-trip spread impact % (Basis In + Basis Out)")
    spread_total_usd: float = Field(..., description="Total round-trip spread impact in USD per unit")

    # Funding Spreads (Normalized)
    funding_spread_8h_pct: float = Field(..., description="Net funding spread per normalized 8h period %")
    funding_spread_24h_pct: float = Field(..., description="Net funding spread per 24 hours %")
    funding_spread_apr_pct: float = Field(..., description="Annualized net funding spread APR %")

    # Commissions (Round-trip across both legs)
    fee_total_usd: float = Field(..., description="Total round-trip commissions in USD per unit")
    fee_total_pct: float = Field(..., description="Total round-trip commissions in % of price")

    # Unit Net Returns (Per 1 coin/contract)
    net_8h_usd: float = Field(..., description="Net PnL in USD per unit for 8h")
    net_8h_pct: float = Field(..., description="Net ROI % for 8h")
    net_24h_usd: float = Field(..., description="Net PnL in USD per unit for 24h (1 Day)")
    net_24h_pct: float = Field(..., description="Net ROI % for 24h")
    net_72h_usd: float = Field(..., description="Net PnL in USD per unit for 72h (3 Days)")
    net_72h_pct: float = Field(..., description="Net ROI % for 72h")

    # Scaled Returns by Total Allocated Capital
    capital_usd: float = Field(..., description="Total simulated capital allocation across both legs in USD")
    leverage: int = Field(1, description="Simulated leverage (1x - 10x)")
    units: float = Field(..., description="Position size in coins/contracts")
    total_net_8h_usd: float = Field(..., description="Total net profit in USD on allocated capital for 8h")
    total_net_24h_usd: float = Field(..., description="Total net profit in USD on allocated capital for 24h")
    total_net_72h_usd: float = Field(..., description="Total net profit in USD on allocated capital for 72h")

    # Breakeven & Profitability
    breakeven_hours: float = Field(..., description="Hours of funding required to cover spreads and commissions")
    breakeven_cycles_8h: float = Field(..., description="Equivalent 8h settlement cycles to breakeven")
    is_profitable_8h: bool = Field(..., description="True if net return is positive at 8h")
    is_profitable_24h: bool = Field(..., description="True if net return is positive at 24h")

    # Risk Management & Liquidation Buffer
    safety_buffer_pct: float = Field(..., description="Percentage rise allowed on short leg before liquidation risk")

    # Historical & Predictive Metrics
    median_7d_pct: float | None = Field(None, description="Median 7D funding rate % of the primary earning leg")
    funding_trend: str | None = Field(None, description="Trend status: ACCELERATING | STEADY | DECAYING | REVERSAL_RISK")
    trend_label: str | None = Field(None, description="Formatted trend badge label with emoji")

    # Corporate Actions (Stocks / ETFs)
    has_upcoming_dividend: bool = Field(False, description="True if short leg has ex-dividend date within carry horizon")
    dividend_amount: float | None = Field(None, description="Upcoming cash dividend per share")
    ex_dividend_date: str | None = Field(None, description="Upcoming ex-dividend date (YYYY-MM-DD)")


class CrossArbitrageResponse(BaseModel):
    items: list[CrossArbitrageItem]
    capital_usd: float
    leverage: int
    execution_mode: ExecutionMode
    exchange_pair: str
    excluded_exchanges: list[str]
    category: str
    referral_discount_pct: float
    total_opportunities: int
    best_apr: float | None = None
    best_net_24h_usd: float | None = None
    stock_market_status: str = Field("Cerrado", description="Status of US Stock market")
    is_stock_market_open: bool = Field(False, description="Whether US Stock market is open")
    updated_at: str
