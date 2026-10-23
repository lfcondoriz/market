import logging
import re
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any

from curl_cffi import requests
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.db.connection import engine
from app.models.dividend import Dividend
from app.services.dividends.mapper import (
    KNOWN_ETF_NAMES,
    get_bingx_stock_map,
    get_bybit_stock_map,
)

logger = logging.getLogger(__name__)

QUANTFURY_BASE_URL = "https://n1.trdngbcknd.com/v13"

QUANTFURY_HEADERS = {
    "custom-deviceid": "0396cc61-5e84-4a40-bce2-23641dfdc8de",
    "custom-language": "1",
    "custom-platform": "3",
    "accept": "application/json, text/plain, */*",
    "content-type": "application/json",
    "Origin": "https://trading.quantfury.com",
    "Referer": "https://trading.quantfury.com/",
}


def _date_to_ms(d: date) -> int:
    dt = datetime(d.year, d.month, d.day, 0, 0, 0, tzinfo=timezone.utc)
    return int(dt.timestamp() * 1000)


def _ms_to_date(ms: int) -> date:
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).date()


def fetch_quantfury_dividends(
    from_date: date,
    to_date: date,
    include_etfs: bool = True,
) -> list[dict[str, Any]]:
    """
    Fetch upcoming and scheduled dividend declarations from Quantfury Market Insights API.
    Guarantees coverage of both individual equities and ETFs when include_etfs=True.
    """
    url = f"{QUANTFURY_BASE_URL}/marketInsights/calendarDividends"

    # Enforce API constraint: fromDate must be >= 2026-03-01
    min_date = date(2026, 3, 1)
    effective_from = max(from_date, min_date)
    effective_to = max(to_date, effective_from)

    payload = {
        "fromDate": _date_to_ms(effective_from),
        "toDate": _date_to_ms(effective_to),
        "includeEtfs": include_etfs,
    }

    try:
        response = requests.post(
            url,
            headers=QUANTFURY_HEADERS,
            json=payload,
            impersonate="chrome120",
            timeout=30,
        )
        response.raise_for_status()
        data = response.json()
        if not data.get("isSuccess", False):
            logger.warning("Quantfury calendarDividends returned unsuccessful: %s", data.get("error"))
            return []
        return data.get("data", [])
    except Exception as err:
        logger.error("Error fetching dividends from Quantfury: %s", err)
        return []


def fetch_quantfury_single_dividend(short_name: str) -> dict[str, Any] | None:
    """
    Fetch the latest/upcoming relevant dividend event for a single symbol from Quantfury.
    """
    url = f"{QUANTFURY_BASE_URL}/marketInsights/relevantCalendarDividend"
    try:
        response = requests.post(
            url,
            headers=QUANTFURY_HEADERS,
            json={"shortName": short_name.upper().strip()},
            impersonate="chrome120",
            timeout=15,
        )
        response.raise_for_status()
        data = response.json()
        if data.get("isSuccess"):
            return data.get("data")
        return None
    except Exception as err:
        logger.error("Error fetching single dividend for %s from Quantfury: %s", short_name, err)
        return None


def fetch_quantfury_economic_calendar() -> list[dict[str, Any]]:
    """
    Fetch global macroeconomic calendar events from Quantfury (central bank decisions, PMIs, CPI, Retail Sales).
    """
    url = f"{QUANTFURY_BASE_URL}/marketInsights/calendarEconomic"
    try:
        response = requests.get(
            url,
            headers=QUANTFURY_HEADERS,
            impersonate="chrome120",
            timeout=20,
        )
        response.raise_for_status()
        data = response.json()
        if data.get("isSuccess"):
            return data.get("data", [])
        return []
    except Exception as err:
        logger.error("Error fetching economic calendar from Quantfury: %s", err)
        return []


def fetch_quantfury_earnings_calendar(
    from_date: date,
    to_date: date,
) -> list[dict[str, Any]]:
    """
    Fetch upcoming corporate earnings releases with estimated vs actual EPS from Quantfury.
    """
    url = f"{QUANTFURY_BASE_URL}/marketInsights/calendarEarnings"
    min_date = date(2026, 3, 1)
    effective_from = max(from_date, min_date)
    effective_to = max(to_date, effective_from)

    payload = {
        "fromDate": _date_to_ms(effective_from),
        "toDate": _date_to_ms(effective_to),
    }

    try:
        response = requests.post(
            url,
            headers=QUANTFURY_HEADERS,
            json=payload,
            impersonate="chrome120",
            timeout=25,
        )
        response.raise_for_status()
        data = response.json()
        if data.get("isSuccess"):
            return data.get("data", [])
        return []
    except Exception as err:
        logger.error("Error fetching earnings calendar from Quantfury: %s", err)
        return []


