"""
Dividend Service (Facade / Backward Compatibility).

This module provides backward compatibility for existing code importing from `app.services.dividend_service`.
The actual implementation is now decomposed into the `app.services.dividends` package:
- clients: Nasdaq & Yahoo Finance external API scrapers
- mapper: Bybit & BingX TradFi ticker normalization and resolution
- projector: Seasonal ETF dividend projection engine
- synchronizer: Multi-threaded date-range and historical sync
- service: Calendar query and historical inspection endpoints
"""

from app.services.dividends import (
    KNOWN_ETF_NAMES,
    NASDAQ_HEADERS,
    clean_invalid_dividend_mappings,
    extract_bingx_stock_ticker,
    fetch_and_save_symbol_history,
    fetch_nasdaq_calendar_day,
    fetch_nasdaq_quote_dividends,
    fetch_quantfury_dividends,
    fetch_quantfury_earnings_calendar,
    fetch_quantfury_economic_calendar,
    fetch_quantfury_single_dividend,
    fetch_yahoo_finance_dividends,
    generate_projected_events,
    get_bingx_stock_map,
    get_bybit_stock_map,
    get_calendar_events,
    get_first_business_day,
    get_symbol_history,
    link_existing_dividends_to_bingx,
    normalize_bybit_stock_ticker,
    parse_date,
    parse_float,
    save_nasdaq_rows,
    sync_all_bingx_history,
    sync_all_bybit_history,
    sync_date_range,
    sync_month_dividends,
    sync_quantfury_dividends_for_range,
    sync_upcoming_announcements,
)
from app.services.dividends.clients import parse_date as _parse_date
from app.services.dividends.clients import parse_float as _parse_float
from app.services.dividends.clients import fetch_yahoo_finance_dividends as _fetch_yahoo_finance_history
from app.services.dividends.mapper import _BINGX_MAP_LAST_FETCH, _BINGX_STOCK_MAP_CACHE
from app.services.dividends.synchronizer import _SYNCED_RANGES_CACHE

__all__ = [
    "NASDAQ_HEADERS",
    "parse_date",
    "parse_float",
    "_parse_date",
    "_parse_float",
    "_fetch_yahoo_finance_history",
    "fetch_nasdaq_calendar_day",
    "fetch_nasdaq_quote_dividends",
    "fetch_yahoo_finance_dividends",
    "KNOWN_ETF_NAMES",
    "normalize_bybit_stock_ticker",
    "get_bybit_stock_map",
    "extract_bingx_stock_ticker",
    "get_bingx_stock_map",
    "get_first_business_day",
    "generate_projected_events",
    "clean_invalid_dividend_mappings",
    "link_existing_dividends_to_bingx",
    "save_nasdaq_rows",
    "sync_date_range",
    "sync_month_dividends",
    "fetch_and_save_symbol_history",
    "sync_all_bybit_history",
    "sync_upcoming_announcements",
    "sync_all_bingx_history",
    "get_calendar_events",
    "get_symbol_history",
    "_SYNCED_RANGES_CACHE",
    "_BINGX_STOCK_MAP_CACHE",
    "_BINGX_MAP_LAST_FETCH",
]
