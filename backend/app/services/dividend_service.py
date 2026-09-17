import calendar
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
import json
import logging
import re
import urllib.request
from decimal import Decimal

from sqlalchemy import func, or_, select, update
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
    SearchedAssetSummary,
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


def normalize_bybit_stock_ticker(base_coin: str) -> str:
    """
    Normalizes Bybit base coin to standard US ticker symbol.
    e.g. 'AMDSTOCK' -> 'AMD', 'CATSTOCK' -> 'CAT', 'CVXSTOCK' -> 'CVX'
    """
    cleaned = base_coin.upper().strip()
    if cleaned.endswith("STOCK") and len(cleaned) > 5:
        return cleaned[:-5]
    return cleaned


def get_bybit_stock_map(session: Session) -> dict[str, tuple[str, str]]:
    """
    Returns a mapping of uppercase base_coin/normalized ticker -> (bybit_symbol, symbol_type)
    e.g. 'AAPL' -> ('AAPLUSDT', 'stock')
    e.g. 'CVX' -> ('CVXSTOCKUSDT', 'stock')
    Strictly filters for symbol_type in ('stock', 'etf') to avoid commodities like BZUSDT or crypto.
    """
    stmt = select(Instrument.base_coin, Instrument.symbol, Instrument.symbol_type).where(
        Instrument.category == "linear",
        func.lower(Instrument.symbol_type).in_(["stock", "etf"]),
    )
    rows = session.execute(stmt).all()
    mapping: dict[str, tuple[str, str]] = {}
    for base_coin, symbol, sym_type in rows:
        if base_coin:
            s_type = (sym_type or "stock").lower()
            clean_coin = base_coin.upper().strip()
            # Direct mapping
            mapping[clean_coin] = (symbol, s_type)
            # Normalized ticker mapping (e.g. CVXSTOCK -> CVX)
            norm_ticker = normalize_bybit_stock_ticker(clean_coin)
            mapping[norm_ticker] = (symbol, s_type)
    return mapping


def extract_bingx_stock_ticker(symbol: str) -> str:
    """
    Extracts underlying US stock/ETF ticker from BingX contract symbol.
    e.g. 'NCSKAAPL2USD-USDT' -> 'AAPL', 'NCSKTMFUSDT-USDT' -> 'TMF'
    """
    m = re.match(r"^NCSK(.+?)2[A-Z]{3}-USDT$", symbol)
    if m:
        return m.group(1).upper()
    m2 = re.match(r"^NCSK(.+?)USDT-USDT$", symbol)
    if m2:
        return m2.group(1).upper()
    clean = re.sub(r"^NCSK", "", symbol)
    clean = re.sub(r"2[A-Z]{3}-USDT$", "", clean)
    clean = re.sub(r"-?USDT$", "", clean)
    return clean.upper()


_BINGX_STOCK_MAP_CACHE: dict[str, str] = {}
_BINGX_MAP_LAST_FETCH: datetime | None = None


def get_bingx_stock_map() -> dict[str, str]:
    """
    Returns a mapping of normalized ticker -> BingX contract symbol.
    e.g. 'AAPL' -> 'NCSKAAPL2USD-USDT'
    Caches results in memory for 2 hours.
    """
    global _BINGX_STOCK_MAP_CACHE, _BINGX_MAP_LAST_FETCH
    now = datetime.utcnow()
    if _BINGX_STOCK_MAP_CACHE and _BINGX_MAP_LAST_FETCH:
        if (now - _BINGX_MAP_LAST_FETCH).total_seconds() < 7200:
            return _BINGX_STOCK_MAP_CACHE

    try:
        url = "https://open-api.bingx.com/openApi/swap/v2/quote/contracts"
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=10) as resp:
            data = json.loads(resp.read().decode("utf-8")).get("data", [])
            mapping: dict[str, str] = {}
            for item in data:
                sym = item.get("symbol", "")
                if "NCSK" in sym:
                    ticker = extract_bingx_stock_ticker(sym)
                    mapping[ticker] = sym
            _BINGX_STOCK_MAP_CACHE = mapping
            _BINGX_MAP_LAST_FETCH = now
            logger.info("Loaded %d BingX stock contracts", len(mapping))
            return mapping
    except Exception as err:
        logger.warning("Error fetching BingX stock contracts: %s", err)
        return _BINGX_STOCK_MAP_CACHE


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



