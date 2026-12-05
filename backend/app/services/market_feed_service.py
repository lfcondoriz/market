"""
market_feed_service.py - Unified Live Market Data Feeds.
Provides standardized ticker, order book (Bid/Ask), and funding rate fetchers across:
- Bybit Linear Perpetuals
- BingX Swap & Standard Perpetuals
- Binance Futures (USDⓈ-M)
- Quantfury Live Price Feeds (/price + Binance Spot fallback)
- Funding metrics and upcoming dividend calendars
"""

import logging
import time
from datetime import date, datetime, timedelta, timezone
from typing import Any

import requests
from curl_cffi import requests as cffi_requests
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db.connection import engine
from app.services.dividends.quantfury import QUANTFURY_BASE_URL, QUANTFURY_HEADERS

logger = logging.getLogger(__name__)

# In-memory caches
_QF_CACHE: dict[str, dict[str, float]] = {}
_QF_CACHE_TIMESTAMP: float = 0.0
_QF_LAST_SOURCE: str = "Feed Directo QF"
_BINANCE_CACHE: dict[str, Any] = {"timestamp": 0.0, "data": {}}


def format_countdown(next_time_ms: int | None) -> str:
    """Format millisecond epoch to HH:MM:SS countdown string."""
    if not next_time_ms:
        return "--:--:--"
    now_ms = int(time.time() * 1000)
    diff_sec = max(0, int((next_time_ms - now_ms) / 1000))
    hours = diff_sec // 3600
    minutes = (diff_sec % 3600) // 60
    seconds = diff_sec % 60
    return f"{hours:02d}:{minutes:02d}:{seconds:02d}"


def _nth_weekday(year: int, month: int, weekday: int, n: int) -> date:
    """Return the n-th occurrence (1-indexed) of weekday (0=Mon..6=Sun) in a month."""
    first = date(year, month, 1)
    offset = (weekday - first.weekday()) % 7
    return date(year, month, 1 + offset + (n - 1) * 7)


def _last_weekday(year: int, month: int, weekday: int) -> date:
    """Return the last occurrence of weekday (0=Mon..6=Sun) in a month."""
    next_month = date(year + 1, 1, 1) if month == 12 else date(year, month + 1, 1)
    last_day = next_month - timedelta(days=1)
    offset = (last_day.weekday() - weekday) % 7
    return last_day - timedelta(days=offset)


def _observed_holiday(d: date) -> date:
    """Shift weekend US fixed holidays to Friday/Monday per NYSE rules."""
    if d.weekday() == 5:
        return d - timedelta(days=1)
    if d.weekday() == 6:
        return d + timedelta(days=1)
    return d


def _good_friday(year: int) -> date:
    """Compute Good Friday using the Gregorian Easter algorithm."""
    a = year % 19
    b = year // 100
    c = year % 100
    d = b // 4
    e = b % 4
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i = c // 4
    k = c % 4
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    month = (h + l - 7 * m + 114) // 31
    day = ((h + l - 7 * m + 114) % 31) + 1
    return date(year, month, day) - timedelta(days=2)


def _get_nyse_session_info(d: date) -> tuple[bool, int, str | None]:
    """
    Determine if date d is an active NYSE trading day, its closing minute (ET),
    and an optional holiday/early-close label.
    """
    if d.weekday() >= 5:
        return False, 16 * 60, None

    y = d.year
    holidays = {
        _observed_holiday(date(y, 1, 1)): "Año Nuevo",
        _nth_weekday(y, 1, 0, 3): "MLK Day",
        _nth_weekday(y, 2, 0, 3): "Presidents' Day",
        _good_friday(y): "Viernes Santo",
        _last_weekday(y, 5, 0): "Memorial Day",
        _observed_holiday(date(y, 6, 19)): "Juneteenth",
        _observed_holiday(date(y, 7, 4)): "Día de la Independencia",
        _nth_weekday(y, 9, 0, 1): "Labor Day",
        _nth_weekday(y, 11, 3, 4): "Thanksgiving",
        _observed_holiday(date(y, 12, 25)): "Navidad",
    }
    if d in holidays:
        return False, 16 * 60, holidays[d]

    thanksgiving = _nth_weekday(y, 11, 3, 4)
    black_friday = thanksgiving + timedelta(days=1)
    if d == black_friday:
        return True, 13 * 60, "Black Friday (Cierre temprano 13:00 EST)"
    if d == date(y, 7, 3) and date(y, 7, 4).weekday() < 5:
        return True, 13 * 60, "Víspera 4 de Julio (Cierre temprano 13:00 EST)"
    if d == date(y, 12, 24) and date(y, 12, 25).weekday() < 5:
        return True, 13 * 60, "Nochebuena (Cierre temprano 13:00 EST)"

    return True, 16 * 60, None


