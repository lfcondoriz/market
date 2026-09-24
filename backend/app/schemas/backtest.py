from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field

from app.schemas.kline import KlinePoint


class GridBacktestRequest(BaseModel):
    symbol: str = Field(default="BTCUSDT", description="Symbol to backtest (e.g. BTCUSDT)")
    exchange: str = Field(default="bybit", description="Exchange (bybit, bingx)")
    category: str = Field(default="linear", description="Market category (linear, spot)")
    interval: str = Field(default="1", description="Kline interval (1, 5, 15, 60, D)")
    start_date: datetime | None = Field(default=None, description="Start datetime filter (ISO 8601)")
    end_date: datetime | None = Field(default=None, description="End datetime filter (ISO 8601)")
    min_price: float = Field(..., gt=0, description="Lower price bound of the grid")
    max_price: float = Field(..., gt=0, description="Upper price bound of the grid")
    grid_levels: int = Field(default=30, ge=2, le=200, description="Number of grid intervals/levels")
    grid_type: Literal["arithmetic", "geometric"] = Field(
        default="arithmetic",
        description="Grid spacing model ('arithmetic' = fixed dollar step, 'geometric' = fixed percentage step)",
    )
    usd_balance: float = Field(default=1000.0, gt=0, description="Initial starting capital in USD")
    maker_fee: float = Field(default=0.0002, ge=0, le=0.05, description="Maker fee rate (default: 0.02% = 0.0002)")
    taker_fee: float = Field(default=0.00055, ge=0, le=0.05, description="Taker fee rate (default: 0.055% = 0.00055)")


class GridTradeItem(BaseModel):
    time: int
    timestamp_iso: datetime
    trade_type: Literal["buy", "sell"]
    grid_level: int
    price: float
    amount_usd: float
    qty_coin: float
    fee_usd: float
    profit_usd: float | None = None
    cumulative_profit_usd: float


class GridEquityPoint(BaseModel):
    time: int
    timestamp_iso: datetime
    equity_usd: float
    hodl_equity_usd: float
    price: float


class GridBacktestSummary(BaseModel):
    initial_balance: float
    final_balance: float
    total_net_profit: float
    total_net_profit_pct: float
    grid_realized_profit: float
    floating_pnl: float
    hodl_profit: float
    hodl_profit_pct: float
    alpha_vs_hodl_pct: float
    apr_pct: float
    max_drawdown_pct: float
    win_rate_pct: float
    total_trades: int
    buy_trades: int
    sell_trades: int
    total_fees: float
    start_price: float
    end_price: float
    candles_evaluated: int
    duration_days: float


class GridBacktestResponse(BaseModel):
    symbol: str
    exchange: str
    interval: str
    summary: GridBacktestSummary
    grid_prices: list[float]
    trades: list[GridTradeItem]
    equity_curve: list[GridEquityPoint]
    candles: list[KlinePoint]
