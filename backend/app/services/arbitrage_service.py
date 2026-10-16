import logging
import time
from datetime import datetime, timezone
from typing import Any

import requests
from curl_cffi import requests as cffi_requests

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db.connection import engine
from app.schemas.arbitrage import ArbitrageItem, ArbitrageResponse
from app.services.arbitrage_catalog import load_catalog
from app.services.dividends.quantfury import QUANTFURY_BASE_URL, QUANTFURY_HEADERS
from app.transformations.bingx.bingx_instruments_transformer import to_canonical_bingx_symbol

logger = logging.getLogger(__name__)


def get_us_stock_market_status() -> tuple[bool, str]:
    """
    Checks if US regular equity market (NYSE/Nasdaq) is currently open.
    Regular trading session: Mon-Fri 09:30 - 16:00 US Eastern Time (EDT/EST).
    """
    now_utc = datetime.now(timezone.utc)
    # EDT is UTC-4 in October
    ny_hour = (now_utc.hour - 4) % 24
    ny_minute = now_utc.minute
    weekday = now_utc.weekday()  # 0: Mon, 4: Fri, 5: Sat, 6: Sun

    if weekday >= 5:
        return False, "Cerrado (Fin de semana - Abre Lunes 09:30 EST)"

    ny_time_minutes = ny_hour * 60 + ny_minute
    open_minutes = 9 * 60 + 30  # 09:30 AM
    close_minutes = 16 * 60     # 16:00 PM

    if open_minutes <= ny_time_minutes < close_minutes:
        return True, "Mercado Abierto (Sesión Regular NYSE/Nasdaq)"
    elif ny_time_minutes < open_minutes:
        diff_mins = open_minutes - ny_time_minutes
        h = diff_mins // 60
        m = diff_mins % 60
        return False, f"Cerrado (Abre en {h}h {m}m - 09:30 EST)"
    else:
        return False, "Cerrado (Post-Market finalizado - Abre mañana 09:30 EST)"


def _format_countdown(next_time_ms: int | None) -> str:
    if not next_time_ms:
        return "--:--:--"
    now_ms = int(time.time() * 1000)
    diff_sec = max(0, int((next_time_ms - now_ms) / 1000))
    hours = diff_sec // 3600
    minutes = (diff_sec % 3600) // 60
    seconds = diff_sec % 60
    return f"{hours:02d}:{minutes:02d}:{seconds:02d}"


_QF_CACHE: dict[str, dict[str, float]] = {}
_QF_CACHE_TIMESTAMP: float = 0.0
_QF_LAST_SOURCE: str = "Feed Directo QF"


def fetch_crypto_underlying_spot(symbols: list[str]) -> dict[str, dict[str, float]]:
    """
    Quantfury executes crypto orders directly against Binance Spot book with zero fees.
    This provides an instant, zero-downtime feed of the exact bid/ask book mirrored by QF.
    """
    quotes: dict[str, dict[str, float]] = {}
    for sym in symbols:
        clean = sym.replace("/", "")
        try:
            r = requests.get(f"https://api.binance.com/api/v3/ticker/bookTicker?symbol={clean}", timeout=4)
            if r.status_code == 200:
                data = r.json()
                bid = float(data.get("bidPrice") or 0.0)
                ask = float(data.get("askPrice") or 0.0)
                if bid > 0 and ask > 0:
                    quotes[sym] = {"bid": round(bid, 4), "ask": round(ask, 4), "last": round(bid, 4)}
        except Exception as err:
            logger.warning("Error fetching underlying spot for %s: %s", clean, err)
    return quotes


