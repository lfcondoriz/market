import json
import logging
import time
import urllib.request
from typing import Any

from app.transformations.bingx.bingx_instruments_transformer import to_canonical_bingx_symbol

logger = logging.getLogger(__name__)

_BYBIT_TICKERS_CACHE: dict[str, Any] = {"timestamp": 0.0, "data": {}}
_BINGX_TICKERS_CACHE: dict[str, Any] = {"timestamp": 0.0, "data": {}}
_BINANCE_TICKERS_CACHE: dict[str, Any] = {"timestamp": 0.0, "data": {}}
_HYPERLIQUID_TICKERS_CACHE: dict[str, Any] = {"timestamp": 0.0, "data": {}}


def get_bybit_live_tickers(category: str = "linear") -> dict[str, dict]:
    """
    Fetch live tickers for all active linear contracts from Bybit API.
    Cached in memory for 10 seconds.
    """
    global _BYBIT_TICKERS_CACHE
    now = time.time()
    if now - _BYBIT_TICKERS_CACHE["timestamp"] < 10.0 and _BYBIT_TICKERS_CACHE["data"]:
        return _BYBIT_TICKERS_CACHE["data"]

    try:
        url = f"https://api.bybit.com/v5/market/tickers?category={category}"
        req = urllib.request.Request(url, headers={"User-Agent": "MarketApp/1.0"})
        with urllib.request.urlopen(req, timeout=4.0) as res:
            payload = json.loads(res.read().decode("utf-8"))
            items = payload.get("result", {}).get("list", [])
            live_dict = {item["symbol"]: item for item in items if "symbol" in item}
            _BYBIT_TICKERS_CACHE = {"timestamp": now, "data": live_dict}
            return live_dict
    except Exception as e:
        logger.warning("Notice: Using cached/fallback Bybit live tickers (%s)", e)

    return _BYBIT_TICKERS_CACHE.get("data", {})


def get_bingx_live_tickers() -> dict[str, dict]:
    """
    Fetch live tickers and premium index for all perpetual contracts from BingX API.
    Cached in memory for 10 seconds.
    """
    global _BINGX_TICKERS_CACHE
    now = time.time()
    if now - _BINGX_TICKERS_CACHE["timestamp"] < 10.0 and _BINGX_TICKERS_CACHE["data"]:
        return _BINGX_TICKERS_CACHE["data"]

    try:
        merged: dict[str, dict] = {}
        # 1. Fetch 24h ticker data
        url_tickers = "https://open-api.bingx.com/openApi/swap/v2/quote/ticker"
        req_tickers = urllib.request.Request(url_tickers, headers={"User-Agent": "MarketApp/1.0"})

        with urllib.request.urlopen(req_tickers, timeout=4.0) as res:
            p = json.loads(res.read().decode("utf-8"))
            for item in p.get("data", []):
                sym = item.get("symbol")
                if sym:
                    data = {
                        "lastPrice": item.get("lastPrice"),
                        "price24hPcnt": item.get("priceChangePercent"),
                        "turnover24h": item.get("quoteVolume"),
                        "volume24h": item.get("volume"),
                    }
                    merged[sym] = data
                    can_sym = to_canonical_bingx_symbol(sym)
                    if can_sym:
                        merged[can_sym] = data

        # 2. Fetch live premium index & funding rates
        url_pi = "https://open-api.bingx.com/openApi/swap/v2/quote/premiumIndex"
        req_pi = urllib.request.Request(url_pi, headers={"User-Agent": "MarketApp/1.0"})
        with urllib.request.urlopen(req_pi, timeout=4.0) as res:
            p = json.loads(res.read().decode("utf-8"))
            for item in p.get("data", []):
                sym = item.get("symbol")
                if sym:
                    pi_data = {
                        "fundingRate": item.get("lastFundingRate"),
                        "nextFundingTime": item.get("nextFundingTime"),
                        "markPrice": item.get("markPrice"),
                        "fundingIntervalHours": item.get("fundingIntervalHours"),
                    }
                    if sym not in merged:
                        merged[sym] = {}
                    merged[sym].update(pi_data)
                    can_sym = to_canonical_bingx_symbol(sym)
                    if can_sym:
                        if can_sym not in merged:
                            merged[can_sym] = {}
                        merged[can_sym].update(pi_data)

        _BINGX_TICKERS_CACHE = {"timestamp": now, "data": merged}
        return merged
    except Exception as e:
        logger.warning("Notice: Using cached/fallback BingX live tickers (%s)", e)

    return _BINGX_TICKERS_CACHE.get("data", {})


