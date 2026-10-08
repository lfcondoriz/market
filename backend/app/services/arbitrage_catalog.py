import json
import logging
import os
import re
from pathlib import Path
from typing import Any

from curl_cffi import requests

logger = logging.getLogger(__name__)

CATALOG_FILE_PATH = Path(__file__).resolve().parent.parent / "data" / "arbitrage_catalog.json"

QUANTFURY_INSTRUMENTS_URL = "https://n1.trdngbcknd.com/v13/instruments"
QUANTFURY_HEADERS = {
    "custom-deviceid": "0396cc61-5e84-4a40-bce2-23641dfdc8de",
    "custom-language": "1",
    "custom-platform": "3",
    "accept": "application/json, text/plain, */*",
    "Origin": "https://trading.quantfury.com",
    "Referer": "https://trading.quantfury.com/",
}


def _extract_bingx_ticker(sym: str) -> str:
    """Extract standard ticker from BingX contract name."""
    m = re.match(r"^NCSK(.+?)2[A-Z]{3}-USDT$", sym)
    if m:
        return m.group(1).upper()
    m2 = re.match(r"^NCSK(.+?)USDT-USDT$", sym)
    if m2:
        return m2.group(1).upper()
    clean = re.sub(r"^NCSK", "", sym)
    clean = re.sub(r"2[A-Z]{3}-USDT$", "", clean)
    clean = re.sub(r"-?USDT$", "", clean)
    return clean.upper()


