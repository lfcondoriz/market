from datetime import date
from decimal import Decimal
import pytest

from app.services.dividends.mapper import (
    extract_bingx_stock_ticker,
    normalize_bybit_stock_ticker,
)
from app.services.dividends.clients import parse_date, parse_float
from app.services.dividends.nasdaq_client import (
    parse_date as nasdaq_parse_date,
    parse_float as nasdaq_parse_float,
)
from app.services.dividends.regime_service import (
    get_bingx_contract_regimes,
    get_live_exchange_prices,
)
from app.services.dividends.projector import get_first_business_day


def test_normalize_bybit_stock_ticker():
    assert normalize_bybit_stock_ticker("AAPL") == "AAPL"
    assert normalize_bybit_stock_ticker("AMDSTOCK") == "AMD"
    assert normalize_bybit_stock_ticker("CATSTOCK") == "CAT"
    assert normalize_bybit_stock_ticker("CVXSTOCK") == "CVX"
    assert normalize_bybit_stock_ticker("tsla") == "TSLA"


def test_extract_bingx_stock_ticker():
    assert extract_bingx_stock_ticker("NCSKAAPL2USD-USDT") == "AAPL"
    assert extract_bingx_stock_ticker("NCSKDELL2USD-USDT") == "DELL"
    assert extract_bingx_stock_ticker("NCSKTMFUSDT-USDT") == "TMF"
    assert extract_bingx_stock_ticker("NCSKSCHD2USD-USDT") == "SCHD"


def test_parse_date():
    assert parse_date("10/26/2026") == date(2026, 10, 26)
    assert parse_date("2026-10-26") == date(2026, 10, 26)
    assert parse_date("2026/10/26") == date(2026, 10, 26)
    assert parse_date(None) is None
    assert parse_date("invalid") is None


def test_parse_float():
    assert parse_float("$1.63") == 1.63
    assert parse_float("0.63 USD") == 0.63
    assert parse_float("1,234.56") == 1234.56
    assert parse_float(None) is None
    assert parse_float("N/A") is None


def test_get_first_business_day():
    # If 1st day of month is Saturday, first business day is Monday the 3rd
    d = date(2026, 8, 1)  # August 1, 2026 is Saturday
    assert get_first_business_day(d.year, d.month) == date(2026, 8, 3)

    # If 1st day is weekday (e.g. Oct 1, 2026 is Thursday)
    d2 = date(2026, 10, 1)
    assert get_first_business_day(d2.year, d2.month) == date(2026, 10, 1)


def test_clients_facade_and_nasdaq_client_parity():
    # Verify backward compatible re-exports match new modular client
    assert parse_date is nasdaq_parse_date
    assert parse_float is nasdaq_parse_float
    assert callable(get_bingx_contract_regimes)
    assert callable(get_live_exchange_prices)