def get_binance_live_tickers() -> dict[str, dict]:
    """
    Fetch live tickers and premium index for all USDⓈ-M perpetual contracts from Binance Futures API.
    Cached in memory for 10 seconds.
    """
    global _BINANCE_TICKERS_CACHE
    now = time.time()
    if now - _BINANCE_TICKERS_CACHE["timestamp"] < 10.0 and _BINANCE_TICKERS_CACHE["data"]:
        return _BINANCE_TICKERS_CACHE["data"]

    try:
        merged: dict[str, dict] = {}

        # 1. Fetch 24h ticker data
        url_tickers = "https://fapi.binance.com/fapi/v1/ticker/24hr"
        req_tickers = urllib.request.Request(url_tickers, headers={"User-Agent": "MarketApp/1.0"})
        with urllib.request.urlopen(req_tickers, timeout=4.0) as res:
            items = json.loads(res.read().decode("utf-8"))
            for item in items:
                sym = item.get("symbol")
                if sym:
                    merged[sym] = {
                        "lastPrice": item.get("lastPrice"),
                        "price24hPcnt": item.get("priceChangePercent"),
                        "turnover24h": item.get("quoteVolume"),
                        "volume24h": item.get("volume"),
                    }

        # 2. Fetch live premium index & funding rates
        url_pi = "https://fapi.binance.com/fapi/v1/premiumIndex"
        req_pi = urllib.request.Request(url_pi, headers={"User-Agent": "MarketApp/1.0"})
        with urllib.request.urlopen(req_pi, timeout=4.0) as res:
            items = json.loads(res.read().decode("utf-8"))
            for item in items:
                sym = item.get("symbol")
                if sym:
                    pi_data = {
                        "fundingRate": item.get("lastFundingRate"),
                        "nextFundingTime": item.get("nextFundingTime"),
                        "markPrice": item.get("markPrice"),
                    }
                    if sym not in merged:
                        merged[sym] = {}
                    merged[sym].update(pi_data)

        _BINANCE_TICKERS_CACHE = {"timestamp": now, "data": merged}
        return merged
    except Exception as e:
        logger.warning("Notice: Using cached/fallback Binance live tickers (%s)", e)

    return _BINANCE_TICKERS_CACHE.get("data", {})


def get_hyperliquid_live_tickers() -> dict[str, dict]:
    """
    Fetch live tickers and 1-hour funding rates for all perpetual contracts from Hyperliquid Info API.
    Cached in memory for 10 seconds.
    """
    global _HYPERLIQUID_TICKERS_CACHE
    now = time.time()
    if now - _HYPERLIQUID_TICKERS_CACHE["timestamp"] < 10.0 and _HYPERLIQUID_TICKERS_CACHE["data"]:
        return _HYPERLIQUID_TICKERS_CACHE["data"]

    try:
        from app.services.hyperliquid_service import fetch_hyperliquid_live_tickers
        tickers = fetch_hyperliquid_live_tickers()
        if tickers:
            _HYPERLIQUID_TICKERS_CACHE = {"timestamp": now, "data": tickers}
            return tickers
    except Exception as e:
        logger.warning("Notice: Using cached/fallback Hyperliquid live tickers (%s)", e)

    return _HYPERLIQUID_TICKERS_CACHE.get("data", {})