def fetch_quantfury_trades_batch(short_names: list[str]) -> tuple[dict[str, dict[str, float]], str]:
    """
    Fetch real-time Bid, Ask, and Last prices directly from Quantfury's native /price endpoint.
    This is the exact endpoint used by trading.quantfury.com to render the Order Book,
    'Vender' (Bid) and 'Comprar' (Ask) buttons in real-time.
    Uses short 3-second cache to allow real-time price movement on refresh while preventing spam.
    Falls back gracefully to Binance Spot bookTicker if Quantfury encounters any connectivity issue.
    """
    global _QF_CACHE, _QF_CACHE_TIMESTAMP, _QF_LAST_SOURCE
    now = time.time()
    
    # 1. Return fresh cache if within short TTL (3 seconds)
    if _QF_CACHE and (now - _QF_CACHE_TIMESTAMP) < 3.0:
        return _QF_CACHE, _QF_LAST_SOURCE

    url = f"{QUANTFURY_BASE_URL}/price"
    parsed: dict[str, dict[str, float]] = {}
    chunk_size = 60
    chunks = [short_names[i:i + chunk_size] for i in range(0, len(short_names), chunk_size)] if short_names else []

    try:
        for chunk in chunks:
            resp = cffi_requests.post(
                url,
                headers=QUANTFURY_HEADERS,
                json={"shortNames": chunk},
                impersonate="chrome120",
                timeout=8,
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
                logger.warning("Quantfury /price rate limit (429) hit.")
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

    
    # 2. Fallback to cache if available
    if _QF_CACHE and (now - _QF_CACHE_TIMESTAMP) < 300.0:
        return _QF_CACHE, "Feed Directo QF (Caché)"

    # 3. Fallback to underlying exchange order book (Binance Spot for crypto)
    spot_fallback = fetch_crypto_underlying_spot(short_names)
    if spot_fallback:
        _QF_CACHE = spot_fallback
        _QF_CACHE_TIMESTAMP = now
        _QF_LAST_SOURCE = "Feed Spot QF (Binance)"
        return spot_fallback, _QF_LAST_SOURCE

    return _QF_CACHE or {}, _QF_LAST_SOURCE


def fetch_bingx_tickers_and_funding() -> tuple[dict[str, dict[str, float]], dict[str, dict[str, Any]]]:
    """
    Fetch BingX 24h tickers and funding rates in 2 bulk requests.
    """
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
    """
    Fetch Bybit linear tickers (bid, ask, funding, next funding time) in 1 bulk request.
    """
    tickers_map: dict[str, dict[str, Any]] = {}
    try:
        resp = requests.get(
            "https://api.bybit.com/v5/market/tickers?category=linear",
            timeout=8,
        )
        if resp.status_code == 200:
            for it in resp.json().get("result", {}).get("list", []):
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


def fetch_funding_metrics_map() -> dict[tuple[str, str], dict[str, Any]]:
    """
    Fetch median_7d_pct, decay_ratio_24h_7d, pos_ratio_pct for quick lookup.
    Key: (exchange.lower(), canonical_symbol.upper())
    """
    mapping = {}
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


def calculate_arbitrage_item(
    symbol: str,
    asset_name: str,
    exchange: str,
    perp_symbol: str,
    qf_symbol: str,
    perp_bid: float,
    perp_ask: float,
    perp_last: float,
    qf_bid: float,
    qf_ask: float,
    qf_last: float,
    funding_rate_raw: float,
    next_funding_time_ms: int | None,
    funding_interval_hours: int,
    base_taker_fee: float,
    referral_discount_pct: float,
    capital_usd: float,
    category: str = "crypto",
    median_7d_pct: float | None = None,
    decay_ratio: float | None = None,
    pos_ratio_pct: float | None = None,
) -> ArbitrageItem:
    """
    Perform the exact arbitrage calculations per unit and scaled by capital.
    """
    funding_rate_pct = funding_rate_raw * 100.0
    countdown = _format_countdown(next_funding_time_ms)
    
    # Determine Strategy Direction based on funding rate sign:
    # If funding >= 0: Longs pay Shorts -> We go SHORT on Perp (collect funding) and LONG on QF.
    # If funding < 0:  Shorts pay Longs -> We go LONG on Perp (collect funding) and SHORT on QF.
    if funding_rate_raw >= 0:
        strategy_direction = "SHORT_PERP_LONG_QF"
        direction_label = "Short Perp / Long QF"
        ref_price = perp_bid
        # Entry: Sell Perp at Bid, Buy QF at Ask
        spread_in_usd = perp_bid - qf_ask
        # Exit: Buy Perp at Ask, Sell QF at Bid
        spread_out_usd = qf_bid - perp_ask
    else:
        strategy_direction = "LONG_PERP_SHORT_QF"
        direction_label = "Long Perp / Short QF"
        ref_price = perp_ask
        # Entry: Buy Perp at Ask, Sell (Short) QF at Bid
        spread_in_usd = qf_bid - perp_ask
        # Exit: Sell Perp at Bid, Buy (Cover) QF at Ask
        spread_out_usd = perp_bid - qf_ask
    
    spread_total_usd = spread_in_usd + spread_out_usd
    spread_total_pct = (spread_total_usd / ref_price * 100.0) if ref_price > 0 else 0.0
    
    # 2. Commissions
    # Effective fee per side after referral discount
    effective_fee_per_side = base_taker_fee * (1.0 - (referral_discount_pct / 100.0))
    round_trip_fee_pct = 2.0 * effective_fee_per_side * 100.0
    fee_total_usd = -2.0 * effective_fee_per_side * ref_price
    
    # 3. Funding Income (Always positive income because we positioned in the earning direction)
    funding_1c_usd = ref_price * abs(funding_rate_raw)
    funding_3c_usd = 3.0 * funding_1c_usd
    
    # 4. Net Returns per Unit
    # 1 Cycle (Sniping 8h)
    net_1c_usd = funding_1c_usd + spread_total_usd + fee_total_usd
    net_1c_pct = (net_1c_usd / ref_price * 100.0) if ref_price > 0 else 0.0
    
    # 3 Cycles (Carry 24h)
    net_3c_usd = funding_3c_usd + spread_total_usd + fee_total_usd
    net_3c_pct = (net_3c_usd / ref_price * 100.0) if ref_price > 0 else 0.0
    
    # 5. Breakeven cycles
    if funding_1c_usd > 0:
        cost_to_cover = -(spread_total_usd + fee_total_usd)
        if cost_to_cover > 0:
            breakeven_cycles = round(cost_to_cover / funding_1c_usd, 1)
        else:
            breakeven_cycles = 1.0  # Already in profit even without funding
    else:
        breakeven_cycles = 999.0
    
    # 6. Capital Scaling
    units = (capital_usd / ref_price) if ref_price > 0 else 0.0
    total_funding_1c_usd = units * funding_1c_usd
    total_net_1c_usd = units * net_1c_usd
    total_net_3c_usd = units * net_3c_usd

    # 7. Predictive & Carry Health Classification
    funding_trend = None
    trend_label = None
    projected_net_3c_usd = None

    if median_7d_pct is not None or decay_ratio is not None or pos_ratio_pct is not None:
        p_ratio = pos_ratio_pct if pos_ratio_pct is not None else 100.0
        m_7d = median_7d_pct if median_7d_pct is not None else funding_rate_pct
        d_ratio = decay_ratio if decay_ratio is not None else 1.0

        if p_ratio < 75.0 or (funding_rate_pct > 0 and m_7d < 0) or (funding_rate_pct < 0 and m_7d > 0):
            funding_trend = "REVERSAL_RISK"
            trend_label = "🔴 Riesgo Reversión"
        elif d_ratio < 0.65:
            funding_trend = "DECAYING"
            trend_label = "🟠 Desinflándose"
        elif d_ratio > 1.30:
            funding_trend = "ACCELERATING"
            trend_label = "🟢 Acelerando"
        else:
            funding_trend = "STEADY"
            trend_label = "🔵 Estable"

        # Projected 24h Net Gain (3 Cycles) accounting for mean-reversion
        if funding_trend == "REVERSAL_RISK":
            projected_net_3c_usd = round(total_net_1c_usd, 2)
        elif median_7d_pct is not None and abs(median_7d_pct) > 0:
            proj_rate_3c = abs(funding_rate_raw) + 2.0 * abs(median_7d_pct / 100.0)
            proj_funding_3c_usd = ref_price * proj_rate_3c
            proj_net_per_unit = proj_funding_3c_usd + spread_total_usd + fee_total_usd
            projected_net_3c_usd = round(units * proj_net_per_unit, 2)
        else:
            projected_net_3c_usd = round(total_net_3c_usd, 2)
    else:
        projected_net_3c_usd = round(total_net_3c_usd, 2)
    
    return ArbitrageItem(
        symbol=symbol,
        asset_name=asset_name,
        exchange=exchange,
        perp_symbol=perp_symbol,
        qf_symbol=qf_symbol,
        perp_bid=round(perp_bid, 4),
        perp_ask=round(perp_ask, 4),
        perp_last=round(perp_last, 4),
        qf_bid=round(qf_bid, 4),
        qf_ask=round(qf_ask, 4),
        qf_last=round(qf_last, 4),
        funding_rate_pct=round(funding_rate_pct, 4),
        next_funding_time_ms=next_funding_time_ms,
        funding_countdown=countdown,
        funding_interval_hours=funding_interval_hours,
        spread_in_usd=round(spread_in_usd, 4),
        spread_out_usd=round(spread_out_usd, 4),
        spread_total_usd=round(spread_total_usd, 4),
        spread_total_pct=round(spread_total_pct, 4),
        fee_exchange_pct=round(round_trip_fee_pct, 4),
        fee_total_usd=round(fee_total_usd, 4),
        funding_1c_usd=round(funding_1c_usd, 4),
        net_1c_usd=round(net_1c_usd, 4),
        net_1c_pct=round(net_1c_pct, 4),
        funding_3c_usd=round(funding_3c_usd, 4),
        net_3c_usd=round(net_3c_usd, 4),
        net_3c_pct=round(net_3c_pct, 4),
        breakeven_cycles=breakeven_cycles,
        is_profitable_1c=(net_1c_usd > 0),
        is_profitable_3c=(net_3c_usd > 0),
        category=category,
        strategy_direction=strategy_direction,
        direction_label=direction_label,
        capital_usd=round(capital_usd, 2),
        units=round(units, 4),
        total_funding_1c_usd=round(total_funding_1c_usd, 2),
        total_net_1c_usd=round(total_net_1c_usd, 2),
        total_net_3c_usd=round(total_net_3c_usd, 2),
        median_7d_pct=round(median_7d_pct, 4) if median_7d_pct is not None else None,
        funding_trend=funding_trend,
        trend_label=trend_label,
        projected_net_3c_usd=projected_net_3c_usd,
    )



def get_poc_arbitrage_data(
    capital_usd: float = 10000.0,
    referral_discount_pct: float = 45.0,
    category: str = "all",
) -> ArbitrageResponse:
    """
    Fetch and compute live delta-neutral arbitrage opportunity metrics across catalog.
    Supports filtering by category: 'all' | 'crypto' | 'stocks' | 'etfs'.
    """
    catalog = load_catalog()
    
    if category in ("crypto", "cripto"):
        targets = catalog.get("crypto", [])
    elif category in ("stocks", "stock", "acciones"):
        targets = catalog.get("stocks", [])
    elif category in ("etfs", "etf"):
        targets = catalog.get("etfs", [])
    else:
        # Default 'all': curated liquid selection
        targets = (
            catalog.get("crypto", [])[:10]
            + catalog.get("stocks", [])[:20]
            + catalog.get("etfs", [])[:6]
        )

    # 1. Fetch live Quantfury trades in batch
    qf_symbols = list({t["qf_symbol"] for t in targets if t.get("qf_symbol")})
    qf_quotes, qf_source = fetch_quantfury_trades_batch(qf_symbols)
    
    # 2. Fetch BingX data
    bingx_tickers, bingx_fundings = fetch_bingx_tickers_and_funding()
    
    # 3. Fetch Bybit data
    bybit_tickers = fetch_bybit_linear_tickers()
    
    # 4. Fetch persistent funding metrics (7d median, decay, pos_ratio)
    metrics_map = fetch_funding_metrics_map()
    
    items: list[ArbitrageItem] = []
    
    for t in targets:
        sym = t["symbol"]
        name = t["asset_name"]
        cat = t.get("category", "crypto")
        qf_sym = t["qf_symbol"]
        qf_data = qf_quotes.get(qf_sym, {"bid": 0.0, "ask": 0.0, "last": 0.0})
        
        # A. BingX Row
        bng_sym = t.get("bingx_symbol")
        if bng_sym:
            bng_tick = bingx_tickers.get(bng_sym, {})
            bng_fund = bingx_fundings.get(bng_sym, {})
            if bng_tick.get("bid") and qf_data.get("ask"):
                bng_clean = bng_sym.upper().replace("-", "")
                m_bng = metrics_map.get(("bingx", bng_clean), {})
                item_bng = calculate_arbitrage_item(
                    symbol=sym,
                    asset_name=name,
                    category=cat,
                    exchange="bingx",
                    perp_symbol=bng_sym,
                    qf_symbol=qf_sym,
                    perp_bid=bng_tick.get("bid", 0.0),
                    perp_ask=bng_tick.get("ask", 0.0),
                    perp_last=bng_tick.get("last", 0.0),
                    qf_bid=qf_data["bid"],
                    qf_ask=qf_data["ask"],
                    qf_last=qf_data["last"],
                    funding_rate_raw=bng_fund.get("rate", 0.0001),
                    next_funding_time_ms=bng_fund.get("next_time_ms"),
                    funding_interval_hours=bng_fund.get("interval_hours", 8),
                    base_taker_fee=0.0005,  # 0.05% taker BingX
                    referral_discount_pct=referral_discount_pct,
                    capital_usd=capital_usd,
                    median_7d_pct=m_bng.get("median_7d_pct"),
                    decay_ratio=m_bng.get("decay_ratio_24h_7d"),
                    pos_ratio_pct=m_bng.get("pos_ratio_pct"),
                )
                items.append(item_bng)
            
        # B. Bybit Row (if listed)
        byb_sym = t.get("bybit_symbol")
        if byb_sym:
            byb_tick = bybit_tickers.get(byb_sym, {})
            if byb_tick.get("bid") and qf_data.get("ask"):
                byb_clean = byb_sym.upper().replace("-", "")
                m_byb = metrics_map.get(("bybit", byb_clean), {})
                item_byb = calculate_arbitrage_item(
                    symbol=sym,
                    asset_name=name,
                    category=cat,
                    exchange="bybit",
                    perp_symbol=byb_sym,
                    qf_symbol=qf_sym,
                    perp_bid=byb_tick.get("bid", 0.0),
                    perp_ask=byb_tick.get("ask", 0.0),
                    perp_last=byb_tick.get("last", 0.0),
                    qf_bid=qf_data["bid"],
                    qf_ask=qf_data["ask"],
                    qf_last=qf_data["last"],
                    funding_rate_raw=byb_tick.get("rate", 0.0001),
                    next_funding_time_ms=byb_tick.get("next_time_ms"),
                    funding_interval_hours=byb_tick.get("interval_hours", 8),
                    base_taker_fee=0.00055,  # 0.055% taker Bybit
                    referral_discount_pct=referral_discount_pct,
                    capital_usd=capital_usd,
                    median_7d_pct=m_byb.get("median_7d_pct"),
                    decay_ratio=m_byb.get("decay_ratio_24h_7d"),
                    pos_ratio_pct=m_byb.get("pos_ratio_pct"),
                )
                items.append(item_byb)

    is_open, market_status_text = get_us_stock_market_status()

    return ArbitrageResponse(
        items=items,
        capital_usd=capital_usd,
        referral_discount_pct=referral_discount_pct,
        category=category,
        stock_market_status=market_status_text,
        is_stock_market_open=is_open,
        total_catalog_pairs=len(catalog.get("all", [])),
        qf_source=qf_source,
        updated_at=datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC"),
    )