def clean_invalid_dividend_mappings() -> int:
    """
    Cleans up any invalid bybit_symbol mappings in the dividends table that do NOT
    belong to valid Bybit stock or ETF instruments (e.g. BZUSDT, CLUSDT, etc.).
    """
    with Session(engine) as session:
        valid_symbols_stmt = select(Instrument.symbol).where(
            Instrument.category == "linear",
            func.lower(Instrument.symbol_type).in_(["stock", "etf"]),
        )
        valid_symbols = set(session.execute(valid_symbols_stmt).scalars().all())

        stmt = (
            update(Dividend)
            .where(
                Dividend.bybit_symbol.is_not(None),
                Dividend.bybit_symbol.not_in(valid_symbols),
            )
            .values(bybit_symbol=None, updated_at=datetime.utcnow())
        )
        result = session.execute(stmt)
        cleaned_count = result.rowcount
        session.commit()
        logger.info("Cleaned %d invalid dividend bybit_symbol associations", cleaned_count)
        return cleaned_count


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


def save_nasdaq_rows(
    session: Session,
    rows: list[dict],
    bybit_map: dict[str, tuple[str, str]],
    bingx_map: dict[str, str] | None = None,
) -> int:
    """
    Upsert raw rows from Nasdaq calendar into PostgreSQL dividends table.
    """
    if bingx_map is None:
        bingx_map = get_bingx_stock_map()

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
        bingx_symbol = bingx_map.get(sym) if bingx_map else None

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
            bingx_symbol=bingx_symbol,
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
            total_saved = save_nasdaq_rows(session, all_rows, bybit_map, bingx_map)

    return len(weekdays), total_saved


def sync_month_dividends(year: int, month: int) -> tuple[int, int]:
    """
    Sync all weekdays for a specific year and month.
    """
    num_days = calendar.monthrange(year, month)[1]
    start_d = date(year, month, 1)
    end_d = date(year, month, num_days)
    return sync_date_range(start_d, end_d)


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
    Sync dividend announcements from Nasdaq calendar for current and upcoming months.
    Only events matching Bybit stocks/ETFs are associated and stored.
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
    synced_days, total_events = sync_date_range(start_d, end_d)
    return {
        "start_date": str(start_d),
        "end_date": str(end_d),
        "synced_days": synced_days,
        "events_saved": total_events,
    }


def get_first_business_day(year: int, month: int) -> date:
    d = date(year, month, 1)
    while d.weekday() >= 5:
        d += timedelta(days=1)
    return d


