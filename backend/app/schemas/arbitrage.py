from decimal import Decimal
from pydantic import BaseModel, Field


class ArbitrageItem(BaseModel):
    symbol: str = Field(..., description="Normalized asset symbol, e.g. BTC, ETH")
    asset_name: str = Field(..., description="Asset display name, e.g. Bitcoin, Ethereum")
    exchange: str = Field(..., description="Perpetual exchange: bingx | bybit | hyperliquid")
    perp_symbol: str = Field(..., description="Contract symbol on exchange, e.g. BTC-USDT, BTCUSDT")
    qf_symbol: str = Field(..., description="Contract symbol in Quantfury, e.g. BTC/USDT")
    
    # Prices
    perp_bid: float = Field(..., description="Perp Best Bid (Short entry price)")
    perp_ask: float = Field(..., description="Perp Best Ask (Short exit price)")
    perp_last: float = Field(..., description="Perp Last traded price")
    
    qf_bid: float = Field(..., description="Quantfury Bid (Long exit price)")
    qf_ask: float = Field(..., description="Quantfury Ask (Long entry price)")
    qf_last: float = Field(..., description="Quantfury Last trade price")
    
    # Funding
    funding_rate_pct: float = Field(..., description="Current funding rate in percentage, e.g. 0.0100 for 0.01%")
    next_funding_time_ms: int | None = Field(None, description="Next settlement epoch timestamp in milliseconds")
    funding_countdown: str = Field("--:--:--", description="Formatted countdown to next settlement")
    funding_interval_hours: int = Field(8, description="Settlement frequency in hours (e.g. 8)")
    
    # Spreads & Fees
    spread_in_usd: float = Field(..., description="Entry spread: perp_bid - qf_ask")
    spread_out_usd: float = Field(..., description="Exit spread: qf_bid - perp_ask")
    spread_total_usd: float = Field(..., description="Net spread cost per unit (USD)")
    spread_total_pct: float = Field(..., description="Net spread cost in percentage of price")
    
    fee_exchange_pct: float = Field(..., description="Round-trip exchange fee percentage with discount")
    fee_total_usd: float = Field(..., description="Total round-trip fee in USD per unit")
    
    # Returns per Unit (per 1 coin / contract)
    funding_1c_usd: float = Field(..., description="Funding income for 1 settlement cycle per unit")
    net_1c_usd: float = Field(..., description="Net profit in USD per unit for 1 cycle (Sniping 8h)")
    net_1c_pct: float = Field(..., description="Net ROI % for 1 cycle")
    
    funding_3c_usd: float = Field(..., description="Funding income for 3 settlement cycles per unit")
    net_3c_usd: float = Field(..., description="Net profit in USD per unit for 3 cycles (24h Carry)")
    net_3c_pct: float = Field(..., description="Net ROI % for 3 cycles")
    
    breakeven_cycles: float = Field(..., description="Minimum cycles required to absorb spread and fees")
    is_profitable_1c: bool = Field(..., description="True if net profit in 1 cycle is positive")
    is_profitable_3c: bool = Field(..., description="True if net profit in 3 cycles is positive")
    
    category: str = Field("crypto", description="Asset category: crypto | stock | etf")
    strategy_direction: str = Field("SHORT_PERP_LONG_QF", description="SHORT_PERP_LONG_QF | LONG_PERP_SHORT_QF")
    direction_label: str = Field("Short Perp / Long QF", description="Human readable strategy direction")
    
    # Scaled Results by Capital
    capital_usd: float = Field(..., description="Simulated total capital allocation in USD")
    units: float = Field(..., description="Simulated position size in coins/contracts")
    total_funding_1c_usd: float = Field(..., description="Total funding income in USD on allocated capital for 1 cycle")
    total_net_1c_usd: float = Field(..., description="Total net profit in USD on allocated capital for 1 cycle")
    total_net_3c_usd: float = Field(..., description="Total net profit in USD on allocated capital for 3 cycles")

    # Predictive & Carry Health Fields
    median_7d_pct: float | None = Field(None, description="Median funding rate over last 7 days")
    funding_trend: str | None = Field(None, description="Microstructure trend: ACCELERATING, STEADY, DECAYING, REVERSAL_RISK")
    trend_label: str | None = Field(None, description="Human friendly trend label with emoji")
    projected_net_3c_usd: float | None = Field(None, description="Trend-adjusted realistic 24h net gain on allocated capital")


class ArbitrageResponse(BaseModel):
    items: list[ArbitrageItem]
    capital_usd: float
    referral_discount_pct: float
    category: str = Field("all", description="Filter category: all | crypto | stock | etf")
    stock_market_status: str = Field("Cerrado (Abre 9:30 AM EST)", description="Status of US Stock market")
    is_stock_market_open: bool = Field(False, description="Whether US Stock market is open")
    total_catalog_pairs: int = Field(268, description="Total mapped pairs in catalog")
    qf_source: str = Field("Feed Directo QF", description="Source of QF pricing: direct | underlying_spot")
    updated_at: str
