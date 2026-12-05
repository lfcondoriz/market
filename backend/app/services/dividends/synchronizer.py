import calendar
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
import logging
import re

from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.db.connection import engine
from app.models.dividend import Dividend
from app.models.instrument import Instrument
from app.services.dividends.nasdaq_client import (
    fetch_nasdaq_calendar_day,
    fetch_nasdaq_quote_dividends,
    fetch_yahoo_finance_dividends,
    parse_date,
    parse_float,
)
from app.services.dividends.mapper import (
    extract_bingx_stock_ticker,
    get_bingx_stock_map,
    get_bybit_stock_map,
    get_quantfury_stock_map,
    normalize_bybit_stock_ticker,
)

logger = logging.getLogger(__name__)

_SYNCED_RANGES_CACHE: dict[str, datetime] = {}


def clean_invalid_dividend_mappings() -> int:
    """
    Cleans up any invalid bybit_symbol and bingx_symbol mappings in the dividends table that do NOT
    belong to active, currently trading Bybit or BingX stock/ETF instruments, removes non-positive amounts,
    and resets inverted payment dates.
    """
    with Session(engine) as session:
        # 1. Clean invalid Bybit symbols
        valid_bybit_stmt = select(Instrument.symbol).where(
            Instrument.exchange == "bybit",
            Instrument.category == "linear",
            Instrument.status == "Trading",
            func.lower(Instrument.symbol_type).in_(["stock", "etf"]),
        )
        valid_bybit = set(session.execute(valid_bybit_stmt).scalars().all())

        stmt_bybit = (
            update(Dividend)
            .where(
                Dividend.bybit_symbol.is_not(None),
                Dividend.bybit_symbol.not_in(valid_bybit),
            )
            .values(bybit_symbol=None, updated_at=datetime.utcnow())
        )
        res_bybit = session.execute(stmt_bybit)
        cleaned_bybit = res_bybit.rowcount

        # 2. Clean invalid BingX symbols (keep active or recently delisted within 30 days for UI warning badges)
        delisted_cutoff = datetime.utcnow() - timedelta(days=30)
        valid_bingx_stmt = select(Instrument.api_symbol).where(
            Instrument.exchange == "bingx",
            Instrument.category == "linear",
            func.lower(Instrument.symbol_type).in_(["stock", "etf"]),
            (Instrument.status != "Delisted") | (Instrument.delisted_at >= delisted_cutoff),
        )
        valid_bingx = set(session.execute(valid_bingx_stmt).scalars().all())

        stmt_bingx = (
            update(Dividend)
            .where(
                Dividend.bingx_symbol.is_not(None),
                Dividend.bingx_symbol.not_in(valid_bingx),
            )
            .values(bingx_symbol=None, updated_at=datetime.utcnow())
        )
        res_bingx = session.execute(stmt_bingx)
        cleaned_bingx = res_bingx.rowcount

        # 3. Clean records with zero or negative amounts
        del_zero = delete(Dividend).where(Dividend.amount <= 0)
        res_zero = session.execute(del_zero)
        cleaned_zero = res_zero.rowcount

        # 4. Clean inverted payment dates (payment_date < ex_dividend_date)
        stmt_dates = (
            update(Dividend)
            .where(
                Dividend.payment_date.is_not(None),
                Dividend.payment_date < Dividend.ex_dividend_date,
            )
            .values(payment_date=None, updated_at=datetime.utcnow())
        )
        res_dates = session.execute(stmt_dates)
        cleaned_dates = res_dates.rowcount

        session.commit()
        total_cleaned = cleaned_bybit + cleaned_bingx + cleaned_zero
        logger.info(
            "Cleaned invalid dividend associations: %d Bybit, %d BingX, %d zero-amount, %d inverted dates",
            cleaned_bybit,
            cleaned_bingx,
            cleaned_zero,
            cleaned_dates,
        )
        return total_cleaned


def link_existing_dividends_to_bybit() -> int:
    """
    Links existing rows in the dividends table to their corresponding Bybit contract symbols.
    """
    updated_count = 0
    with Session(engine) as session:
        bybit_map = get_bybit_stock_map(session)
        if not bybit_map:
            return 0
        for ticker, (bybit_sym, sym_type) in bybit_map.items():
            stmt = (
                update(Dividend)
                .where(
                    Dividend.symbol == ticker,
                    or_(Dividend.bybit_symbol.is_(None), Dividend.bybit_symbol != bybit_sym),
                )
                .values(
                    bybit_symbol=bybit_sym,
                    asset_type=func.coalesce(Dividend.asset_type, sym_type),
                    updated_at=datetime.utcnow(),
                )
            )
            res = session.execute(stmt)
            updated_count += res.rowcount
        session.commit()
    logger.info("Linked %d dividend records to Bybit symbols", updated_count)
    return updated_count


