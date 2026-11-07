import json
import logging
import time
import urllib.error
import urllib.request
from typing import Any

logger = logging.getLogger(__name__)

HYPERLIQUID_API_URL = "https://api.hyperliquid.xyz/info"
USER_AGENT = "MarketApp/1.0"

# HIP-3 classification sets for Trade[XYZ] equities, ETFs, commodities, and FX
XYZ_COMMODITIES = {
    "GOLD", "SILVER", "BRENTOIL", "CL", "COPPER", "CORN", "NATGAS",
    "PALLADIUM", "PLATINUM", "URANIUM", "WHEAT", "ALUMINIUM", "HO", "TTF",
}
XYZ_FOREX = {"EUR", "GBP", "JPY", "KRW", "DXY"}
XYZ_INDICES = {"XYZ100", "SPCX", "SP500", "JP225", "KR200", "IBOV", "NIFTY", "VIX", "VOL"}
XYZ_ETFS = {
    "SOXL", "MAGS", "EWJ", "EWT", "EWY", "EWZ", "KORU", "KSTR", "SMH",
    "TLT", "URNM", "XBI", "XLE", "SNXX", "LYTE", "MUU", "NCLD",
}


def classify_xyz_symbol(coin: str) -> str:
    """Classifies an HIP-3 Trade[XYZ] asset into stock, ETF, commodity, forex, or index."""
    clean = coin.replace("xyz:", "").upper().strip()
    if clean in XYZ_COMMODITIES:
        return "commodity"
    if clean in XYZ_FOREX:
        return "forex"
    if clean in XYZ_INDICES:
        return "index"
    if clean in XYZ_ETFS:
        return "ETF"
    return "stock"


def _make_hl_request(payload: dict[str, Any], timeout: float = 6.0, retries: int = 2) -> Any:
    """Execute a JSON POST request against the Hyperliquid Info API with backoff on 429."""
    data_bytes = json.dumps(payload).encode("utf-8")
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(
                HYPERLIQUID_API_URL,
                data=data_bytes,
                headers={"Content-Type": "application/json", "User-Agent": USER_AGENT},
            )
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code == 429 and attempt < retries:
                time.sleep(0.5 * (attempt + 1))
                continue
            raise
        except Exception:
            if attempt < retries:
                time.sleep(0.3)
                continue
            raise


def fetch_hyperliquid_meta_and_contexts(dex: str | None = None) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """
    Fetch perpetual instruments and their live market contexts in 1 bulk call.
    dex=None queries native crypto perps (235 assets).
    dex='xyz' queries HIP-3 Trade[XYZ] perps (142 stocks, ETFs, commodities, FX).
    Returns: (universe_list, asset_contexts_list)
    """
    payload: dict[str, Any] = {"type": "metaAndAssetCtxs"}
    if dex:
        payload["dex"] = dex

    try:
        data = _make_hl_request(payload, timeout=6.0)
        if isinstance(data, list) and len(data) >= 2:
            universe = data[0].get("universe", [])
            asset_ctxs = data[1]
            return universe, asset_ctxs
    except Exception as e:
        logger.error("Error fetching Hyperliquid metaAndAssetCtxs (dex=%s): %s", dex, e)
    return [], []


