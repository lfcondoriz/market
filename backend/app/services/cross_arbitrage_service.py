"""
cross_arbitrage_service.py - Multi-Exchange Delta-Neutral Arbitrage Orchestrator.
Fetches real-time order books, ticker prices, and funding rates across:
- Bybit (Linear Perpetuals)
- BingX (Standard & Swap Perpetuals)
- Hyperliquid (Native DEX & HIP-3 Trade[XYZ] Equities/ETFs)
- Binance (USDⓈ-M Futures)
- Quantfury (Live Spot / Direct Quotes)

Evaluates cross-exchange carry opportunities under Market (Taker) vs Limit (Maker) modes.
Supports exchange exclusions, leverage scaling, and automated best-combination selection.
"""

import json
import logging
import threading
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Any, Literal

import requests
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db.connection import engine
from app.quant.carry_metrics import detect_funding_trend
from app.quant.cross_arbitrage_calc import calculate_cross_arbitrage
from app.schemas.cross_arbitrage import (
    ArbitrageLeg,
    CrossArbitrageItem,
    CrossArbitrageResponse,
    ExecutionMode,
)
from app.services.arbitrage_catalog import load_catalog
from app.services.arbitrage_service import (
    fetch_bingx_tickers_and_funding,
    fetch_bybit_linear_tickers,
    fetch_funding_metrics_map,
    fetch_quantfury_trades_batch,
    get_us_stock_market_status,
)
from app.services.live_tickers import get_hyperliquid_live_tickers

logger = logging.getLogger(__name__)

# In-memory caches for Binance tickers
_BINANCE_CACHE: dict[str, Any] = {"timestamp": 0.0, "data": {}}

# Global unified market snapshot (Concurrent cache for Bybit, BingX, Hyperliquid, Binance, Quantfury)
_SNAPSHOT_DATA: dict[str, Any] = {
    "timestamp": 0.0,
    "bybit": {},
    "bingx_tickers": {},
    "bingx_fundings": {},
    "hl": {},
    "binance": {},
    "qf": {},
    "qf_source": "Feed Directo QF",
    "metrics_map": {},
    "div_map": {},
}

# Background warmer thread controls
_WARMER_THREAD: threading.Thread | None = None
_STOP_WARMER: threading.Event = threading.Event()


def _format_countdown(next_time_ms: int | None) -> str:
    if not next_time_ms:
        return "--:--:--"
    now_ms = int(time.time() * 1000)
    diff_sec = max(0, int((next_time_ms - now_ms) / 1000))
    hours = diff_sec // 3600
    minutes = (diff_sec % 3600) // 60
    seconds = diff_sec % 60
    return f"{hours:02d}:{minutes:02d}:{seconds:02d}"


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


def fetch_upcoming_dividends_map() -> dict[str, dict[str, Any]]:
    """
    Fetch stocks with upcoming ex-dividend dates in the next 14 days.
    Key: symbol (e.g. 'PFE', 'IBM', 'AAPL')
    """
    div_map = {}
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