def link_existing_dividends_to_bingx() -> int:
    """
    Links existing rows in the dividends table to their corresponding BingX contract symbols.
    """
    bingx_map = get_bingx_stock_map()
    if not bingx_map:
        return 0

    updated_count = 0
    with Session(engine) as session:
        for ticker, bingx_sym in bingx_map.items():
            stmt = (
                update(Dividend)
                .where(
                    Dividend.symbol == ticker,
                    or_(Dividend.bingx_symbol.is_(None), Dividend.bingx_symbol != bingx_sym),
                )
                .values(bingx_symbol=bingx_sym, updated_at=datetime.utcnow())
            )
            res = session.execute(stmt)
            updated_count += res.rowcount
        session.commit()
    logger.info("Linked %d dividend records to BingX symbols", updated_count)
    return updated_count


def link_existing_dividends_to_quantfury() -> int:
    """
    Links existing rows in the dividends table to their corresponding Quantfury contract symbols.
    """
    qf_map = get_quantfury_stock_map()
    if not qf_map:
        return 0

    updated_count = 0
    with Session(engine) as session:
        for ticker, qf_sym in qf_map.items():
            stmt = (
                update(Dividend)
                .where(
                    Dividend.symbol == ticker,
                    or_(Dividend.quantfury_symbol.is_(None), Dividend.quantfury_symbol != qf_sym),
                )
                .values(quantfury_symbol=qf_sym, updated_at=datetime.utcnow())
            )
            res = session.execute(stmt)
            updated_count += res.rowcount
        session.commit()
    logger.info("Linked %d dividend records to Quantfury symbols", updated_count)
    return updated_count


def link_all_dividend_exchanges() -> dict[str, int]:
    """
    Harmonizes cross-exchange symbol linkages (Bybit, BingX, Quantfury)
    and removes any stale mappings.
    """
    cleaned = clean_invalid_dividend_mappings()
    bybit_linked = link_existing_dividends_to_bybit()
    bingx_linked = link_existing_dividends_to_bingx()
    quantfury_linked = link_existing_dividends_to_quantfury()
    return {
        "cleaned_invalid": cleaned,
        "bybit_linked": bybit_linked,
        "bingx_linked": bingx_linked,
        "quantfury_linked": quantfury_linked,
    }


def save_nasdaq_rows(
    session: Session,
    rows: list[dict],
    bybit_map: dict[str, tuple[str, str]],
    bingx_map: dict[str, str] | None = None,
    quantfury_map: dict[str, str] | None = None,
) -> int:
    """
    Upsert raw rows from Nasdaq calendar or quote endpoints into PostgreSQL dividends table.
    """
    if bingx_map is None:
        bingx_map = get_bingx_stock_map()
    if quantfury_map is None:
        quantfury_map = get_quantfury_stock_map()

    saved_count = 0
    now = datetime.utcnow()

    for r in rows:
        raw_symbol = r.get("symbol")
        if not raw_symbol:
            continue
        sym = raw_symbol.upper().strip()

        ex_date = parse_date(r.get("dividend_Ex_Date") or r.get("exOrEffDate"))
        if not ex_date:
            continue

        amount_val = parse_float(r.get("dividend_Rate") or r.get("amount"))
        if amount_val is None or amount_val <= 0:
            continue

        bybit_info = bybit_map.get(sym)
        bybit_symbol = bybit_info[0] if bybit_info else None
        inferred_asset_type = bybit_info[1] if bybit_info else ("etf" if "ETF" in (r.get("companyName") or "") else "stock")
        bingx_symbol = bingx_map.get(sym) if bingx_map else None
        quantfury_symbol = quantfury_map.get(sym) if quantfury_map else None

        record_date = parse_date(r.get("record_Date") or r.get("recordDate"))
        payment_date = parse_date(r.get("payment_Date") or r.get("paymentDate"))
        announcement_date = parse_date(r.get("announcement_Date") or r.get("declarationDate"))
        annual_div = parse_float(r.get("indicated_Annual_Dividend") or r.get("annualizedDividend"))

        div_type = r.get("type") or "Cash"
        company_name = r.get("companyName")

        stmt = pg_insert(Dividend).values(
            symbol=sym,
            company_name=company_name,
            bybit_symbol=bybit_symbol,
            bingx_symbol=bingx_symbol,
            quantfury_symbol=quantfury_symbol,
            asset_type=inferred_asset_type,
            dividend_type=div_type,
            amount=Decimal(str(round(amount_val, 6))),
            currency="USD",
            ex_dividend_date=ex_date,
            record_date=record_date,
            payment_date=payment_date,
            announcement_date=announcement_date,
            indicated_annual_dividend=Decimal(str(round(annual_div, 6))) if annual_div else None,
            dividend_yield_pct=None,
            frequency=None,
            source="nasdaq",
            created_at=now,
            updated_at=now,
        )

        upsert_stmt = stmt.on_conflict_do_update(
            constraint="uq_symbol_ex_date_type",
            set_={
                "company_name": stmt.excluded.company_name,
                "amount": stmt.excluded.amount,
                "bybit_symbol": func.coalesce(stmt.excluded.bybit_symbol, Dividend.bybit_symbol),
                "bingx_symbol": func.coalesce(stmt.excluded.bingx_symbol, Dividend.bingx_symbol),
                "quantfury_symbol": func.coalesce(stmt.excluded.quantfury_symbol, Dividend.quantfury_symbol),
                "asset_type": stmt.excluded.asset_type,
                "record_date": stmt.excluded.record_date,
                "payment_date": stmt.excluded.payment_date,
                "announcement_date": stmt.excluded.announcement_date,
                "indicated_annual_dividend": stmt.excluded.indicated_annual_dividend,
                "updated_at": now,
            },
        )

        try:
            session.execute(upsert_stmt)
            saved_count += 1
        except Exception as err:
            logger.debug("Error upserting dividend for %s on %s: %s", sym, ex_date, err)

    session.commit()
    return saved_count


