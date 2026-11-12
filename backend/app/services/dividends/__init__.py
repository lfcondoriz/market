"""
Dividend Service Package.

Decomposes dividend data fetching, symbol normalization, historical projection,
database synchronization, and calendar reporting into cohesive, maintainable modules.
"""

from app.services.dividends.nasdaq_client import (
    NASDAQ_HEADERS,
    fetch_nasdaq_calendar_day,
    fetch_nasdaq_quote_dividends,
    fetch_yahoo_finance_dividends,
    parse_date,
    parse_float,
)
from app.services.dividends.regime_service import (
    get_bingx_contract_regimes,
    get_live_exchange_prices,
)
from app.services.dividends.mapper import (
    KNOWN_ETF_NAMES,
    extract_bingx_stock_ticker,
    get_bingx_stock_map,
    get_bybit_stock_map,
    normalize_bybit_stock_ticker,
)
from app.services.dividends.projector import (
    generate_projected_events,
    get_first_business_day,
)
from app.services.dividends.service import (
    get_calendar_events,
    get_symbol_history,
)
from app.services.dividends.quantfury import (
    fetch_quantfury_dividends,
    fetch_quantfury_earnings_calendar,
    fetch_quantfury_economic_calendar,
    fetch_quantfury_single_dividend,
    sync_quantfury_dividends_for_range,
)
from app.services.dividends.synchronizer import (
    clean_invalid_dividend_mappings,
    fetch_and_save_symbol_history,
    link_all_dividend_exchanges,
    link_existing_dividends_to_bingx,
    link_existing_dividends_to_bybit,
    link_existing_dividends_to_quantfury,
    save_nasdaq_rows,
    sync_all_bingx_history,
    sync_all_bybit_history,
    sync_date_range,
    sync_month_dividends,
    sync_upcoming_announcements,
)

__all__ = [
    # Quantfury & Market Insights
    "fetch_quantfury_dividends",
    "fetch_quantfury_earnings_calendar",
    "fetch_quantfury_economic_calendar",
    "fetch_quantfury_single_dividend",
    "sync_quantfury_dividends_for_range",
    # Clients & Regimes
    "NASDAQ_HEADERS",
    "parse_date",
    "parse_float",
    "fetch_nasdaq_calendar_day",
    "fetch_nasdaq_quote_dividends",
    "fetch_yahoo_finance_dividends",
    "get_live_exchange_prices",
    "get_bingx_contract_regimes",
    # Mapper
    "KNOWN_ETF_NAMES",
    "normalize_bybit_stock_ticker",
    "get_bybit_stock_map",
    "extract_bingx_stock_ticker",
    "get_bingx_stock_map",
    # Projector
    "get_first_business_day",
    "generate_projected_events",
    # Synchronizer
    "clean_invalid_dividend_mappings",
    "link_existing_dividends_to_bybit",
    "link_existing_dividends_to_bingx",
    "link_existing_dividends_to_quantfury",
    "link_all_dividend_exchanges",
    "save_nasdaq_rows",
    "sync_date_range",
    "sync_month_dividends",
    "fetch_and_save_symbol_history",
    "sync_all_bybit_history",
    "sync_upcoming_announcements",
    "sync_all_bingx_history",
    # Service
    "get_calendar_events",
    "get_symbol_history",
]
