"""
Clients Facade for Dividend Services.

Provides backward-compatible exports for Nasdaq scrapers and exchange regime services.
Logic is decomposed into:
- app.services.dividends.nasdaq_client: Nasdaq calendar, quotes, and Yahoo Finance fetchers.
- app.services.dividends.regime_service: Bybit/BingX live tickers and 24/7 regime auto-detection.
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

__all__ = [
    "NASDAQ_HEADERS",
    "fetch_nasdaq_calendar_day",
    "fetch_nasdaq_quote_dividends",
    "fetch_yahoo_finance_dividends",
    "parse_date",
    "parse_float",
    "get_bingx_contract_regimes",
    "get_live_exchange_prices",
]