def get_detailed_us_stock_market_status() -> tuple[bool, str, str, str]:
    """
    Check if the US Stock Market (NYSE/Nasdaq) is currently open for regular trading.
    Uses America/New_York timezone to accurately handle DST, holidays, and 13:00 EST early closes.
    Returns (is_open, status_text, countdown_text, hours_text).
    """
    try:
        from zoneinfo import ZoneInfo
        now_ny = datetime.now(ZoneInfo("America/New_York"))
    except Exception:
        now_ny = datetime.now(timezone.utc) - timedelta(hours=5)

    today_ny = now_ny.date()
    ny_time_minutes = now_ny.hour * 60 + now_ny.minute
    open_minutes = 9 * 60 + 30   # 09:30 AM
    is_trading_day, close_minutes, note = _get_nyse_session_info(today_ny)
    hours_text = (
        "09:30 - 13:00 EST (11:30 - 15:00 hs ART)"
        if close_minutes == 13 * 60
        else "09:30 - 16:00 EST (11:30 - 18:00 hs ART)"
    )

    # Helper to compute minutes until next NYSE open
    def _next_open_countdown() -> tuple[str, str]:
        probe = today_ny + timedelta(days=1)
        for _ in range(7):
            ok, _, _ = _get_nyse_session_info(probe)
            if ok:
                break
            probe += timedelta(days=1)
        days_diff = (probe - today_ny).days
        mins_until = (days_diff * 24 * 60) - ny_time_minutes + open_minutes
        h = max(0, mins_until // 60)
        m = max(0, mins_until % 60)
        day_label = "mañana" if days_diff == 1 else ("el Lunes" if probe.weekday() == 0 else "próxima rueda")
        return f"Abre {day_label} en {h}h {m}m", day_label

    if not is_trading_day:
        countdown, day_label = _next_open_countdown()
        reason = f"Feriado {note}" if note else "Fin de semana"
        return False, f"Cerrado ({reason} - Abre {day_label} 09:30 EST)", countdown, hours_text

    if open_minutes <= ny_time_minutes < close_minutes:
        diff_mins = close_minutes - ny_time_minutes
        h = max(0, diff_mins // 60)
        m = max(0, diff_mins % 60)
        countdown = f"Cierra en {h}h {m}m"
        status = f"Mercado Abierto ({note})" if note else "Mercado Abierto (Sesión Regular NYSE/Nasdaq)"
        return True, status, countdown, hours_text
    elif ny_time_minutes < open_minutes:
        diff_mins = open_minutes - ny_time_minutes
        h = max(0, diff_mins // 60)
        m = max(0, diff_mins % 60)
        countdown = f"Abre en {h}h {m}m"
        return False, f"Cerrado (Abre en {h}h {m}m - 09:30 EST)", countdown, hours_text
    else:
        countdown, day_label = _next_open_countdown()
        reason = note if note else "Post-Market finalizado"
        return False, f"Cerrado ({reason} - Abre {day_label} 09:30 EST)", countdown, hours_text


def get_us_stock_market_status() -> tuple[bool, str]:
    """Check if the US Stock Market (NYSE/Nasdaq) is currently open for regular trading."""
    is_open, status, _, _ = get_detailed_us_stock_market_status()
    return is_open, status


def fetch_crypto_underlying_spot(symbols: list[str]) -> dict[str, dict[str, float]]:
    """
    Quantfury executes crypto orders directly against Binance Spot book with zero fees.
    Uses Binance single bulk bookTicker endpoint for instant sub-second resolution.
    """
    quotes: dict[str, dict[str, float]] = {}
    try:
        r = requests.get("https://api.binance.com/api/v3/ticker/bookTicker", timeout=5)
        if r.status_code == 200:
            book_map = {it.get("symbol", ""): it for it in r.json()}
            for sym in symbols:
                clean = sym.replace("/", "").upper()
                tick = book_map.get(clean)
                if tick:
                    bid = float(tick.get("bidPrice") or 0.0)
                    ask = float(tick.get("askPrice") or 0.0)
                    if bid > 0 and ask > 0:
                        quotes[sym] = {"bid": round(bid, 4), "ask": round(ask, 4), "last": round(bid, 4)}
    except Exception as err:
        logger.warning("Error fetching bulk Binance spot bookTicker: %s", err)
    return quotes


def fetch_stock_underlying_fallback() -> dict[str, dict[str, float]]:
    """
    Fallback prices for stocks/ETFs from DB funding_metrics_summary when QF /price is rate-limited.
    """
    quotes: dict[str, dict[str, float]] = {}
    try:
        from app.db.connection import engine
        from sqlalchemy.orm import Session
        from sqlalchemy import text
        with Session(engine) as session:
            rows = session.execute(
                text("""
                    SELECT symbol, last_price 
                    FROM funding_metrics_summary 
                    WHERE exchange IN ('bingx', 'bybit') AND last_price IS NOT NULL AND last_price > 0
                """)
            ).fetchall()
            for r in rows:
                sym = str(r[0]).upper().replace("-USDT", "").replace("USDT", "")
                lp = float(r[1])
                quotes[sym] = {"bid": lp, "ask": lp, "last": lp}
    except Exception as exc:
        logger.warning("Error loading stock fallback prices from DB: %s", exc)
    return quotes


_QF_BLOCKED_UNTIL: float = 0.0


def fetch_quantfury_trades_batch(short_names: list[str]) -> tuple[dict[str, dict[str, float]], str]:
    """
    Fetch real-time Bid, Ask, and Last prices directly from Quantfury's native /price endpoint.
    Uses 30-second cache with persistent in-memory and database fallback to prevent 429 rate limits.
    Falls back gracefully to Binance Spot and DB prices if Quantfury encounters any connectivity issue.
    """
    global _QF_CACHE, _QF_CACHE_TIMESTAMP, _QF_LAST_SOURCE, _QF_BLOCKED_UNTIL
    now = time.time()
    
    # Return fresh cache if within TTL (30 seconds)
    if _QF_CACHE and (now - _QF_CACHE_TIMESTAMP) < 30.0:
        return _QF_CACHE, _QF_LAST_SOURCE

    # If currently backoff-throttled due to 429, don't spam QF; use fast fallbacks
    if now < _QF_BLOCKED_UNTIL:
        if _QF_CACHE:
            return _QF_CACHE, "Feed Directo QF (Caché 429)"
        spot_fallback = fetch_crypto_underlying_spot(short_names)
        stock_fallback = fetch_stock_underlying_fallback()
        combined = {**stock_fallback, **spot_fallback}
        if combined:
            _QF_CACHE = combined
            _QF_CACHE_TIMESTAMP = now
            _QF_LAST_SOURCE = "Feed Spot QF (Binance/DB)"
            return combined, _QF_LAST_SOURCE

    url = f"{QUANTFURY_BASE_URL}/price"
    parsed: dict[str, dict[str, float]] = {}
    chunk_size = 100
    chunks = [short_names[i:i + chunk_size] for i in range(0, len(short_names), chunk_size)] if short_names else []

    try:
        for idx, chunk in enumerate(chunks):
            if idx > 0:
                time.sleep(0.05)
            resp = cffi_requests.post(
                url,
                headers=QUANTFURY_HEADERS,
                json={"shortNames": chunk},
                impersonate="chrome120",
                timeout=5,
            )
            if resp.status_code == 200:
                data = resp.json().get("data", [])
                for item in data:
                    sn = item.get("n", "")
                    bid = float(item.get("b") or 0.0)
                    ask = float(item.get("a") or 0.0)
                    last_p = float(item.get("p") or 0.0)
                    
                    if bid == 0.0 and last_p > 0.0:
                        bid = last_p
                    if ask == 0.0 and last_p > 0.0:
                        ask = last_p
                    if bid > ask:
                        bid, ask = ask, bid
                    
                    parsed[sn] = {
                        "bid": round(bid, 4),
                        "ask": round(ask, 4),
                        "last": round(last_p, 4),
                    }
            elif resp.status_code == 429:
                logger.warning("Quantfury /price rate limit (429) hit. Backing off for 120s.")
                _QF_BLOCKED_UNTIL = now + 120.0
                if _QF_CACHE:
                    if parsed:
                        _QF_CACHE.update(parsed)
                    return _QF_CACHE, "Feed Directo QF (Caché 429)"
                break

        if parsed:
            if _QF_CACHE:
                _QF_CACHE.update(parsed)
            else:
                _QF_CACHE = parsed
            _QF_CACHE_TIMESTAMP = now
            _QF_LAST_SOURCE = "Feed Directo QF (Live)"
            return _QF_CACHE, _QF_LAST_SOURCE
    except Exception as err:
        logger.warning("Error contacting Quantfury /price: %s", err)

    # Fallback to cache if available
    if _QF_CACHE and (now - _QF_CACHE_TIMESTAMP) < 600.0:
        return _QF_CACHE, "Feed Directo QF (Caché)"

    # Fallback to underlying exchange order book (Binance Spot for crypto + DB for stocks)
    spot_fallback = fetch_crypto_underlying_spot(short_names)
    stock_fallback = fetch_stock_underlying_fallback()
    combined = {**stock_fallback, **spot_fallback}
    if combined:
        _QF_CACHE = combined
        _QF_CACHE_TIMESTAMP = now
        _QF_LAST_SOURCE = "Feed Spot QF (Binance/DB)"
        return combined, _QF_LAST_SOURCE

    return _QF_CACHE or {}, _QF_LAST_SOURCE


def fetch_bingx_tickers_and_funding() -> tuple[dict[str, dict[str, float]], dict[str, dict[str, Any]]]:
    """Fetch BingX 24h tickers and funding rates in 2 bulk requests."""
    tickers_map: dict[str, dict[str, float]] = {}
    funding_map: dict[str, dict[str, Any]] = {}
    
    try:
        r_ticker = requests.get(
            "https://open-api.bingx.com/openApi/swap/v2/quote/ticker",
            timeout=8,
        )
        if r_ticker.status_code == 200:
            for it in r_ticker.json().get("data", []):
                sym = it.get("symbol", "")
                bid = float(it.get("bidPrice") or 0.0)
                ask = float(it.get("askPrice") or 0.0)
                last = float(it.get("lastPrice") or 0.0)
                tickers_map[sym] = {"bid": bid, "ask": ask, "last": last}
    except Exception as err:
        logger.error("Error fetching BingX tickers: %s", err)

    try:
        r_fund = requests.get(
            "https://open-api.bingx.com/openApi/swap/v2/quote/premiumIndex",
            timeout=8,
        )
        if r_fund.status_code == 200:
            for it in r_fund.json().get("data", []):
                sym = it.get("symbol", "")
                rate = float(it.get("lastFundingRate") or 0.0)
                next_t = int(it.get("nextFundingTime") or 0)
                hours = int(it.get("fundingIntervalHours") or 8)
                funding_map[sym] = {
                    "rate": rate,
                    "next_time_ms": next_t,
                    "interval_hours": hours,
                }
    except Exception as err:
        logger.error("Error fetching BingX premiumIndex: %s", err)

    return tickers_map, funding_map


def fetch_bybit_linear_tickers() -> dict[str, dict[str, Any]]:
    """Fetch Bybit linear tickers (bid, ask, funding, next funding time) in 1 bulk request."""
    tickers_map: dict[str, dict[str, Any]] = {}
    try:
        r_bybit = requests.get(
            "https://api.bybit.com/v5/market/tickers?category=linear",
            timeout=8,
        )
        if r_bybit.status_code == 200:
            for it in r_bybit.json().get("result", {}).get("list", []):
                sym = it.get("symbol", "")
                bid = float(it.get("bid1Price") or 0.0)
                ask = float(it.get("ask1Price") or 0.0)
                last = float(it.get("lastPrice") or 0.0)
                rate = float(it.get("fundingRate") or 0.0)
                next_t = int(it.get("nextFundingTime") or 0)
                hours = int(it.get("fundingIntervalHour") or 8)
                tickers_map[sym] = {
                    "bid": bid,
                    "ask": ask,
                    "last": last,
                    "rate": rate,
                    "next_time_ms": next_t,
                    "interval_hours": hours,
                }
    except Exception as err:
        logger.error("Error fetching Bybit tickers: %s", err)
    
    return tickers_map


def fetch_binance_tickers_and_funding() -> dict[str, dict[str, Any]]:
    """
    Fetch Binance Futures bookTicker (bid/ask) and premiumIndex (funding rate & next time).
    Cached in memory for 4 seconds.
    """
    global _BINANCE_CACHE
    now = time.time()
    if (now - _BINANCE_CACHE["timestamp"]) < 4.0 and _BINANCE_CACHE["data"]:
        return _BINANCE_CACHE["data"]

    tickers: dict[str, dict[str, Any]] = {}
    try:
        # 1. Fetch bookTicker for bids and asks
        r_book = requests.get("https://fapi.binance.com/fapi/v1/ticker/bookTicker", timeout=5)
        if r_book.status_code == 200:
            for item in r_book.json():
                sym = item.get("symbol", "")
                bid = float(item.get("bidPrice") or 0.0)
                ask = float(item.get("askPrice") or 0.0)
                if sym:
                    tickers[sym] = {"bid": bid, "ask": ask, "last": bid}

        # 2. Fetch premiumIndex for funding rate & countdown
        r_fund = requests.get("https://fapi.binance.com/fapi/v1/premiumIndex", timeout=5)
        if r_fund.status_code == 200:
            for item in r_fund.json():
                sym = item.get("symbol", "")
                rate = float(item.get("lastFundingRate") or 0.0)
                next_t = int(item.get("nextFundingTime") or 0)
                mark_p = float(item.get("markPrice") or 0.0)
                if sym in tickers:
                    tickers[sym]["rate"] = rate
                    tickers[sym]["next_time_ms"] = next_t
                    tickers[sym]["interval_hours"] = 8
                    if tickers[sym]["last"] == 0.0 and mark_p > 0:
                        tickers[sym]["last"] = mark_p

        _BINANCE_CACHE = {"timestamp": now, "data": tickers}
        return tickers
    except Exception as exc:
        logger.warning("Error fetching Binance tickers/funding: %s", exc)
        return _BINANCE_CACHE.get("data", {})


def fetch_funding_metrics_map() -> dict[tuple[str, str], dict[str, Any]]:
    """
    Fetch median_7d_pct, decay_ratio_24h_7d, pos_ratio_pct for quick lookup.
    Key: (exchange.lower(), canonical_symbol.upper())
    """
    mapping: dict[tuple[str, str], dict[str, Any]] = {}
    try:
        with Session(engine) as session:
            rows = session.execute(
                text("""
                    SELECT exchange, symbol, median_7d_pct, decay_ratio_24h_7d, pos_ratio_pct
                    FROM funding_metrics_summary
                """)
            ).fetchall()
            for r in rows:
                ex = str(r[0]).lower()
                sym = str(r[1]).upper().replace("-", "")
                mapping[(ex, sym)] = {
                    "median_7d_pct": float(r[2]) if r[2] is not None else None,
                    "decay_ratio_24h_7d": float(r[3]) if r[3] is not None else None,
                    "pos_ratio_pct": float(r[4]) if r[4] is not None else None,
                }
    except Exception as exc:
        logger.warning("Failed to fetch funding metrics summary: %s", exc)
    return mapping


def fetch_upcoming_dividends_map() -> dict[str, dict[str, Any]]:
    """
    Fetch stocks with upcoming ex-dividend dates in the next 14 days.
    Key: symbol (e.g. 'PFE', 'IBM', 'AAPL')
    """
    div_map: dict[str, dict[str, Any]] = {}
    try:
        with Session(engine) as session:
            rows = session.execute(
                text("""
                    SELECT symbol, ex_dividend_date, amount
                    FROM dividends
                    WHERE ex_dividend_date >= CURRENT_DATE
                      AND ex_dividend_date <= CURRENT_DATE + INTERVAL '14 days'
                    ORDER BY ex_dividend_date ASC
                """)
            ).fetchall()
            for r in rows:
                sym = str(r[0]).upper()
                if sym not in div_map:
                    div_map[sym] = {
                        "ex_dividend_date": str(r[1]),
                        "amount": float(r[2] or 0.0),
                    }
    except Exception as exc:
        logger.warning("Notice: failed to load upcoming dividends map: %s", exc)
    return div_map