def get_unified_market_snapshot(force_refresh: bool = False) -> dict[str, Any]:
    """
    Fetches market order books and funding rates across all 5 exchanges in parallel.
    Uses in-memory cache to guarantee < 30ms response times for frontend requests.
    """
    global _SNAPSHOT_DATA
    now = time.time()
    if not force_refresh and (now - _SNAPSHOT_DATA["timestamp"] < 25.0) and _SNAPSHOT_DATA["bybit"]:
        return _SNAPSHOT_DATA

    catalog = load_catalog()
    all_targets = catalog.get("crypto", []) + catalog.get("stocks", []) + catalog.get("etfs", [])
    qf_symbols = list({t["qf_symbol"] for t in all_targets if t.get("qf_symbol")})

    with ThreadPoolExecutor(max_workers=7) as executor:
        f_byb = executor.submit(fetch_bybit_linear_tickers)
        f_bng = executor.submit(fetch_bingx_tickers_and_funding)
        f_hl = executor.submit(get_hyperliquid_live_tickers)
        f_bnf = executor.submit(fetch_binance_tickers_and_funding)
        f_qf = executor.submit(fetch_quantfury_trades_batch, qf_symbols)
        f_mm = executor.submit(fetch_funding_metrics_map)
        f_div = executor.submit(fetch_upcoming_dividends_map)

        try:
            byb = f_byb.result(timeout=7.0)
        except Exception as e:
            logger.warning("Bybit parallel fetch timeout/err: %s", e)
            byb = _SNAPSHOT_DATA.get("bybit", {})

        try:
            bng_t, bng_f = f_bng.result(timeout=7.0)
        except Exception as e:
            logger.warning("BingX parallel fetch timeout/err: %s", e)
            bng_t, bng_f = _SNAPSHOT_DATA.get("bingx_tickers", {}), _SNAPSHOT_DATA.get("bingx_fundings", {})

        try:
            hl = f_hl.result(timeout=7.0)
        except Exception as e:
            logger.warning("Hyperliquid parallel fetch timeout/err: %s", e)
            hl = _SNAPSHOT_DATA.get("hl", {})

        try:
            bnf = f_bnf.result(timeout=7.0)
        except Exception as e:
            logger.warning("Binance parallel fetch timeout/err: %s", e)
            bnf = _SNAPSHOT_DATA.get("binance", {})

        try:
            qf_data, qf_source = f_qf.result(timeout=8.0)
        except Exception as e:
            logger.warning("Quantfury parallel fetch timeout/err: %s", e)
            qf_data, qf_source = _SNAPSHOT_DATA.get("qf", {}), _SNAPSHOT_DATA.get("qf_source", "Feed Directo QF")

        try:
            mm = f_mm.result(timeout=7.0)
        except Exception as e:
            mm = _SNAPSHOT_DATA.get("metrics_map", {})

        try:
            div = f_div.result(timeout=7.0)
        except Exception as e:
            div = _SNAPSHOT_DATA.get("div_map", {})

    # Preserve previous values if any fetch returned empty or errored
    _SNAPSHOT_DATA = {
        "timestamp": now,
        "bybit": byb or _SNAPSHOT_DATA.get("bybit", {}),
        "bingx_tickers": bng_t or _SNAPSHOT_DATA.get("bingx_tickers", {}),
        "bingx_fundings": bng_f or _SNAPSHOT_DATA.get("bingx_fundings", {}),
        "hl": hl or _SNAPSHOT_DATA.get("hl", {}),
        "binance": bnf or _SNAPSHOT_DATA.get("binance", {}),
        "qf": qf_data or _SNAPSHOT_DATA.get("qf", {}),
        "qf_source": qf_source or _SNAPSHOT_DATA.get("qf_source", "Feed Directo QF"),
        "metrics_map": mm or _SNAPSHOT_DATA.get("metrics_map", {}),
        "div_map": div or _SNAPSHOT_DATA.get("div_map", {}),
    }
    return _SNAPSHOT_DATA


def _snapshot_warmer_loop():
    """Background daemon worker: keeps _SNAPSHOT_DATA hot in RAM every 15s."""
    logger.info("Market Snapshot Warmer thread started.")
    # Immediate initial fetch on startup
    try:
        get_unified_market_snapshot(force_refresh=True)
        logger.info("Market Snapshot initial prewarm complete.")
    except Exception as exc:
        logger.warning("Error during initial snapshot prewarm: %s", exc)

    while not _STOP_WARMER.is_set():
        # Sleep for 15s in 1s slices to handle quick shutdown
        for _ in range(15):
            if _STOP_WARMER.is_set():
                break
            time.sleep(1.0)
        if _STOP_WARMER.is_set():
            break

        try:
            get_unified_market_snapshot(force_refresh=True)
        except Exception as exc:
            logger.warning("Error during background snapshot refresh: %s", exc)
    logger.info("Market Snapshot Warmer thread stopped.")


