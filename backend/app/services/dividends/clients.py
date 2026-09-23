import json
import logging
import urllib.request
from datetime import date, datetime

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


def parse_date(d_str: str | None) -> date | None:
    """Parse various date string formats from financial APIs into a date object."""
    if not d_str or str(d_str).strip() in ("", "N/A", "--", "null"):
        return None
    s = str(d_str).strip()
    for fmt in ("%m/%d/%Y", "%Y-%m-%d", "%m/%d/%y"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            pass
    return None


def parse_float(val: object) -> float | None:
    """Safely parse a string or numeric value into a float, stripping $, %, and commas."""
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return float(val)
    cleaned = str(val).replace("$", "").replace(",", "").replace("%", "").strip()
    try:
        return float(cleaned)
    except ValueError:
        return None


def fetch_nasdaq_calendar_day(target_date: date) -> list[dict]:
    """Fetch dividend calendar entries from Nasdaq for a single specific date."""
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


def fetch_nasdaq_quote_dividends(symbol: str, asset_type: str = "stock") -> dict:
    """
    Fetch historical dividend rows and yield metrics for a ticker from Nasdaq quote API.
    Returns a dict with keys: 'rows', 'yield_pct', 'indicated_annual_dividend'.
    """
    assetclass = "etf" if "etf" in asset_type.lower() else "stocks"
    url = f"https://api.nasdaq.com/api/quote/{symbol}/dividends?assetclass={assetclass}"
    req = urllib.request.Request(url, headers=NASDAQ_HEADERS)

    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            div_data = data.get("data") or {}
            rows = (div_data.get("dividends") or {}).get("rows") or []
            yield_str = div_data.get("yield")
            ann_div_str = div_data.get("annualizedDividend")

            return {
                "rows": rows,
                "yield_pct": parse_float(yield_str),
                "indicated_annual_dividend": parse_float(ann_div_str),
            }
    except Exception as err:
        logger.debug("Error fetching quote dividend history for %s: %s", symbol, err)
        return {"rows": [], "yield_pct": None, "indicated_annual_dividend": None}


def fetch_yahoo_finance_dividends(symbol: str) -> list[dict]:
    """
    Fallback dividend fetcher using Yahoo Finance chart v8 API.
    Used when Nasdaq quote has no records (e.g. certain NYSE tickers).
    """
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?interval=1d&range=10y&events=div"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"})

    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            chart_res = data.get("chart", {}).get("result", [])
            if not chart_res:
                return []
            divs = chart_res[0].get("events", {}).get("dividends", {})
            if not divs:
                return []

            rows: list[dict] = []
            for d in divs.values():
                ts = d.get("date")
                amt = d.get("amount")
                if ts and amt:
                    d_date = datetime.utcfromtimestamp(ts).date()
                    rows.append({
                        "symbol": symbol,
                        "dividend_Ex_Date": d_date.strftime("%Y-%m-%d"),
                        "amount": amt,
                        "type": "Cash",
                    })
            return rows
    except Exception as err:
        logger.debug("Yahoo Finance history fallback failed for %s: %s", symbol, err)
        return []


_EXCHANGE_PRICES_CACHE: tuple[dict[str, tuple[float, float | None, float | None]], dict[str, tuple[float, float | None, float | None]]] = ({}, {})
_EXCHANGE_PRICES_LAST_FETCH: datetime | None = None


def get_live_exchange_prices() -> tuple[dict[str, tuple[float, float | None, float | None]], dict[str, tuple[float, float | None, float | None]]]:
    """
    Fetches bulk ticker quotes from Bybit and BingX public endpoints.
    Returns (bybit_map, bingx_map), where mapping is: symbol -> (last_price, pnl_24h_pct, turnover_24h).
    Caches for 45 seconds to prevent rate-limiting and guarantee instant calendar rendering.
    """
    global _EXCHANGE_PRICES_CACHE, _EXCHANGE_PRICES_LAST_FETCH
    now = datetime.utcnow()
    if _EXCHANGE_PRICES_LAST_FETCH and (now - _EXCHANGE_PRICES_LAST_FETCH).total_seconds() < 45:
        return _EXCHANGE_PRICES_CACHE

    bybit_map: dict[str, tuple[float, float | None, float | None]] = {}
    bingx_map: dict[str, tuple[float, float | None, float | None]] = {}

    # 1. Fetch Bybit linear tickers
    try:
        url_bybit = "https://api.bybit.com/v5/market/tickers?category=linear"
        req_b = urllib.request.Request(url_bybit, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req_b, timeout=4) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            for item in data.get("result", {}).get("list", []):
                sym = item.get("symbol")
                lp = item.get("lastPrice")
                if sym and lp:
                    try:
                        pnl = float(item.get("price24hPcnt", 0)) * 100 if item.get("price24hPcnt") else None
                        to_val = item.get("turnover24h")
                        turnover = float(to_val) if to_val else None
                        bybit_map[sym.upper()] = (float(lp), pnl, turnover)
                    except ValueError:
                        pass
    except Exception as err:
        logger.warning("Error fetching Bybit bulk ticker prices: %s", err)

    # 2. Fetch BingX swap tickers
    try:
        url_bingx = "https://open-api.bingx.com/openApi/swap/v2/quote/ticker"
        req_bx = urllib.request.Request(url_bingx, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req_bx, timeout=4) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            for item in data.get("data", []):
                sym = item.get("symbol")
                lp = item.get("lastPrice")
                if sym and lp:
                    try:
                        pnl = float(item.get("priceChangePercent", 0)) if item.get("priceChangePercent") else None
                        qv_val = item.get("quoteVolume")
                        turnover = float(qv_val) if qv_val else None
                        val = (float(lp), pnl, turnover)
                        bingx_map[sym] = val
                        from app.transformations.bingx.bingx_instruments_transformer import to_canonical_bingx_symbol
                        can = to_canonical_bingx_symbol(sym)
                        if can:
                            bingx_map[can] = val
                            if can.endswith("USDT"):
                                bingx_map[can[:-4]] = val
                    except ValueError:
                        pass
    except Exception as err:
        logger.warning("Error fetching BingX bulk ticker prices: %s", err)

    if bybit_map or bingx_map:
        _EXCHANGE_PRICES_CACHE = (bybit_map, bingx_map)
        _EXCHANGE_PRICES_LAST_FETCH = now

    return _EXCHANGE_PRICES_CACHE

