import calendar
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
import json
import logging
import urllib.request
from decimal import Decimal

from sqlalchemy import or_, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.db.connection import engine
from app.models.dividend import Dividend
from app.models.instrument import Instrument
from app.schemas.dividend import (
    DividendCalendarResponse,
    DividendHistoryItem,
    DividendHistoryResponse,
    DividendItemResponse,
)

logger = logging.getLogger(__name__)

NASDAQ_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json, text/plain, */*",
    "Origin": "https://www.nasdaq.com",
    "Referer": "https://www.nasdaq.com/",
}


def _parse_date(d_str: str | None) -> date | None:
    if not d_str or str(d_str).strip() in ("", "N/A", "--", "null"):
        return None
    s = str(d_str).strip()
    for fmt in ("%m/%d/%Y", "%Y-%m-%d", "%m/%d/%y"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            pass
    return None


def _parse_float(val: object) -> float | None:
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return float(val)
    cleaned = str(val).replace("$", "").replace(",", "").replace("%", "").strip()
    try:
        return float(cleaned)
    except ValueError:
        return None


def get_bybit_stock_map(session: Session) -> dict[str, tuple[str, str]]:
    """
    Returns a mapping of uppercase base_coin -> (bybit_symbol, symbol_type)
    e.g. 'AAPL' -> ('AAPLUSDT', 'stock')
    """
    stmt = select(Instrument.base_coin, Instrument.symbol, Instrument.symbol_type).where(
        Instrument.category == "linear"
    )
    rows = session.execute(stmt).all()
    mapping: dict[str, tuple[str, str]] = {}
    for base_coin, symbol, sym_type in rows:
        if base_coin:
            mapping[base_coin.upper()] = (symbol, (sym_type or "stock").lower())
    return mapping


_SYNCED_RANGES_CACHE: dict[str, datetime] = {}


def fetch_nasdaq_calendar_day(target_date: date) -> list[dict]:
    """
    Fetch dividend calendar from Nasdaq for a single date.
    """
    date_str = target_date.strftime("%Y-%m-%d")
    url = f"https://api.nasdaq.com/api/calendar/dividends?date={date_str}"
    req = urllib.request.Request(url, headers=NASDAQ_HEADERS)

    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            if not data:
                return []
            calendar_data = (data.get("data") or {}).get("calendar") or {}
            rows = calendar_data.get("rows") or []
            return rows
    except Exception as err:
        logger.debug("Nasdaq calendar fetch error for date %s: %s", date_str, err)
        return []


def save_nasdaq_rows(session: Session, rows: list[dict], bybit_map: dict[str, tuple[str, str]]) -> int:
    """
    Upsert raw rows from Nasdaq calendar into PostgreSQL dividends table.
    """
    saved_count = 0
    now = datetime.utcnow()

    for r in rows:
        raw_symbol = r.get("symbol")
        if not raw_symbol:
            continue
        sym = raw_symbol.upper().strip()

        ex_date = _parse_date(r.get("dividend_Ex_Date") or r.get("exOrEffDate"))
        if not ex_date:
            continue

        amount_val = _parse_float(r.get("dividend_Rate") or r.get("amount"))
        if amount_val is None or amount_val <= 0:
            continue

        bybit_info = bybit_map.get(sym)
        bybit_symbol = bybit_info[0] if bybit_info else None
        inferred_asset_type = bybit_info[1] if bybit_info else ("etf" if "ETF" in (r.get("companyName") or "") else "stock")

        record_date = _parse_date(r.get("record_Date") or r.get("recordDate"))
        payment_date = _parse_date(r.get("payment_Date") or r.get("paymentDate"))
        announcement_date = _parse_date(r.get("announcement_Date") or r.get("declarationDate"))
        annual_div = _parse_float(r.get("indicated_Annual_Dividend") or r.get("annualizedDividend"))

        div_type = r.get("type") or "Cash"
        company_name = r.get("companyName")

        stmt = pg_insert(Dividend).values(
            symbol=sym,
            company_name=company_name,
            bybit_symbol=bybit_symbol,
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
                "bybit_symbol": stmt.excluded.bybit_symbol,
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
            total_saved = save_nasdaq_rows(session, all_rows, bybit_map)

    return len(weekdays), total_saved


def sync_month_dividends(year: int, month: int) -> tuple[int, int]:
    """
    Sync all weekdays for a specific year and month.
    """
    num_days = calendar.monthrange(year, month)[1]
    start_d = date(year, month, 1)
    end_d = date(year, month, num_days)
    return sync_date_range(start_d, end_d)


def get_calendar_events(
    start_date: date,
    end_date: date,
    only_bybit: bool = False,
    asset_type: str | None = None,
    search: str | None = None,
    auto_sync: bool = True,
) -> DividendCalendarResponse:
    """
    Retrieve dividend events for the date range, grouping by date for calendar rendering.
    """
    cache_key = f"{start_date}_{end_date}"
    recently_synced = False
    if cache_key in _SYNCED_RANGES_CACHE:
        diff_sec = (datetime.utcnow() - _SYNCED_RANGES_CACHE[cache_key]).total_seconds()
        if diff_sec < 7200:  # 2 hours cache for empty/synced ranges
            recently_synced = True

    with Session(engine) as session:
        # Check if we have events stored in this range
        count_stmt = select(Dividend.id).where(
            Dividend.ex_dividend_date.between(start_date, end_date)
        )
        existing_count = len(session.execute(count_stmt).scalars().all())

    # Auto-sync on first visit if no events in range and not recently checked
    if existing_count == 0 and auto_sync and not recently_synced:
        try:
            sync_date_range(start_date, end_date)
        except Exception as err:
            logger.warning("Auto sync failed for %s to %s: %s", start_date, end_date, err)

    with Session(engine) as session:
        stmt = select(Dividend).where(
            Dividend.ex_dividend_date.between(start_date, end_date)
        )

        if only_bybit:
            stmt = stmt.where(Dividend.bybit_symbol.is_not(None))

        if asset_type and asset_type != "all":
            stmt = stmt.where(Dividend.asset_type == asset_type.lower())

        if search:
            q = f"%{search.strip().upper()}%"
            stmt = stmt.where(
                or_(
                    Dividend.symbol.ilike(q),
                    Dividend.company_name.ilike(q),
                    Dividend.bybit_symbol.ilike(q),
                )
            )

        stmt = stmt.order_by(Dividend.ex_dividend_date.asc(), Dividend.symbol.asc())
        results = session.execute(stmt).scalars().all()

        events_list: list[DividendItemResponse] = []
        by_date_map: dict[str, list[DividendItemResponse]] = {}
        bybit_events_count = 0

        for row in results:
            item = DividendItemResponse(
                id=row.id,
                symbol=row.symbol,
                company_name=row.company_name,
                bybit_symbol=row.bybit_symbol,
                asset_type=row.asset_type or "stock",
                dividend_type=row.dividend_type or "Cash",
                amount=float(row.amount),
                currency=row.currency or "USD",
                ex_dividend_date=row.ex_dividend_date,
                record_date=row.record_date,
                payment_date=row.payment_date,
                announcement_date=row.announcement_date,
                indicated_annual_dividend=float(row.indicated_annual_dividend) if row.indicated_annual_dividend else None,
                dividend_yield_pct=float(row.dividend_yield_pct) if row.dividend_yield_pct else None,
                frequency=row.frequency,
            )
            events_list.append(item)
            if item.bybit_symbol:
                bybit_events_count += 1

            date_key = row.ex_dividend_date.isoformat()
            if date_key not in by_date_map:
                by_date_map[date_key] = []
            by_date_map[date_key].append(item)

        return DividendCalendarResponse(
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            total_events=len(events_list),
            bybit_events_count=bybit_events_count,
            events=events_list,
            by_date=by_date_map,
        )


def fetch_and_save_symbol_history(symbol: str) -> int:
    """
    Fetch comprehensive historical dividend log for a single symbol from Nasdaq & Yahoo Finance.
    """
    clean_symbol = symbol.upper().replace("USDT", "").strip()
    url = f"https://api.nasdaq.com/api/quote/{clean_symbol}/dividends?assetclass=stocks"
    req = urllib.request.Request(url, headers=NASDAQ_HEADERS)

    with Session(engine) as session:
        bybit_map = get_bybit_stock_map(session)

    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            div_data = data.get("data", {})
            rows = div_data.get("dividends", {}).get("rows", [])
            yield_str = div_data.get("yield")
            ann_div_str = div_data.get("annualizedDividend")

            yield_pct = _parse_float(yield_str)
            ann_div = _parse_float(ann_div_str)

            if rows:
                with Session(engine) as session:
                    # Enrich rows with symbol and annualized stats
                    enriched_rows = []
                    for r in rows:
                        row_copy = dict(r)
                        row_copy["symbol"] = clean_symbol
                        if ann_div:
                            row_copy["indicated_Annual_Dividend"] = ann_div
                        enriched_rows.append(row_copy)
                    saved = save_nasdaq_rows(session, enriched_rows, bybit_map)

                    # Update yield on rows for this symbol
                    if yield_pct is not None:
                        session.execute(
                            select(Dividend)
                            .where(Dividend.symbol == clean_symbol)
                            .execution_options(synchronize_session=False)
                        )
                    return saved
    except Exception as err:
        logger.warning("Error fetching quote dividend history for %s: %s", clean_symbol, err)

    # Fallback to Yahoo Finance if Nasdaq quote has no rows
    return _fetch_yahoo_finance_history(clean_symbol)


def _fetch_yahoo_finance_history(clean_symbol: str) -> int:
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{clean_symbol}?interval=1d&range=5y&events=div"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})

    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            chart_res = data.get("chart", {}).get("result", [])
            if not chart_res:
                return 0
            divs = chart_res[0].get("events", {}).get("dividends", {})
            if not divs:
                return 0

            with Session(engine) as session:
                bybit_map = get_bybit_stock_map(session)
                rows = []
                for d in divs.values():
                    ts = d.get("date")
                    amt = d.get("amount")
                    if ts and amt:
                        d_date = datetime.utcfromtimestamp(ts).date()
                        rows.append({
                            "symbol": clean_symbol,
                            "dividend_Ex_Date": d_date.strftime("%Y-%m-%d"),
                            "amount": amt,
                            "type": "Cash",
                        })
                return save_nasdaq_rows(session, rows, bybit_map)
    except Exception as err:
        logger.warning("Yahoo Finance history fallback failed for %s: %s", clean_symbol, err)
        return 0


def get_symbol_history(symbol: str) -> DividendHistoryResponse:
    """
    Get all historical dividend payments for a single symbol with aggregated yield and frequency.
    """
    clean_sym = symbol.upper().replace("USDT", "").strip()

    with Session(engine) as session:
        # Check current DB records
        stmt = (
            select(Dividend)
            .where(or_(Dividend.symbol == clean_sym, Dividend.bybit_symbol == symbol.upper()))
            .order_by(Dividend.ex_dividend_date.desc())
        )
        existing = session.execute(stmt).scalars().all()

        if len(existing) < 2:
            # Attempt to enrich from Nasdaq / Yahoo
            fetch_and_save_symbol_history(clean_sym)
            existing = session.execute(stmt).scalars().all()

        history_items: list[DividendHistoryItem] = []
        company_name = None
        bybit_symbol = None
        annual_div = None
        yield_pct = None

        for row in existing:
            if not company_name and row.company_name:
                company_name = row.company_name
            if not bybit_symbol and row.bybit_symbol:
                bybit_symbol = row.bybit_symbol
            if not annual_div and row.indicated_annual_dividend:
                annual_div = float(row.indicated_annual_dividend)
            if not yield_pct and row.dividend_yield_pct:
                yield_pct = float(row.dividend_yield_pct)

            history_items.append(
                DividendHistoryItem(
                    ex_dividend_date=row.ex_dividend_date,
                    record_date=row.record_date,
                    payment_date=row.payment_date,
                    announcement_date=row.announcement_date,
                    amount=float(row.amount),
                    dividend_type=row.dividend_type or "Cash",
                    currency=row.currency or "USD",
                    yield_pct=float(row.dividend_yield_pct) if row.dividend_yield_pct else None,
                )
            )

        # Estimate payment frequency (Quarterly if ~4 payments/year, Monthly if ~12, Annual if 1)
        freq = "Quarterly"
        if len(history_items) >= 4:
            dates = [h.ex_dividend_date for h in history_items[:6]]
            diffs = [(dates[i] - dates[i + 1]).days for i in range(len(dates) - 1)]
            avg_diff = sum(diffs) / len(diffs) if diffs else 90
            if avg_diff < 45:
                freq = "Monthly"
            elif avg_diff > 300:
                freq = "Annual"
            elif 70 <= avg_diff <= 115:
                freq = "Quarterly"
            elif 150 <= avg_diff <= 210:
                freq = "Semi-Annual"

        # Calculate annualized amount if not present
        if not annual_div and history_items:
            recent_amt = history_items[0].amount
            multiplier = 12 if freq == "Monthly" else 4 if freq == "Quarterly" else 2 if freq == "Semi-Annual" else 1
            annual_div = round(recent_amt * multiplier, 4)

        return DividendHistoryResponse(
            symbol=clean_sym,
            bybit_symbol=bybit_symbol,
            company_name=company_name,
            current_yield_pct=yield_pct,
            annualized_amount=annual_div,
            frequency=freq,
            total_recorded_payments=len(history_items),
            history=history_items,
        )
