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

BYBIT_STOCK_ALIASES: dict[str, str] = {
    "NOKIA": "NOK",
    "TENCENT": "TCEHY",
    "XIAOMI": "XIACY",
    "BYD": "BYDDY",
    "LENOVO": "LNVGY",
    "MEITUAN": "MPNGF",
    "SMIC": "SIUIF",
}

BINGX_STOCK_ALIASES: dict[str, str] = {
    "CISCO": "CSCO",
    "NETFLIX": "NFLX",
    "IBMR": "IBM",
    "TSMU": "TSM",
    "DISNEY": "DIS",
    "DXC": "DXCM",
}

_BINGX_STOCK_MAP_CACHE: dict[str, str] = {}
_BINGX_MAP_LAST_FETCH: datetime | None = None


def normalize_bybit_stock_ticker(base_coin: str) -> str:
    """
    Normalizes Bybit base coin to standard US ticker symbol.
    e.g. 'AMDSTOCK' -> 'AMD', 'CATSTOCK' -> 'CAT', 'CVXSTOCK' -> 'CVX', 'NOKIA' -> 'NOK'
    """
    cleaned = base_coin.upper().strip()
    if cleaned in BYBIT_STOCK_ALIASES:
        return BYBIT_STOCK_ALIASES[cleaned]
    if cleaned.endswith("STOCK") and len(cleaned) > 5:
        return cleaned[:-5]
    return cleaned