def sync_date_range(start_date: date, end_date: date) -> tuple[int, int]:
    """
    Sync all weekdays between start_date and end_date concurrently using ThreadPoolExecutor.
    """
    cache_key = f"{start_date}_{end_date}"
    _SYNCED_RANGES_CACHE[cache_key] = datetime.utcnow()

    weekdays: list[date] = []
    curr = start_date
    while curr <= end_date:
        if curr.weekday() < 5:
            weekdays.append(curr)
        curr += timedelta(days=1)

    if not weekdays:
        return 0, 0

    all_rows: list[dict] = []
    with ThreadPoolExecutor(max_workers=8) as executor:
        for day_rows in executor.map(fetch_nasdaq_calendar_day, weekdays):
            if day_rows:
                all_rows.extend(day_rows)

    total_saved = 0
    if all_rows:
        with Session(engine) as session:
            bybit_map = get_bybit_stock_map(session)
            bingx_map = get_bingx_stock_map()
            quantfury_map = get_quantfury_stock_map()
            total_saved = save_nasdaq_rows(session, all_rows, bybit_map, bingx_map, quantfury_map)

    return len(weekdays), total_saved


def sync_month_dividends(year: int, month: int) -> tuple[int, int]:
    """
    Sync all weekdays for a specific year and month.
    """
    num_days = calendar.monthrange(year, month)[1]
    start_d = date(year, month, 1)
    end_d = date(year, month, num_days)
    return sync_date_range(start_d, end_d)


def fetch_and_save_symbol_history(symbol: str, asset_type: str = "stock") -> int:
    """
    Fetch comprehensive historical dividend log for a single symbol from Nasdaq & Yahoo Finance.
    """
    clean_symbol = symbol.upper().replace("USDT", "").strip()
    if clean_symbol.startswith("NCSK"):
        clean_symbol = extract_bingx_stock_ticker(clean_symbol)
    clean_symbol = normalize_bybit_stock_ticker(clean_symbol)

    quote_data = fetch_nasdaq_quote_dividends(clean_symbol, asset_type=asset_type)
    rows = quote_data["rows"]
    yield_pct = quote_data["yield_pct"]
    ann_div = quote_data["indicated_annual_dividend"]

    with Session(engine) as session:
        bybit_map = get_bybit_stock_map(session)
        bingx_map = get_bingx_stock_map()

        if rows:
            enriched_rows = []
            for r in rows:
                row_copy = dict(r)
                row_copy["symbol"] = clean_symbol
                if ann_div:
                    row_copy["indicated_Annual_Dividend"] = ann_div
                enriched_rows.append(row_copy)
            saved = save_nasdaq_rows(session, enriched_rows, bybit_map, bingx_map)

            if yield_pct is not None:
                session.execute(
                    update(Dividend)
                    .where(Dividend.symbol == clean_symbol)
                    .values(dividend_yield_pct=Decimal(str(round(yield_pct, 4))))
                )
                session.commit()
            return saved

    # Fallback to Yahoo Finance if Nasdaq quote has no rows (e.g. NYSE stocks/ETFs)
    yahoo_rows = fetch_yahoo_finance_dividends(clean_symbol)
    if yahoo_rows:
        with Session(engine) as session:
            bybit_map = get_bybit_stock_map(session)
            bingx_map = get_bingx_stock_map()
            return save_nasdaq_rows(session, yahoo_rows, bybit_map, bingx_map)

    return 0