def fetch_hyperliquid_live_tickers() -> dict[str, dict[str, Any]]:
    """
    Fetch live tickers for all active Hyperliquid perpetual contracts across:
    1. Native DEX (235 crypto perps)
    2. HIP-3 Trade[XYZ] DEX (142 stocks, ETFs, commodities, FX)
    Returns a dictionary mapping both coin ticker (e.g. 'BTC', 'AMD') and symbol (e.g. 'BTC-PERP', 'AMD-PERP')
    to standard live ticker metrics.
    """
    now_s = int(time.time())
    next_hour_ms = ((now_s // 3600) + 1) * 3600 * 1000

    results: dict[str, dict[str, Any]] = {}

    batches = [
        (fetch_hyperliquid_meta_and_contexts(dex=None), "crypto", None),
        (fetch_hyperliquid_meta_and_contexts(dex="xyz"), "hip3_xyz", "xyz"),
    ]

    for (universe, asset_ctxs), origin_type, dex_name in batches:
        if not universe or not asset_ctxs:
            continue

        for i, u in enumerate(universe):
            raw_name = u.get("name", "").strip()
            if not raw_name or i >= len(asset_ctxs):
                continue

            ctx = asset_ctxs[i]
            impact_pxs = ctx.get("impactPxs") or []
            mid_px = float(ctx.get("midPx") or ctx.get("markPx") or 0.0)
            mark_px = float(ctx.get("markPx") or mid_px)
            oracle_px = float(ctx.get("oraclePx") or mark_px)

            # Top-of-book bid and ask from impactPxs or fallback to mid
            bid = float(impact_pxs[0]) if len(impact_pxs) > 0 and impact_pxs[0] else mid_px
            ask = float(impact_pxs[1]) if len(impact_pxs) > 1 and impact_pxs[1] else mid_px
            last_price = mark_px

            # Hyperliquid quotes funding rate as 1-hour rate in decimal (e.g. 0.0000125 = 0.00125%/h)
            rate_1h = float(ctx.get("funding") or 0.0)
            rate_1h_pct = rate_1h * 100.0
            rate_8h_pct = rate_1h_pct * 8.0
            rate_24h_pct = rate_1h_pct * 24.0
            apr_pct = rate_1h_pct * 8760.0  # 24 * 365

            volume_24h_usd = float(ctx.get("dayNtlVlm") or 0.0)
            open_interest = float(ctx.get("openInterest") or 0.0)
            open_interest_usd = open_interest * mark_px

            prev_day_px = float(ctx.get("prevDayPx") or mark_px)
            price_24h_pct = round(((mark_px - prev_day_px) / prev_day_px) * 100.0, 2) if prev_day_px > 0 else 0.0

            if dex_name == "xyz":
                coin = raw_name.replace("xyz:", "").upper().strip()
                sym_type = classify_xyz_symbol(coin)
                trade_url = f"https://app.hyperliquid.xyz/trade/{raw_name}"
                display_name = f"{coin}-USDC"
                api_symbol = raw_name
            else:
                coin = raw_name.upper().strip()
                sym_type = "crypto"
                trade_url = f"https://app.hyperliquid.xyz/trade/{coin}"
                display_name = f"{coin}-PERP"
                api_symbol = coin

            canonical_symbol = f"{coin}-PERP"
            if dex_name == "xyz" and coin == "STX":
                canonical_symbol = "STX-USDC"

            ticker_data: dict[str, Any] = {
                "exchange": "hyperliquid",
                "symbol": canonical_symbol,
                "canonical_symbol": canonical_symbol,
                "base_coin": coin,
                "quote_coin": "USDC",
                "symbol_type": sym_type,
                "display_name": display_name,
                "api_symbol": api_symbol,
                # Standard snake_case
                "last_price": last_price,
                "mark_price": mark_px,
                "oracle_price": oracle_px,
                "bid": bid,
                "ask": ask,
                "funding_rate": rate_1h,
                "funding_rate_pct": rate_1h_pct,
                "funding_rate_8h_pct": rate_8h_pct,
                "funding_rate_24h_pct": rate_24h_pct,
                "apr_pct": apr_pct,
                "funding_interval_hours": 1,
                "next_funding_time_ms": next_hour_ms,
                "volume_24h_usd": volume_24h_usd,
                "open_interest": open_interest,
                "open_interest_usd": open_interest_usd,
                "max_leverage": u.get("maxLeverage", 50),
                "sz_decimals": u.get("szDecimals", 3),
                "trade_url": trade_url,
                # CamelCase aliases for scanner & live ticker consumers
                "lastPrice": str(last_price),
                "markPrice": str(mark_px),
                "oraclePrice": str(oracle_px),
                "fundingRate": str(rate_1h),
                "fundingIntervalHours": 1,
                "nextFundingTime": str(next_hour_ms),
                "volume24h": str(volume_24h_usd),
                "turnover24h": str(volume_24h_usd),
                "openInterest": str(open_interest),
                "openInterestValue": str(open_interest_usd),
                "price24hPcnt": str(price_24h_pct),
            }

            # Store with standard keys for easy lookup by any engine
            results[coin] = ticker_data
            results[canonical_symbol] = ticker_data
            results[f"{coin}-USDC"] = ticker_data
            results[f"{coin}USDC"] = ticker_data
            results[f"{coin}USDT"] = ticker_data
            if dex_name:
                results[raw_name] = ticker_data

    return results


def fetch_hyperliquid_predicted_fundings() -> dict[str, list[dict[str, Any]]]:
    """
    Fetch Hyperliquid's native multi-exchange comparison endpoint.
    Compares HlPerp (1h), BinPerp (4h/8h) and BybitPerp (4h/8h).
    """
    payload = {"type": "predictedFundings"}
    try:
        data = _make_hl_request(payload, timeout=6.0)
        res_map: dict[str, list[dict[str, Any]]] = {}
        if isinstance(data, list):
            for item in data:
                if len(item) >= 2:
                    coin = item[0].upper().strip()
                    venues_raw = item[1]
                    venue_list: list[dict[str, Any]] = []
                    for v_pair in venues_raw:
                        if not isinstance(v_pair, (list, tuple)) or len(v_pair) < 2:
                            continue
                        v_name, v_info = v_pair[0], v_pair[1]
                        if not v_info or not isinstance(v_info, dict):
                            continue
                        rate_raw = float(v_info.get("fundingRate") or 0.0)
                        interval = int(v_info.get("fundingIntervalHours") or 1)
                        venue_list.append({
                            "venue": v_name,
                            "funding_rate": rate_raw,
                            "funding_rate_pct": rate_raw * 100.0,
                            "interval_hours": interval,
                            "next_funding_time_ms": v_info.get("nextFundingTime"),
                        })
                    res_map[coin] = venue_list
        return res_map
    except Exception as e:
        logger.error("Error fetching Hyperliquid predictedFundings: %s", e)
    return {}


def fetch_hyperliquid_funding_history(
    coin: str,
    start_time_ms: int,
    end_time_ms: int | None = None,
) -> list[dict[str, Any]]:
    """
    Fetch historical funding rate points for a specific coin on Hyperliquid.
    Automatically handles HIP-3 'xyz:' prefix for stocks/ETFs/commodities.
    """
    clean_coin = (
        coin.replace("-PERP", "")
        .replace("-USDC", "")
        .replace("USDT", "")
        .replace("USDC", "")
        .upper()
        .strip()
    )

    if clean_coin.startswith("XYZ:"):
        target_coin = clean_coin.lower()  # e.g. xyz:AMD
    else:
        # Check if this coin belongs to HIP-3 xyz
        tickers = fetch_hyperliquid_live_tickers()
        t = tickers.get(clean_coin)
        if t and t.get("api_symbol", "").startswith("xyz:"):
            target_coin = t["api_symbol"]
        else:
            target_coin = clean_coin

    payload: dict[str, Any] = {
        "type": "fundingHistory",
        "coin": target_coin,
        "startTime": start_time_ms,
    }
    if end_time_ms:
        payload["endTime"] = end_time_ms

    try:
        data = _make_hl_request(payload, timeout=8.0)
        if isinstance(data, list):
            return data
    except Exception as e:
        logger.error("Error fetching Hyperliquid fundingHistory for %s (%s): %s", coin, target_coin, e)
    return []
