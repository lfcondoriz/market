import json
import logging
import re
import urllib.request
from datetime import datetime
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.instrument import Instrument

logger = logging.getLogger(__name__)

KNOWN_ETF_NAMES: dict[str, str] = {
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
    "JEPI": "JPMorgan Equity Premium Income ETF",
    "JEPQ": "JPMorgan Nasdaq Equity Premium Income ETF",
    "INTC": "Intel Corporation",
}

_BINGX_STOCK_MAP_CACHE: dict[str, str] = {}
_BINGX_MAP_LAST_FETCH: datetime | None = None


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
