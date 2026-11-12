"""
Nasdaq and Yahoo Finance Client for Dividend Data.

Handles scraping and parsing of official Nasdaq dividend calendars, quote details,
and Yahoo Finance historical dividend fallbacks.
"""

import json
import logging
import re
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
    for fmt in ("%m/%d/%Y", "%Y-%m-%d", "%Y/%m/%d", "%m/%d/%y", "%d/%m/%Y"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            pass
    return None


def parse_float(val: object) -> float | None:
    """Safely parse a string or numeric value into a float, stripping $, %, commas, and currency labels."""
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return float(val)
    s = str(val).strip()
    # Extract numeric part (e.g. '$1.63', '0.63 USD', '1,234.56')
    m = re.search(r"[-+]?\d[\d,]*(?:\.\d+)?", s)
    if not m:
        return None
    cleaned = m.group(0).replace(",", "")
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