def generate_projected_events(
    session: Session,
    start_date: date,
    end_date: date,
    confirmed_symbols: set[str],
    exchange: str | None = None,
    asset_type: str | None = None,
    search: str | None = None,
) -> list[DividendItemResponse]:
    """
    Project forthcoming dividends for ETFs and recurring dividend payers based on multi-year cycles.
    """
    year = start_date.year
    month = start_date.month

    stmt = (
        select(Dividend)
        .where(
            (Dividend.bybit_symbol.is_not(None)) | (Dividend.bingx_symbol.is_not(None))
        )
        .order_by(Dividend.ex_dividend_date.desc())
    )
    all_records = session.execute(stmt).scalars().all()

    by_sym: dict[str, list[Dividend]] = {}
    for r in all_records:
        if r.symbol not in by_sym:
            by_sym[r.symbol] = []
        by_sym[r.symbol].append(r)

    projected_list: list[DividendItemResponse] = []

    known_names = {
        "SCHD": "Schwab U.S. Dividend Equity ETF",
        "TLT": "iShares 20+ Year Treasury Bond ETF",
        "IEF": "iShares 7-10 Year Treasury Bond ETF",
        "SPY": "SPDR S&P 500 ETF Trust",
        "QQQ": "Invesco QQQ Trust",
        "DIA": "SPDR Dow Jones Industrial Average ETF",
        "IWM": "iShares Russell 2000 ETF",
        "VOO": "Vanguard S&P 500 ETF",
        "VTI": "Vanguard Total Stock Market ETF",
        "BITO": "ProShares Bitcoin Strategy ETF",
        "HYG": "iShares iBoxx $ High Yield Corporate Bond ETF",
        "LQD": "iShares iBoxx $ Investment Grade Corporate Bond ETF",
        "SHY": "iShares 1-3 Year Treasury Bond ETF",
    }

    for sym, hist in by_sym.items():
        if sym in confirmed_symbols:
            continue
        if sym in {"INTC"}:  # indefinitely suspended
            continue
        if len(hist) < 3:
            continue

        latest = hist[0]

        if not search:
            if exchange == "bybit" and not latest.bybit_symbol:
                continue
            elif exchange == "bingx" and not latest.bingx_symbol:
                continue
            elif exchange == "both" and not (latest.bybit_symbol and latest.bingx_symbol):
                continue

        if asset_type and asset_type != "all":
            if (latest.asset_type or "stock").lower() != asset_type.lower():
                continue

        if search:
            q = search.strip().upper().replace("USDT", "")
            if not (
                q in sym
                or (latest.bybit_symbol and q in latest.bybit_symbol)
                or (latest.bingx_symbol and q in latest.bingx_symbol)
            ):
                continue

        recent_dates = [h.ex_dividend_date for h in hist[:6]]
        diffs = [(recent_dates[i] - recent_dates[i + 1]).days for i in range(len(recent_dates) - 1)]
        avg_diff = sum(diffs) / len(diffs) if diffs else 0

        is_expected = False
        target_date: date | None = None

        if 25 <= avg_diff <= 36:
            # Monthly payer (e.g. TLT, IEF, BITO, LQD, HYG, AGNC, USHY, etc.)
            is_expected = True
            days = [d.day for d in recent_dates]
            med_day = sorted(days)[len(days) // 2]
            if med_day <= 3:
                target_date = get_first_business_day(year, month)
            else:
                max_d = min(med_day, 28)
                target_date = date(year, month, max_d)
                if target_date.weekday() >= 5:
                    target_date += timedelta(days=(7 - target_date.weekday()))

        elif 75 <= avg_diff <= 110:
            # Quarterly payer (e.g. SCHD, SPY, QQQ, VOO, VTI, AAPL, MSFT, etc.)
            months = set(d.month for d in recent_dates)
            if month in months:
                is_expected = True
                same_month_hist = [h for h in hist if h.ex_dividend_date.month == month]
                if same_month_hist:
                    past_days = [h.ex_dividend_date.day for h in same_month_hist]
                    med_day = sorted(past_days)[len(past_days) // 2]
                    past_weekdays = [h.ex_dividend_date.weekday() for h in same_month_hist]
                    pref_weekday = max(set(past_weekdays), key=past_weekdays.count)
                    candidates = [
                        date(year, month, d)
                        for d in range(1, 29)
                        if date(year, month, d).weekday() == pref_weekday
                    ]
                    if candidates:
                        target_date = min(candidates, key=lambda d: abs(d.day - med_day))
                    else:
                        target_date = date(year, month, min(med_day, 28))
                else:
                    target_date = date(year, month, 23)

        if is_expected and target_date and start_date <= target_date <= end_date:
            recent_amounts = [float(h.amount) for h in hist[:4]]
            proj_amount = round(sorted(recent_amounts)[len(recent_amounts) // 2], 3)

            pay_d = target_date + timedelta(days=5)
            if pay_d.weekday() >= 5:
                pay_d += timedelta(days=(7 - pay_d.weekday()))

            c_name = latest.company_name or next((h.company_name for h in hist if h.company_name), None) or known_names.get(sym)
            virtual_id = -abs(hash(f"{sym}_{target_date.isoformat()}")) % 10000000

            projected_item = DividendItemResponse(
                id=virtual_id,
                symbol=sym,
                company_name=c_name,
                bybit_symbol=latest.bybit_symbol,
                bingx_symbol=latest.bingx_symbol,
                asset_type=latest.asset_type or "etf",
                dividend_type="Estimated",
                amount=proj_amount,
                currency=latest.currency or "USD",
                ex_dividend_date=target_date,
                payment_date=pay_d,
                frequency="Monthly" if 25 <= avg_diff <= 36 else "Quarterly",
                is_projected=True,
            )
            projected_list.append(projected_item)

    return projected_list


def get_calendar_events(
    start_date: date,
    end_date: date,
    only_bybit: bool = False,
    exchange: str | None = None,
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

        # Exchange filter logic: exchange parameter takes precedence over only_bybit
        # When user explicitly searches for a symbol, we do not constrain by exchange
        # so they can discover the asset even if it is exclusive to another exchange (e.g. searching IEF while on Bybit tab)
        if not search:
            if exchange:
                ex_clean = exchange.lower().strip()
                if ex_clean == "bybit":
                    stmt = stmt.where(Dividend.bybit_symbol.is_not(None))
                elif ex_clean == "bingx":
                    stmt = stmt.where(Dividend.bingx_symbol.is_not(None))
                elif ex_clean == "both":
                    stmt = stmt.where(Dividend.bybit_symbol.is_not(None), Dividend.bingx_symbol.is_not(None))
                # "all" applies no filter
            elif only_bybit:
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
                    Dividend.bingx_symbol.ilike(q),
                )
            )

        stmt = stmt.order_by(Dividend.ex_dividend_date.asc(), Dividend.symbol.asc())
        results = session.execute(stmt).scalars().all()

        search_summary: SearchedAssetSummary | None = None
        if search and search.strip():
            raw_search = search.strip().upper()
            clean_search = raw_search.replace("USDT", "")
            if clean_search.startswith("NCSK"):
                clean_search = extract_bingx_stock_ticker(clean_search)
            clean_search = normalize_bybit_stock_ticker(clean_search)

            # Query historical records for this asset
            hist_stmt = (
                select(Dividend)
                .where(
                    or_(
                        Dividend.symbol == clean_search,
                        Dividend.bybit_symbol == raw_search,
                        Dividend.bingx_symbol == raw_search,
                        Dividend.symbol.ilike(f"{clean_search}%"),
                    )
                )
                .order_by(Dividend.ex_dividend_date.desc())
            )
            hist_records = session.execute(hist_stmt).scalars().all()

            # If no records in DB, check if it's a known Bybit/BingX TradFi ticker and try syncing on-the-fly
            if not hist_records:
                bybit_map = get_bybit_stock_map(session)
                bingx_map = get_bingx_stock_map()
                if clean_search in bybit_map or clean_search in bingx_map:
                    try:
                        fetch_and_save_symbol_history(clean_search)
                        hist_records = session.execute(hist_stmt).scalars().all()
                    except Exception as e:
                        logger.warning("On-the-fly history sync failed for %s: %s", clean_search, e)

            if hist_records:
                latest = hist_records[0]
                total_payments = len(hist_records)

                bybit_sym = next((r.bybit_symbol for r in hist_records if r.bybit_symbol), None)
                bingx_sym = next((r.bingx_symbol for r in hist_records if r.bingx_symbol), None)

                has_in_month = any(
                    start_date <= r.ex_dividend_date <= end_date for r in hist_records
                )

                if clean_search == "INTC":
                    note = (
                        "Intel Corporation suspendió indefinidamente el pago de dividendos a partir de agosto de 2024 "
                        "como parte de su plan de reducción de costes y reestructuración."
                    )
                elif clean_search == "SCHD":
                    if has_in_month:
                        note = f"Dividendo del 3T anunciado con fecha Ex-Date {latest.ex_dividend_date} (${float(latest.amount):.3f})."
                    else:
                        note = (
                            f"Último dividendo registrado: {latest.ex_dividend_date} (${float(latest.amount):.3f}). "
                            "Charles Schwab suele anunciar la distribución trimestral hacia finales de septiembre."
                        )
                elif not has_in_month:
                    if latest.ex_dividend_date < start_date:
                        note = (
                            f"Último dividendo registrado: {latest.ex_dividend_date} (${float(latest.amount):.3f}). "
                            "No tiene fecha de corte (Ex-Date) anunciada para este mes."
                        )
                    else:
                        note = f"Próximo dividendo programado: {latest.ex_dividend_date} (${float(latest.amount):.3f})."
                else:
                    note = f"Dividendo registrado este mes: Ex-Date {latest.ex_dividend_date} (${float(latest.amount):.3f})."

                avail_parts = []
                if bybit_sym:
                    avail_parts.append(f"Bybit ({bybit_sym})")
                if bingx_sym:
                    avail_parts.append(f"BingX ({bingx_sym})")
                if avail_parts:
                    note += f" • Mercados: {', '.join(avail_parts)}"

                comp_name = latest.company_name or next((r.company_name for r in hist_records if r.company_name), None)
                if not comp_name:
                    known_names = {
                        "SCHD": "Schwab U.S. Dividend Equity ETF",
                        "INTC": "Intel Corporation",
                        "IEF": "iShares 7-10 Year Treasury Bond ETF",
                        "TLT": "iShares 20+ Year Treasury Bond ETF",
                        "SPY": "SPDR S&P 500 ETF Trust",
                        "QQQ": "Invesco QQQ Trust",
                        "DIA": "SPDR Dow Jones Industrial Average ETF Trust",
                        "IWM": "iShares Russell 2000 ETF",
                        "VOO": "Vanguard S&P 500 ETF",
                        "VTI": "Vanguard Total Stock Market ETF",
                        "JEPI": "JPMorgan Equity Premium Income ETF",
                        "JEPQ": "JPMorgan Nasdaq Equity Premium Income ETF",
                    }
                    comp_name = known_names.get(latest.symbol)

                search_summary = SearchedAssetSummary(
                    symbol=latest.symbol,
                    company_name=comp_name,
                    bybit_symbol=bybit_sym,
                    bingx_symbol=bingx_sym,
                    total_recorded_payments=total_payments,
                    latest_dividend_date=latest.ex_dividend_date,
                    latest_dividend_amount=float(latest.amount),
                    dividend_yield_pct=float(latest.dividend_yield_pct) if latest.dividend_yield_pct else None,
                    frequency=latest.frequency,
                    status_note=note,
                    has_events_in_month=has_in_month,
                )

        events_list: list[DividendItemResponse] = []
        by_date_map: dict[str, list[DividendItemResponse]] = {}
        bybit_events_count = 0
        bingx_events_count = 0

        for row in results:
            item = DividendItemResponse(
                id=row.id,
                symbol=row.symbol,
                company_name=row.company_name,
                bybit_symbol=row.bybit_symbol,
                bingx_symbol=row.bingx_symbol,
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
            if item.bingx_symbol:
                bingx_events_count += 1

            date_key = row.ex_dividend_date.isoformat()
            if date_key not in by_date_map:
                by_date_map[date_key] = []
            by_date_map[date_key].append(item)

        # Confirmed symbols set
        confirmed_symbols = {item.symbol for item in events_list}

        # Generate projected events for recurring dividend payers (ETFs, etc.)
        projected_events = generate_projected_events(
            session=session,
            start_date=start_date,
            end_date=end_date,
            confirmed_symbols=confirmed_symbols,
            exchange=exchange,
            asset_type=asset_type,
            search=search,
        )

        for p_item in projected_events:
            events_list.append(p_item)
            if p_item.bybit_symbol:
                bybit_events_count += 1
            if p_item.bingx_symbol:
                bingx_events_count += 1

            date_key = p_item.ex_dividend_date.isoformat()
            if date_key not in by_date_map:
                by_date_map[date_key] = []
            by_date_map[date_key].append(p_item)

        # Sort events list by date and symbol
        events_list.sort(key=lambda x: (x.ex_dividend_date, x.symbol))

        # Check if searched asset has a projected event in this month
        if search_summary and not search_summary.has_events_in_month:
            for p_item in projected_events:
                if p_item.symbol == search_summary.symbol:
                    search_summary.has_events_in_month = True
                    search_summary.status_note = (
                        f"Dividendo proyectado para este mes: Ex-Date estimado {p_item.ex_dividend_date} "
                        f"(~${p_item.amount:.3f}). Pendiente de confirmación oficial ante la SEC / Nasdaq."
                    )
                    avail = []
                    if p_item.bybit_symbol:
                        avail.append(f"Bybit ({p_item.bybit_symbol})")
                    if p_item.bingx_symbol:
                        avail.append(f"BingX ({p_item.bingx_symbol})")
                    if avail:
                        search_summary.status_note += f" • Mercados: {', '.join(avail)}"
                    break

        projected_count = sum(1 for e in events_list if e.is_projected)

        return DividendCalendarResponse(
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            total_events=len(events_list),
            bybit_events_count=bybit_events_count,
            bingx_events_count=bingx_events_count,
            projected_events_count=projected_count,
            events=events_list,
            by_date=by_date_map,
            search_asset_summary=search_summary,
        )


def fetch_and_save_symbol_history(symbol: str, asset_type: str = "stock") -> int:
    """
    Fetch comprehensive historical dividend log for a single symbol from Nasdaq & Yahoo Finance.
    """
    clean_symbol = symbol.upper().replace("USDT", "").strip()
    if clean_symbol.startswith("NCSK"):
        clean_symbol = extract_bingx_stock_ticker(clean_symbol)
    clean_symbol = normalize_bybit_stock_ticker(clean_symbol)

    assetclass = "etf" if "etf" in asset_type.lower() else "stocks"
    url = f"https://api.nasdaq.com/api/quote/{clean_symbol}/dividends?assetclass={assetclass}"
    req = urllib.request.Request(url, headers=NASDAQ_HEADERS)

    with Session(engine) as session:
        bybit_map = get_bybit_stock_map(session)
        bingx_map = get_bingx_stock_map()

    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            div_data = data.get("data") or {}
            rows = (div_data.get("dividends") or {}).get("rows") or []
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
                    saved = save_nasdaq_rows(session, enriched_rows, bybit_map, bingx_map)

                    # Update yield on rows for this symbol
                    if yield_pct is not None:
                        session.execute(
                            update(Dividend)
                            .where(Dividend.symbol == clean_symbol)
                            .values(dividend_yield_pct=Decimal(str(round(yield_pct, 4))))
                        )
                        session.commit()
                    return saved
    except Exception as err:
        logger.debug("Error fetching quote dividend history for %s: %s", clean_symbol, err)

    # Fallback to Yahoo Finance if Nasdaq quote has no rows (e.g. NYSE stocks/ETFs)
    return _fetch_yahoo_finance_history(clean_symbol)


def _fetch_yahoo_finance_history(clean_symbol: str) -> int:
    clean_symbol = normalize_bybit_stock_ticker(clean_symbol)
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{clean_symbol}?interval=1d&range=10y&events=div"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"})

    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            chart_res = data.get("chart", {}).get("result", [])
            if not chart_res:
                return 0
            divs = chart_res[0].get("events", {}).get("dividends", {})
            if not divs:
                return 0

            with Session(engine) as session:
                bybit_map = get_bybit_stock_map(session)
                bingx_map = get_bingx_stock_map()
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
                return save_nasdaq_rows(session, rows, bybit_map, bingx_map)
    except Exception as err:
        logger.debug("Yahoo Finance history fallback failed for %s: %s", clean_symbol, err)
        return 0


def get_symbol_history(symbol: str) -> DividendHistoryResponse:
    """
    Get all historical dividend payments for a single symbol with aggregated yield and frequency.
    """
    clean_sym = symbol.upper().replace("USDT", "").strip()
    if clean_sym.startswith("NCSK"):
        clean_sym = extract_bingx_stock_ticker(symbol.upper())

    with Session(engine) as session:
        # Check if requested symbol belongs to a Bybit instrument
        inst_stmt = select(Instrument).where(
            or_(Instrument.symbol == symbol.upper(), Instrument.base_coin == clean_sym)
        )
        inst = session.execute(inst_stmt).scalars().first()

        # If it is a known Bybit instrument that is NOT a stock or ETF (e.g. BZUSDT - Brent Oil), return empty history
        if inst and (inst.symbol_type or "").lower() not in ("stock", "etf"):
            return DividendHistoryResponse(
                symbol=clean_sym,
                bybit_symbol=inst.symbol,
                bingx_symbol=None,
                company_name=inst.symbol,
                current_yield_pct=None,
                annualized_amount=None,
                frequency="N/A",
                total_recorded_payments=0,
                history=[],
            )

        if inst:
            clean_sym = normalize_bybit_stock_ticker(inst.base_coin)

        # Check current DB records
        target_bybit = inst.symbol if inst else symbol.upper()
        stmt = (
            select(Dividend)
            .where(
                or_(
                    Dividend.bybit_symbol == target_bybit,
                    Dividend.symbol == clean_sym,
                    Dividend.bingx_symbol == symbol.upper(),
                )
            )
            .order_by(Dividend.ex_dividend_date.desc())
        )
        existing = session.execute(stmt).scalars().all()

        if len(existing) < 2 and (not inst or (inst.symbol_type or "").lower() in ("stock", "etf")):
            # Attempt to enrich from Nasdaq / Yahoo
            fetch_and_save_symbol_history(clean_sym, asset_type=inst.symbol_type if inst else "stock")
            existing = session.execute(stmt).scalars().all()

        history_items: list[DividendHistoryItem] = []
        company_name = None
        bybit_symbol = None
        bingx_symbol = None
        annual_div = None
        yield_pct = None

        for row in existing:
            if not company_name and row.company_name:
                company_name = row.company_name
            if not bybit_symbol and row.bybit_symbol:
                bybit_symbol = row.bybit_symbol
            if not bingx_symbol and row.bingx_symbol:
                bingx_symbol = row.bingx_symbol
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

        # If bingx_symbol not in rows yet, check bingx_map
        if not bingx_symbol:
            b_map = get_bingx_stock_map()
            bingx_symbol = b_map.get(clean_sym)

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
            bingx_symbol=bingx_symbol,
            company_name=company_name,
            current_yield_pct=yield_pct,
            annualized_amount=annual_div,
            frequency=freq,
            total_recorded_payments=len(history_items),
            history=history_items,
        )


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