def build_and_save_catalog() -> dict[str, list[dict[str, Any]]]:
    """
    Fetches the full instrument catalog from Quantfury and crosses it with
    BingX and Bybit derivatives to build a comprehensive multi-asset arbitrage catalog.
    Saves the result to `app/data/arbitrage_catalog.json`.
    """
    logger.info("Building full arbitrage catalog from Quantfury, BingX, and Bybit...")

    # 1. Fetch Quantfury full catalog (3,500+ instruments)
    try:
        r_qf = requests.get(
            QUANTFURY_INSTRUMENTS_URL,
            headers=QUANTFURY_HEADERS,
            impersonate="chrome120",
            timeout=25,
        )
        r_qf.raise_for_status()
        qf_data = r_qf.json().get("data", {}).get("updated", [])
    except Exception as err:
        logger.error("Failed to fetch Quantfury instruments catalog: %s", err)
        return load_catalog()

    # Index QF instruments by type
    qf_stocks: dict[str, dict[str, Any]] = {}
    qf_crypto: dict[str, dict[str, Any]] = {}
    qf_etfs: dict[str, dict[str, Any]] = {}

    for it in qf_data:
        t_type = it.get("t")
        sn = it.get("sn", "")
        snd = it.get("snd", "").upper()
        n = it.get("n", "")

        info = {"sn": sn, "snd": snd, "name": n}

        if t_type == 1:  # US Stocks
            if snd:
                qf_stocks[snd] = info
        elif t_type == 5:  # Crypto
            qf_crypto[sn.upper()] = info
            if snd:
                qf_crypto[snd.upper()] = info
        elif t_type == 6:  # ETFs
            if snd:
                qf_etfs[snd] = info

    # 2. Fetch BingX tickers
    bingx_tickers: list[str] = []
    try:
        r_bng = requests.get("https://open-api.bingx.com/openApi/swap/v2/quote/ticker", timeout=10)
        if r_bng.status_code == 200:
            bingx_tickers = [it.get("symbol", "") for it in r_bng.json().get("data", [])]
    except Exception as err:
        logger.warning("Error fetching BingX tickers for catalog: %s", err)

    # 3. Fetch Bybit linear tickers
    bybit_symbols_set: set[str] = set()
    try:
        r_byb = requests.get("https://api.bybit.com/v5/market/tickers?category=linear", timeout=10)
        if r_byb.status_code == 200:
            bybit_symbols_set = {
                it.get("symbol", "")
                for it in r_byb.json().get("result", {}).get("list", [])
            }
    except Exception as err:
        logger.warning("Error fetching Bybit tickers for catalog: %s", err)

    # 4. Cross-match Crypto
    crypto_list: list[dict[str, Any]] = []
    # Known high-priority crypto pairs
    priority_crypto = ["BTC", "ETH", "SOL", "XRP", "DOGE", "ADA", "AVAX", "LINK", "SUI", "NEAR", "BNB"]

    for b_sym in bingx_tickers:
        if b_sym.endswith("-USDT") and not b_sym.startswith("NC"):
            base = b_sym.replace("-USDT", "").upper()
            qf_key = f"{base}/USDT"
            if qf_key in qf_crypto:
                qf_obj = qf_crypto[qf_key]
                byb_sym = f"{base}USDT" if f"{base}USDT" in bybit_symbols_set else None
                crypto_list.append({
                    "symbol": base,
                    "asset_name": qf_obj["name"],
                    "category": "crypto",
                    "qf_symbol": qf_obj["sn"],
                    "bingx_symbol": b_sym,
                    "bybit_symbol": byb_sym,
                    "priority": 1 if base in priority_crypto else 2,
                })

    # Sort crypto by priority, then symbol
    crypto_list.sort(key=lambda x: (x["priority"], x["symbol"]))

    # 5. Cross-match Stocks & ETFs
    stocks_list: list[dict[str, Any]] = []
    etfs_list: list[dict[str, Any]] = []

    priority_stocks = ["TSLA", "NVDA", "AAPL", "MSTR", "AMZN", "MSFT", "GOOGL", "AMD", "META", "COIN", "PLTR", "INTC", "MCD", "JPM"]
    priority_etfs = ["SPY", "QQQ", "TLT", "SCHD", "IWM", "XLF", "XLE", "SMH"]

    for b_sym in bingx_tickers:
        if b_sym.startswith("NCSK"):
            t = _extract_bingx_ticker(b_sym)
            byb_sym = f"{t}USDT" if f"{t}USDT" in bybit_symbols_set else None

            if t in qf_stocks:
                qf_obj = qf_stocks[t]
                stocks_list.append({
                    "symbol": t,
                    "asset_name": qf_obj["name"],
                    "category": "stock",
                    "qf_symbol": qf_obj["sn"],
                    "bingx_symbol": b_sym,
                    "bybit_symbol": byb_sym,
                    "priority": 1 if t in priority_stocks else 2,
                })
            elif t in qf_etfs:
                qf_obj = qf_etfs[t]
                etfs_list.append({
                    "symbol": t,
                    "asset_name": qf_obj["name"],
                    "category": "etf",
                    "qf_symbol": qf_obj["sn"],
                    "bingx_symbol": b_sym,
                    "bybit_symbol": byb_sym,
                    "priority": 1 if t in priority_etfs else 2,
                })

    stocks_list.sort(key=lambda x: (x["priority"], x["symbol"]))
    etfs_list.sort(key=lambda x: (x["priority"], x["symbol"]))

    catalog = {
        "crypto": crypto_list,
        "stocks": stocks_list,
        "etfs": etfs_list,
        "all": crypto_list + stocks_list + etfs_list,
    }

    # Save to disk
    CATALOG_FILE_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(CATALOG_FILE_PATH, "w", encoding="utf-8") as f:
        json.dump(catalog, f, indent=2, ensure_ascii=False)

    logger.info(
        "Saved catalog: %d crypto, %d stocks, %d ETFs (total %d pairs)",
        len(crypto_list),
        len(stocks_list),
        len(etfs_list),
        len(catalog["all"]),
    )
    return catalog


def load_catalog() -> dict[str, list[dict[str, Any]]]:
    """
    Loads catalog from disk. If not found or empty, builds it.
    """
    if CATALOG_FILE_PATH.exists():
        try:
            with open(CATALOG_FILE_PATH, "r", encoding="utf-8") as f:
                data = json.load(f)
                if data and isinstance(data, dict) and "all" in data:
                    return data
        except Exception as err:
            logger.warning("Error reading catalog file: %s", err)

    return build_and_save_catalog()
