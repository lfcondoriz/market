from datetime import date
from pydantic import BaseModel, ConfigDict


class DividendItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    symbol: str
    company_name: str | None = None
    bybit_symbol: str | None = None
    bingx_symbol: str | None = None
    quantfury_symbol: str | None = None
    asset_type: str = "stock"
    dividend_type: str = "Cash"
    amount: float
    currency: str = "USD"
    ex_dividend_date: date
    record_date: date | None = None
    payment_date: date | None = None
    announcement_date: date | None = None
    indicated_annual_dividend: float | None = None
    dividend_yield_pct: float | None = None
    frequency: str | None = None
    is_projected: bool = False
    bybit_price: float | None = None
    bybit_pnl_pct: float | None = None
    bybit_volume_24h: float | None = None
    bybit_status: str | None = None
    bybit_delisted_at: str | None = None
    bybit_scheduled_delist_at: str | None = None
    bybit_close_only_at: str | None = None
    bybit_delist_notice_url: str | None = None
    bybit_is_closed: bool = False
    bingx_price: float | None = None
    bingx_pnl_pct: float | None = None
    bingx_volume_24h: float | None = None
    bingx_status: str | None = None
    bingx_delisted_at: str | None = None
    bingx_scheduled_delist_at: str | None = None
    bingx_close_only_at: str | None = None
    bingx_delist_notice_url: str | None = None
    bingx_is_closed: bool = False
    quantfury_status: str | None = None
    quantfury_delisted_at: str | None = None
    is_market_closed: bool = False
    trading_regime: str = "market_hours"
    trading_regime_label: str = "Cierra 18h"
    is_currently_open: bool = False
    has_regime_changed: bool = False
    regime_change_note: str | None = None


class SearchedAssetSummary(BaseModel):
    symbol: str
    company_name: str | None = None
    bybit_symbol: str | None = None
    bingx_symbol: str | None = None
    quantfury_symbol: str | None = None
    total_recorded_payments: int = 0
    latest_dividend_date: date | None = None
    latest_dividend_amount: float | None = None
    dividend_yield_pct: float | None = None
    frequency: str | None = None
    status_note: str | None = None
    has_events_in_month: bool = False


class DividendCalendarResponse(BaseModel):
    start_date: str
    end_date: str
    total_events: int
    bybit_events_count: int
    bingx_events_count: int = 0
    bingx_active_count: int = 0
    bingx_paused_count: int = 0
    bingx_delisted_count: int = 0
    quantfury_events_count: int = 0
    projected_events_count: int = 0
    is_stock_market_open: bool = False
    stock_market_status: str = "Cerrado"
    stock_market_countdown: str = ""
    stock_market_hours: str = "09:30 - 16:00 EST"
    events: list[DividendItemResponse]
    by_date: dict[str, list[DividendItemResponse]]
    search_asset_summary: SearchedAssetSummary | None = None



class DividendHistoryItem(BaseModel):
    ex_dividend_date: date
    record_date: date | None = None
    payment_date: date | None = None
    announcement_date: date | None = None
    amount: float
    dividend_type: str = "Cash"
    currency: str = "USD"
    yield_pct: float | None = None


class DividendHistoryResponse(BaseModel):
    symbol: str
    bybit_symbol: str | None = None
    bingx_symbol: str | None = None
    quantfury_symbol: str | None = None
    company_name: str | None = None
    current_yield_pct: float | None = None
    annualized_amount: float | None = None
    frequency: str | None = None
    total_recorded_payments: int
    history: list[DividendHistoryItem]


class DividendSyncResponse(BaseModel):
    status: str
    month: str | None = None
    start_date: str
    end_date: str
    synced_days: int
    total_events_saved: int
