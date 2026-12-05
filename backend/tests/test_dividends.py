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


def test_nyse_holiday_and_early_close_detection():
    from app.services.market_feed_service import _get_nyse_session_info

    # Thanksgiving 2026: 4th Thursday of Nov -> Nov 26, 2026 (closed all day)
    ok_thx, _, note_thx = _get_nyse_session_info(date(2026, 11, 26))
    assert ok_thx is False
    assert note_thx == "Thanksgiving"

    # Black Friday 2026: Nov 27, 2026 (early close 13:00 EST)
    ok_bf, close_bf, note_bf = _get_nyse_session_info(date(2026, 11, 27))
    assert ok_bf is True
    assert close_bf == 13 * 60
    assert "Black Friday" in (note_bf or "")

    # Regular weekday (Monday Nov 30, 2026)
    ok_reg, close_reg, note_reg = _get_nyse_session_info(date(2026, 11, 30))
    assert ok_reg is True
    assert close_reg == 16 * 60
    assert note_reg is None


def test_enrich_dividend_item_delisted_and_suspended():
    from app.schemas.dividend import DividendItemResponse
    from app.services.dividends.enricher import enrich_dividend_item

    item_del = DividendItemResponse(
        id=1,
        symbol="AGNC",
        bingx_symbol="NCSKAGNC2USD-USDT",
        quantfury_symbol="AGNC",
        amount=0.12,
        ex_dividend_date=date(2026, 11, 30),
    )
    regimes = {
        "NCSKAGNC2USD-USDT": {
            "trading_regime": "delisted",
            "trading_regime_label": "Deslistado",
            "is_currently_open": False,
            "bingx_status": "Delisted",
            "bingx_delisted_at": "2026-11-27",
        },
        "NCSKXYZ2USD-USDT": {
            "trading_regime": "market_hours",
            "trading_regime_label": "Cierra 18:00 hs",
            "is_currently_open": False,
            "bingx_status": "Suspended",
        },
    }
    res_del = enrich_dividend_item(
        item_del,
        bybit_prices={},
        bingx_prices={"AGNC": (8.35, 0.1, 1000.0)},
        bingx_status_map={"NCSKAGNC2USD-USDT": "Delisted"},
        bingx_regime_map=regimes,
        is_us_market_open=True,
    )
    assert res_del.bingx_status == "Delisted"
    assert res_del.bingx_delisted_at == "2026-11-27"
    assert res_del.trading_regime == "delisted"
    assert res_del.bingx_price is None
    assert res_del.bingx_is_closed is True

    item_susp = DividendItemResponse(
        id=2,
        symbol="XYZ",
        bingx_symbol="NCSKXYZ2USD-USDT",
        amount=0.5,
        ex_dividend_date=date(2026, 11, 30),
    )
    res_susp = enrich_dividend_item(
        item_susp,
        bybit_prices={},
        bingx_prices={},
        bingx_status_map={"NCSKXYZ2USD-USDT": "Suspended"},
        bingx_regime_map=regimes,
        is_us_market_open=True,
    )
    assert res_susp.bingx_status == "Suspended"
    assert res_susp.bingx_is_closed is True


def test_enrich_dividend_item_bybit_and_quantfury_delist_status():
    from datetime import date
    from app.schemas.dividend import DividendItemResponse
    from app.services.dividends.enricher import enrich_dividend_item

    item = DividendItemResponse(
        id=3,
        symbol="TEST",
        bybit_symbol="TESTUSDT",
        quantfury_symbol="TEST.OQ",
        amount=0.25,
        ex_dividend_date=date(2026, 12, 1),
    )
    res = enrich_dividend_item(
        item,
        bybit_prices={"TESTUSDT": (12.5, 1.0, 5000.0)},
        bingx_prices={},
        bingx_status_map={},
        bybit_status_map={
            "TESTUSDT": {
                "status": "Delisted",
                "delisted_at": "2026-11-27",
                "scheduled_delist_at": "2026-11-28T11:00:00+00:00",
                "close_only_at": None,
                "delist_notice_url": "https://announcements.bybit.com/test",
            }
        },
        quantfury_status_map={
            "TEST.OQ": {
                "status": "Delisted",
                "delisted_at": "2026-11-27",
                "scheduled_delist_at": None,
                "close_only_at": None,
                "delist_notice_url": None,
            }
        },
        is_us_market_open=True,
    )
    assert res.bybit_status == "Delisted"
    assert res.bybit_delisted_at == "2026-11-27"
    assert res.bybit_price is None
    assert res.bybit_is_closed is True
    assert res.quantfury_status == "Delisted"
    assert res.quantfury_delisted_at == "2026-11-27"