def start_background_snapshot_warmer():
    """Starts the background thread to keep market order books hot in RAM."""
    global _WARMER_THREAD, _STOP_WARMER
    if _WARMER_THREAD is not None and _WARMER_THREAD.is_alive():
        return
    _STOP_WARMER.clear()
    _WARMER_THREAD = threading.Thread(target=_snapshot_warmer_loop, name="SnapshotWarmer", daemon=True)
    _WARMER_THREAD.start()


def stop_background_snapshot_warmer():
    """Stops the background snapshot warmer thread gracefully."""
    global _STOP_WARMER, _WARMER_THREAD
    _STOP_WARMER.set()
    if _WARMER_THREAD is not None:
        _WARMER_THREAD.join(timeout=3.0)
        _WARMER_THREAD = None


def get_cross_exchange_arbitrage_data(
    capital_usd: float = 10000.0,
    leverage: int = 1,
    execution_mode: ExecutionMode = "market",
    exchange_pair: str = "best_global",
    excluded_exchanges_str: str = "",
    category: str = "all",
    referral_discount_pct: float = 45.0,
    min_apr: float = 0.0,
    force_refresh: bool = False,
) -> CrossArbitrageResponse:
    """
    Computes all live cross-exchange arbitrage opportunities.
    Uses unified concurrent snapshot cache to respond in < 10ms on cached hits,
    or ~2-3s on parallel refresh.
    """
    # 1. Parse excluded exchanges
    excluded_set = {
        ex.strip().lower()
        for ex in excluded_exchanges_str.split(",")
        if ex.strip()
    }

    all_exchanges = {"bybit", "bingx", "hyperliquid", "binance", "quantfury"}
    active_exchanges = all_exchanges - excluded_set

    # 2. Fetch live data feeds via unified parallel snapshot
    snapshot = get_unified_market_snapshot(force_refresh=force_refresh)
    bybit_tickers = snapshot["bybit"] if "bybit" in active_exchanges else {}
    bingx_tickers = snapshot["bingx_tickers"] if "bingx" in active_exchanges else {}
    bingx_fundings = snapshot["bingx_fundings"] if "bingx" in active_exchanges else {}
    hl_tickers = snapshot["hl"] if "hyperliquid" in active_exchanges else {}
    binance_tickers = snapshot["binance"] if "binance" in active_exchanges else {}
    qf_quotes = snapshot["qf"] if "quantfury" in active_exchanges else {}
    qf_source = snapshot["qf_source"]
    metrics_map = snapshot["metrics_map"]
    div_map = snapshot["div_map"]

    # 3. Load catalog
    catalog = load_catalog()
    if category in ("crypto", "cripto"):
        targets = catalog.get("crypto", [])
    elif category in ("stocks", "stock", "acciones"):
        targets = catalog.get("stocks", [])
    elif category in ("etfs", "etf"):
        targets = catalog.get("etfs", [])
    else:
        # All: top curated crypto + all active stocks & ETFs
        targets = (
            catalog.get("crypto", [])
            + catalog.get("stocks", [])
            + catalog.get("etfs", [])
        )

    items: list[CrossArbitrageItem] = []

    for t in targets:
        sym = t["symbol"]
        name = t["asset_name"]
        cat = t.get("category", "crypto")

        # Collect available quotes for this asset across active exchanges
        quotes: dict[str, dict[str, Any]] = {}

        # A. Bybit quote
        if "bybit" in active_exchanges:
            if cat in ("stocks", "stock", "etfs", "etf"):
                byb_sym = t.get("bybit_symbol")
            else:
                byb_sym = t.get("bybit_symbol") or f"{sym}USDT"

            if byb_sym:
                tick = bybit_tickers.get(byb_sym)
                if tick and tick.get("bid", 0.0) > 0 and tick.get("ask", 0.0) > 0:
                    quotes["bybit"] = {
                        "symbol": byb_sym,
                        "bid": tick["bid"],
                        "ask": tick["ask"],
                        "last": tick.get("last", tick["bid"]),
                        "rate": tick.get("rate", 0.0),
                        "interval_hours": tick.get("interval_hours", 8),
                        "next_time_ms": tick.get("next_time_ms"),
                    }

        # B. BingX quote
        if "bingx" in active_exchanges:
            if cat in ("stocks", "stock", "etfs", "etf"):
                bng_sym = t.get("bingx_symbol")
            else:
                bng_sym = t.get("bingx_symbol") or f"{sym}-USDT"

            if bng_sym:
                tick = bingx_tickers.get(bng_sym)
                fund = bingx_fundings.get(bng_sym, {})
                if tick and tick.get("bid", 0.0) > 0 and tick.get("ask", 0.0) > 0:
                    quotes["bingx"] = {
                        "symbol": bng_sym,
                        "bid": tick["bid"],
                        "ask": tick["ask"],
                        "last": tick.get("last", tick["bid"]),
                        "rate": fund.get("rate", 0.0001),
                        "interval_hours": fund.get("interval_hours", 8),
                        "next_time_ms": fund.get("next_time_ms"),
                    }

        # C. Hyperliquid quote
        if "hyperliquid" in active_exchanges:
            if cat in ("stocks", "stock", "etfs", "etf"):
                tick = (
                    hl_tickers.get(f"xyz:{sym}")
                    or hl_tickers.get(f"{sym}-USDC")
                )
                hl_sym = tick.get("symbol", f"{sym}-USDC") if tick else f"{sym}-USDC"
            else:
                hl_sym = f"{sym}-PERP"
                tick = hl_tickers.get(hl_sym)

            if tick and float(tick.get("bid", 0.0)) > 0 and float(tick.get("ask", 0.0)) > 0:
                quotes["hyperliquid"] = {
                    "symbol": hl_sym,
                    "bid": float(tick["bid"]),
                    "ask": float(tick["ask"]),
                    "last": float(tick.get("last_price", tick["bid"])),
                    "rate": float(tick.get("funding_rate", 0.0)),
                    "interval_hours": 1,
                    "next_time_ms": tick.get("next_funding_time_ms"),
                }

        # D. Binance quote
        if "binance" in active_exchanges and cat == "crypto":
            bnf_sym = f"{sym}USDT"
            tick = binance_tickers.get(bnf_sym)
            if tick and tick.get("bid", 0.0) > 0 and tick.get("ask", 0.0) > 0:
                quotes["binance"] = {
                    "symbol": bnf_sym,
                    "bid": tick["bid"],
                    "ask": tick["ask"],
                    "last": tick.get("last", tick["bid"]),
                    "rate": tick.get("rate", 0.0),
                    "interval_hours": tick.get("interval_hours", 8),
                    "next_time_ms": tick.get("next_time_ms"),
                }

        # E. Quantfury quote
        if "quantfury" in active_exchanges:
            qf_sym = t.get("qf_symbol")
            if qf_sym and qf_sym in qf_quotes:
                tick = qf_quotes[qf_sym]
                if tick.get("bid", 0.0) > 0 and tick.get("ask", 0.0) > 0:
                    quotes["quantfury"] = {
                        "symbol": qf_sym,
                        "bid": tick["bid"],
                        "ask": tick["ask"],
                        "last": tick.get("last", tick["bid"]),
                        "rate": 0.0,  # Spot has zero funding
                        "interval_hours": 8,
                        "next_time_ms": None,
                    }

        # Need at least 2 active quotes to arbitrate
        available_exs = list(quotes.keys())
        if len(available_exs) < 2:
            continue

        # Evaluate pairs according to filter
        best_candidate: CrossArbitrageItem | None = None
        best_apr_for_asset = -9999.0

        for i in range(len(available_exs)):
            for j in range(i + 1, len(available_exs)):
                ex_a = available_exs[i]
                ex_b = available_exs[j]

                # If specific pair requested (e.g. 'bybit_bingx' or 'bingx_bybit')
                if exchange_pair != "best_global":
                    pair_slug1 = f"{ex_a}_{ex_b}"
                    pair_slug2 = f"{ex_b}_{ex_a}"
                    if exchange_pair not in (pair_slug1, pair_slug2):
                        continue

                q_a = quotes[ex_a]
                q_b = quotes[ex_b]

                # Determine direction: lower funding rate -> Long; higher funding rate -> Short
                # Normalized 8h rate comparison
                norm_rate_a = q_a["rate"] * (8.0 / max(1, q_a["interval_hours"]))
                norm_rate_b = q_b["rate"] * (8.0 / max(1, q_b["interval_hours"]))

                if norm_rate_a <= norm_rate_b:
                    long_ex, short_ex = ex_a, ex_b
                    q_long, q_short = q_a, q_b
                else:
                    long_ex, short_ex = ex_b, ex_a
                    q_long, q_short = q_b, q_a

                # Compute quantitative metrics
                calc = calculate_cross_arbitrage(
                    long_exchange=long_ex,
                    short_exchange=short_ex,
                    long_bid=q_long["bid"],
                    long_ask=q_long["ask"],
                    short_bid=q_short["bid"],
                    short_ask=q_short["ask"],
                    funding_rate_long_raw=q_long["rate"],
                    funding_rate_short_raw=q_short["rate"],
                    interval_long_hours=q_long["interval_hours"],
                    interval_short_hours=q_short["interval_hours"],
                    execution_mode=execution_mode,
                    capital_usd=capital_usd,
                    leverage=leverage,
                    referral_discount_pct=referral_discount_pct,
                )

                # Sanity guard: Leg prices MUST be within 15% of each other.
                # Discards ticker collisions across mismatched assets (e.g. $44 stock vs $0.94 crypto token).
                min_price = min(calc.price_long_in, calc.price_short_in)
                max_price = max(calc.price_long_in, calc.price_short_in)
                if min_price > 0 and ((max_price - min_price) / min_price) > 0.15:
                    continue

                if calc.funding_spread_apr_pct < min_apr:
                    continue

                # Historical metrics for the primary earning leg (short)
                m_short = metrics_map.get((short_ex, sym.upper()), {})
                med_7d = m_short.get("median_7d_pct")
                d_ratio = m_short.get("decay_ratio_24h_7d")
                p_ratio = m_short.get("pos_ratio_pct")

                funding_trend = None
                trend_label = None
                if med_7d is not None or d_ratio is not None:
                    p_val = p_ratio if p_ratio is not None else 100.0
                    m_val = med_7d if med_7d is not None else (q_short["rate"] * 100.0)
                    d_val = d_ratio if d_ratio is not None else 1.0
                    funding_trend = detect_funding_trend(
                        live_rate_pct=q_short["rate"] * 100.0,
                        settled_rate_pct=q_short["rate"] * 100.0,
                        median_7d_pct=m_val,
                        pos_ratio_pct=p_val,
                        decay_ratio=d_val,
                    )
                    labels = {
                        "REVERSAL_RISK": "🔴 Riesgo Reversión",
                        "DECAYING": "🟠 Desinflándose",
                        "ACCELERATING": "🟢 Acelerando",
                        "STEADY": "🔵 Estable",
                    }
                    trend_label = labels.get(funding_trend, "🔵 Estable")

                # Dividend check
                div_info = div_map.get(sym.upper())
                has_div = div_info is not None
                div_amt = div_info["amount"] if has_div else None
                ex_date = div_info["ex_dividend_date"] if has_div else None

                item = CrossArbitrageItem(
                    id=f"{sym.lower()}_{long_ex}_{short_ex}_{execution_mode}",
                    canonical_symbol=sym,
                    asset_name=name,
                    category=cat,
                    execution_mode=execution_mode,
                    long_leg=ArbitrageLeg(
                        exchange=long_ex,
                        action="LONG",
                        symbol=q_long["symbol"],
                        price_in=calc.price_long_in,
                        price_out=calc.price_long_out,
                        bid=q_long["bid"],
                        ask=q_long["ask"],
                        last_price=q_long["last"],
                        funding_rate_pct=round(q_long["rate"] * 100.0, 4),
                        funding_interval_hours=q_long["interval_hours"],
                        next_funding_time_ms=q_long["next_time_ms"],
                        funding_countdown=_format_countdown(q_long["next_time_ms"]),
                        fee_rate_pct=round(calc.fee_rate_long * 100.0, 4),
                        margin_usd=calc.margin_long_usd,
                        notional_usd=calc.notional_per_leg_usd,
                        liq_price=calc.liq_price_long,
                    ),
                    short_leg=ArbitrageLeg(
                        exchange=short_ex,
                        action="SHORT",
                        symbol=q_short["symbol"],
                        price_in=calc.price_short_in,
                        price_out=calc.price_short_out,
                        bid=q_short["bid"],
                        ask=q_short["ask"],
                        last_price=q_short["last"],
                        funding_rate_pct=round(q_short["rate"] * 100.0, 4),
                        funding_interval_hours=q_short["interval_hours"],
                        next_funding_time_ms=q_short["next_time_ms"],
                        funding_countdown=_format_countdown(q_short["next_time_ms"]),
                        fee_rate_pct=round(calc.fee_rate_short * 100.0, 4),
                        margin_usd=calc.margin_short_usd,
                        notional_usd=calc.notional_per_leg_usd,
                        liq_price=calc.liq_price_short,
                    ),
                    direction_label=calc.direction_label,
                    ref_price=calc.ref_price,
                    basis_in_pct=calc.basis_in_pct,
                    spread_total_pct=calc.spread_total_pct,
                    spread_total_usd=calc.spread_total_usd,
                    funding_spread_8h_pct=calc.funding_spread_8h_pct,
                    funding_spread_24h_pct=calc.funding_spread_24h_pct,
                    funding_spread_apr_pct=calc.funding_spread_apr_pct,
                    fee_total_usd=calc.fee_total_usd,
                    fee_total_pct=calc.fee_total_pct,
                    net_8h_usd=calc.net_8h_usd,
                    net_8h_pct=calc.net_8h_pct,
                    net_24h_usd=calc.net_24h_usd,
                    net_24h_pct=calc.net_24h_pct,
                    net_72h_usd=calc.net_72h_usd,
                    net_72h_pct=calc.net_72h_pct,
                    capital_usd=capital_usd,
                    leverage=leverage,
                    units=calc.units,
                    total_net_8h_usd=calc.total_net_8h_usd,
                    total_net_24h_usd=calc.total_net_24h_usd,
                    total_net_72h_usd=calc.total_net_72h_usd,
                    breakeven_hours=calc.breakeven_hours,
                    breakeven_cycles_8h=calc.breakeven_cycles_8h,
                    is_profitable_8h=calc.is_profitable_8h,
                    is_profitable_24h=calc.is_profitable_24h,
                    safety_buffer_pct=calc.safety_buffer_pct,
                    median_7d_pct=med_7d,
                    funding_trend=funding_trend,
                    trend_label=trend_label,
                    has_upcoming_dividend=has_div,
                    dividend_amount=div_amt,
                    ex_dividend_date=ex_date,
                )

                if exchange_pair == "best_global":
                    if calc.total_net_24h_usd > best_apr_for_asset:
                        best_apr_for_asset = calc.total_net_24h_usd
                        best_candidate = item
                else:
                    items.append(item)

        if exchange_pair == "best_global" and best_candidate:
            items.append(best_candidate)

    # Sort descending by 24h net return
    items.sort(key=lambda x: x.total_net_24h_usd, reverse=True)

    is_open, market_status_text = get_us_stock_market_status()
    best_apr = items[0].funding_spread_apr_pct if items else None
    best_net_24h = items[0].total_net_24h_usd if items else None

    return CrossArbitrageResponse(
        items=items,
        capital_usd=capital_usd,
        leverage=leverage,
        execution_mode=execution_mode,
        exchange_pair=exchange_pair,
        excluded_exchanges=list(excluded_set),
        category=category,
        referral_discount_pct=referral_discount_pct,
        total_opportunities=len(items),
        best_apr=best_apr,
        best_net_24h_usd=best_net_24h,
        stock_market_status=market_status_text,
        is_stock_market_open=is_open,
        updated_at=datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC"),
    )