def get_bybit_stock_map(session: Session) -> dict[str, tuple[str, str]]:
    """
    Returns a mapping of uppercase base_coin/normalized ticker -> (bybit_symbol, symbol_type)
    e.g. 'AAPL' -> ('AAPLUSDT', 'stock')
    e.g. 'CVX' -> ('CVXSTOCKUSDT', 'stock')
    e.g. 'NOK' -> ('NOKIAUSDT', 'stock')
    Strictly filters for exchange == 'bybit', status == 'Trading', and symbol_type in ('stock', 'etf').
    """
    stmt = select(Instrument.base_coin, Instrument.symbol, Instrument.symbol_type).where(
        Instrument.exchange == "bybit",
        Instrument.category == "linear",
        Instrument.status == "Trading",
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
            # Alias mapping (e.g. NOKIA -> NOK)
            if clean_coin in BYBIT_STOCK_ALIASES:
                alias = BYBIT_STOCK_ALIASES[clean_coin]
                mapping[alias] = (symbol, s_type)
    return mapping


def extract_bingx_stock_ticker(symbol: str) -> str:
    """
    Extracts underlying US stock/ETF ticker from BingX contract symbol.
    e.g. 'NCSKAAPL2USD-USDT' -> 'AAPL', 'NCSKTMFUSDT-USDT' -> 'TMF', 'NCSKCISCO2USD-USDT' -> 'CSCO'
    """
    m = re.match(r"^NCSK(.+?)2[A-Z]{3}-USDT$", symbol)
    if m:
        raw = m.group(1).upper()
        return BINGX_STOCK_ALIASES.get(raw, raw)
    m2 = re.match(r"^NCSK(.+?)USDT-USDT$", symbol)
    if m2:
        raw = m2.group(1).upper()
        return BINGX_STOCK_ALIASES.get(raw, raw)
    clean = re.sub(r"^NCSK", "", symbol)
    clean = re.sub(r"2[A-Z]{3}-USDT$", "", clean)
    clean = re.sub(r"-?USDT$", "", clean)
    raw = clean.upper()
    return BINGX_STOCK_ALIASES.get(raw, raw)


def get_bingx_stock_map(session: Session | None = None) -> dict[str, str]:
    """
    Returns a mapping of normalized ticker -> BingX contract symbol for all TradFi contracts.
    e.g. 'AAPL' -> 'NCSKAAPL2USD-USDT', 'SCHD' -> 'NCSKSCHD2USD-USDT'
    Caches results in memory for 2 hours.
    """
    global _BINGX_STOCK_MAP_CACHE, _BINGX_MAP_LAST_FETCH
    now = datetime.utcnow()
    if _BINGX_STOCK_MAP_CACHE and _BINGX_MAP_LAST_FETCH:
        if (now - _BINGX_MAP_LAST_FETCH).total_seconds() < 7200:
            return _BINGX_STOCK_MAP_CACHE

    # Attempt to load from PostgreSQL instruments table first
    try:
        from app.db.connection import engine
        from sqlalchemy.orm import Session as DbSession
        with DbSession(engine) as s:
            stmt = select(Instrument.base_coin, Instrument.api_symbol).where(
                Instrument.exchange == "bingx",
                Instrument.category == "linear",
                Instrument.status != "Delisted",
                func.lower(Instrument.symbol_type).in_(["stock", "etf"]),
            )
            db_rows = s.execute(stmt).all()
            if db_rows:
                mapping: dict[str, str] = {}
                for base_coin, api_sym in db_rows:
                    if not api_sym:
                        continue
                    extracted = extract_bingx_stock_ticker(api_sym)
                    if extracted:
                        mapping[extracted] = api_sym
                    if base_coin:
                        b_clean = base_coin.upper().strip()
                        mapping[b_clean] = api_sym
                        if b_clean.endswith("US") and len(b_clean) > 2:
                            mapping[b_clean[:-2]] = api_sym
                _BINGX_STOCK_MAP_CACHE = mapping
                _BINGX_MAP_LAST_FETCH = now
                logger.info("Loaded %d BingX stock contracts from database", len(mapping))
                return mapping
    except Exception as e:
        logger.debug("Could not load BingX map from DB: %s", e)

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
            logger.info("Loaded %d BingX stock contracts from API", len(mapping))
            return mapping
    except Exception as err:
        logger.warning("Error fetching BingX stock contracts: %s", err)
        return _BINGX_STOCK_MAP_CACHE or {}


_QUANTFURY_STOCK_MAP_CACHE: dict[str, str] = {}
_QUANTFURY_MAP_LAST_FETCH: datetime | None = None


def get_quantfury_stock_map() -> dict[str, str]:
    """
    Returns a mapping of normalized US ticker -> Quantfury contract symbol (shortName).
    e.g. 'AAPL' -> 'AAPL.OQ', 'SCHD' -> 'SCHD', 'NVDA' -> 'NVDA.OQ'
    Fetches the institutional instruments directory from Quantfury API.
    Caches results in memory for 6 hours.
    """
    global _QUANTFURY_STOCK_MAP_CACHE, _QUANTFURY_MAP_LAST_FETCH
    now = datetime.utcnow()
    if _QUANTFURY_STOCK_MAP_CACHE and _QUANTFURY_MAP_LAST_FETCH:
        if (now - _QUANTFURY_MAP_LAST_FETCH).total_seconds() < 21600:
            return _QUANTFURY_STOCK_MAP_CACHE

    try:
        from curl_cffi import requests
        from app.services.dividends.quantfury import QUANTFURY_BASE_URL, QUANTFURY_HEADERS

        url = f"{QUANTFURY_BASE_URL}/instruments"
        resp = requests.get(url, headers=QUANTFURY_HEADERS, impersonate="chrome120", timeout=12)
        resp.raise_for_status()
        data = resp.json().get("data", {})
        updated = data.get("updated", [])

        mapping: dict[str, str] = {}
        # First pass: US native shares and ETFs
        for it in updated:
            if it.get("s") == "share" and it.get("eci") == "US":
                sn = it.get("sn", "")
                snd = it.get("snd") or sn
                ticker = snd.split(".")[0].upper().strip()
                if ticker:
                    mapping[ticker] = sn

        # Second pass: Foreign ADRs traded on US exchanges (NOK, TSM, BABA, NVO, AZN, SONY, etc.)
        for it in updated:
            if it.get("s") == "share" and it.get("eci") != "US":
                sn = it.get("sn", "")
                snd = it.get("snd") or sn
                ticker = snd.split(".")[0].upper().strip()
                # Include foreign ADR if ticker does not collide with a US native ticker
                # Avoid non-US domestic exchanges (e.g. .CHI, .PA, .BR) if a direct symbol exists
                if ticker and ticker not in mapping:
                    mapping[ticker] = sn
                # Sony alias: Quantfury shortName is SNE while NYSE ticker is SONY
                if sn == "SNE" or ticker == "SONY":
                    mapping["SONY"] = "SNE"
                    mapping["SNE"] = "SNE"

        if mapping:
            _QUANTFURY_STOCK_MAP_CACHE = mapping
            _QUANTFURY_MAP_LAST_FETCH = now
            logger.info("Loaded %d Quantfury US stock/ETF instruments", len(mapping))
            return mapping
    except Exception as err:
        logger.warning("Error fetching Quantfury stock instruments: %s", err)

    return _QUANTFURY_STOCK_MAP_CACHE or {}