def sync_all_bybit_history(max_workers: int = 8) -> dict:
    """
    Sync multi-year dividend history for all Bybit stock and ETF instruments.
    """
    start_time = datetime.utcnow()
    clean_invalid_dividend_mappings()

    with Session(engine) as session:
        stmt = select(Instrument).where(
            Instrument.category == "linear",
            func.lower(Instrument.symbol_type).in_(["stock", "etf"]),
        ).order_by(Instrument.symbol.asc())
        instruments = session.execute(stmt).scalars().all()

    total_instruments = len(instruments)
    logger.info("Starting historical dividend sync for %d Bybit instruments...", total_instruments)

    synced_symbols: list[str] = []
    total_saved = 0

    def _sync_single(inst: Instrument) -> tuple[str, int]:
        clean_sym = normalize_bybit_stock_ticker(inst.base_coin)
        sym_type = (inst.symbol_type or "stock").lower()
        try:
            saved = fetch_and_save_symbol_history(clean_sym, asset_type=sym_type)
            return clean_sym, saved
        except Exception as err:
            logger.warning("Error syncing history for %s (%s): %s", inst.symbol, clean_sym, err)
            return clean_sym, 0

    with ThreadPoolExecutor(max_workers=max_workers) as executor:
        for sym, saved in executor.map(_sync_single, instruments):
            if saved > 0:
                synced_symbols.append(sym)
                total_saved += saved

    elapsed = (datetime.utcnow() - start_time).total_seconds()
    logger.info(
        "Historical dividend sync complete: %d instruments processed, %d records saved in %.2fs",
        total_instruments, total_saved, elapsed,
    )
    return {
        "total_instruments": total_instruments,
        "synced_instruments": len(synced_symbols),
        "total_records_saved": total_saved,
        "elapsed_seconds": round(elapsed, 2),
    }


def sync_upcoming_announcements(months_ahead: int = 3) -> dict:
    """
    Sync dividend announcements from both Quantfury and Nasdaq calendar for current and upcoming months,
    and harmonize all cross-exchange mappings (Bybit, BingX, Quantfury).
    """
    clean_invalid_dividend_mappings()
    today = datetime.utcnow().date()
    start_d = date(today.year, today.month, 1)

    end_year = today.year
    end_month = today.month + months_ahead
    while end_month > 12:
        end_year += 1
        end_month -= 12

    last_day = calendar.monthrange(end_year, end_month)[1]
    end_d = date(end_year, end_month, last_day)

    logger.info("Syncing upcoming dividend announcements from %s to %s...", start_d, end_d)

    # 1. Sync Quantfury corporate actions
    qf_events = 0
    with Session(engine) as session:
        try:
            from app.services.dividends.quantfury import sync_quantfury_dividends_for_range
            qf_events = sync_quantfury_dividends_for_range(session, start_d, end_d)
        except Exception as qf_err:
            logger.warning("Error syncing Quantfury upcoming dividends: %s", qf_err)

    # 2. Sync Nasdaq calendar
    synced_days, total_events = sync_date_range(start_d, end_d)

    # 3. Harmonize cross-exchange mappings
    link_stats = link_all_dividend_exchanges()

    return {
        "start_date": str(start_d),
        "end_date": str(end_d),
        "synced_days": synced_days,
        "nasdaq_events": total_events,
        "quantfury_events": qf_events,
        "link_stats": link_stats,
    }


def sync_all_bingx_history(max_workers: int = 8) -> dict:
    """
    Sync multi-year dividend history for all BingX stock and ETF instruments.
    """
    start_time = datetime.utcnow()
    bingx_map = get_bingx_stock_map()
    total_instruments = len(bingx_map)
    logger.info("Starting historical dividend sync for %d BingX instruments...", total_instruments)

    # First, link existing records in DB to BingX
    initially_linked = link_existing_dividends_to_bingx()

    synced_symbols: list[str] = []
    total_saved = 0

    def _sync_single(item: tuple[str, str]) -> tuple[str, int]:
        ticker, bingx_sym = item
        try:
            saved = fetch_and_save_symbol_history(ticker, asset_type="stock")
            return ticker, saved
        except Exception as err:
            logger.warning("Error syncing history for BingX %s (%s): %s", bingx_sym, ticker, err)
            return ticker, 0

    with ThreadPoolExecutor(max_workers=max_workers) as executor:
        for sym, saved in executor.map(_sync_single, bingx_map.items()):
            if saved > 0:
                synced_symbols.append(sym)
                total_saved += saved

    # Re-link any newly created dividends
    link_existing_dividends_to_bingx()

    elapsed = (datetime.utcnow() - start_time).total_seconds()
    logger.info(
        "BingX dividend sync complete: %d instruments processed, %d records saved in %.2fs",
        total_instruments, total_saved, elapsed,
    )
    return {
        "total_instruments": total_instruments,
        "synced_instruments": len(synced_symbols),
        "total_records_saved": total_saved,
        "initially_linked": initially_linked,
        "elapsed_seconds": round(elapsed, 2),
    }