def sync_quantfury_dividends_for_range(
    session: Session,
    from_date: date,
    to_date: date,
    bybit_map: dict[str, tuple[str, str]] | None = None,
    bingx_map: dict[str, str] | None = None,
) -> int:
    """
    Sync dividends from Quantfury for a given date range and upsert into PostgreSQL dividends table.
    Ensures that official dates and distributions from Quantfury are captured for TradFi assets.
    """
    if bybit_map is None:
        bybit_map = get_bybit_stock_map(session)
    if bingx_map is None:
        bingx_map = get_bingx_stock_map()

    # Pre-fetch existing company names from DB to avoid empty company_name
    name_stmt = select(Dividend.symbol, Dividend.company_name).where(Dividend.company_name.is_not(None)).distinct()
    existing_names: dict[str, str] = dict(session.execute(name_stmt).all())

    raw_items = fetch_quantfury_dividends(from_date, to_date, include_etfs=True)
    if not raw_items:
        return 0

    saved_count = 0
    now = datetime.utcnow()

    for item in raw_items:
        raw_short = item.get("shortName")
        if not raw_short:
            continue

        # Clean RIC suffix (.OQ, .K, .N, etc.) to get base US ticker (e.g. AAPL.OQ -> AAPL)
        sym = raw_short.split(".")[0].upper().strip()
        # Normalize known TradFi RIC aliases
        RIC_ALIASES = {"FB": "META", "GOOG": "GOOGL"}
        sym = RIC_ALIASES.get(sym, sym)

        date_ms = item.get("date")
        if not date_ms:
            continue

        ex_date = _ms_to_date(date_ms)
        amount_val = item.get("amount")
        if amount_val is None or float(amount_val) <= 0:
            continue

        yield_val = item.get("yield")
        currency = item.get("currency") or "USD"

        # Resolve Bybit and BingX TradFi symbols
        bybit_info = bybit_map.get(sym)
        bybit_symbol = bybit_info[0] if bybit_info else None
        inferred_asset_type = bybit_info[1] if bybit_info else "stock"
        bingx_symbol = bingx_map.get(sym) if bingx_map else None

        # Filter out non-US instruments unless they trade on Bybit or BingX
        if not bybit_symbol and not bingx_symbol:
            if any(raw_short.endswith(f) for f in [".BS", ".MC", ".SA", ".L", ".PA", ".TO", ".DE", ".AX", ".CHI", ".MI"]):
                continue
            if re.search(r"\d+$", sym):
                continue

        # If there is an existing older placeholder date for this symbol within 25 days, clean it up
        del_stmt = delete(Dividend).where(
            Dividend.symbol == sym,
            Dividend.ex_dividend_date != ex_date,
            func.abs(Dividend.ex_dividend_date - ex_date) <= 25,
            Dividend.source == "quantfury",
        )
        session.execute(del_stmt)

        company_name = existing_names.get(sym) or KNOWN_ETF_NAMES.get(sym)

        stmt = pg_insert(Dividend).values(
            symbol=sym,
            company_name=company_name,
            bybit_symbol=bybit_symbol,
            bingx_symbol=bingx_symbol,
            quantfury_symbol=raw_short,
            asset_type=inferred_asset_type,
            dividend_type="Cash",
            amount=Decimal(str(round(float(amount_val), 6))),
            currency=currency,
            ex_dividend_date=ex_date,
            record_date=None,
            payment_date=None,
            announcement_date=None,
            indicated_annual_dividend=None,
            dividend_yield_pct=Decimal(str(round(float(yield_val), 4))) if yield_val is not None else None,
            frequency=None,
            source="quantfury",
            created_at=now,
            updated_at=now,
        )

        upsert_stmt = stmt.on_conflict_do_update(
            constraint="uq_symbol_ex_date_type",
            set_={
                "amount": stmt.excluded.amount,
                "dividend_yield_pct": func.coalesce(stmt.excluded.dividend_yield_pct, Dividend.dividend_yield_pct),
                "bybit_symbol": func.coalesce(stmt.excluded.bybit_symbol, Dividend.bybit_symbol),
                "bingx_symbol": func.coalesce(stmt.excluded.bingx_symbol, Dividend.bingx_symbol),
                "quantfury_symbol": stmt.excluded.quantfury_symbol,
                "asset_type": func.coalesce(stmt.excluded.asset_type, Dividend.asset_type),
                "source": "quantfury",
                "updated_at": now,
            },
        )

        try:
            session.execute(upsert_stmt)
            saved_count += 1
        except Exception as err:
            logger.debug("Error upserting Quantfury dividend for %s on %s: %s", sym, ex_date, err)

    session.commit()
    logger.info("Successfully synced %d dividend events from Quantfury between %s and %s", saved_count, from_date, to_date)
    return saved_count
