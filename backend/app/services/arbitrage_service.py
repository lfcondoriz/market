import logging
import time
from datetime import datetime, timezone
from typing import Any

import requests
from curl_cffi import requests as cffi_requests

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db.connection import engine
from app.quant.arbitrage_calc import calculate_delta_neutral_arbitrage
from app.quant.carry_metrics import detect_funding_trend
from app.schemas.arbitrage import ArbitrageItem, ArbitrageResponse
from app.services.arbitrage_catalog import load_catalog
from app.services.dividends.quantfury import QUANTFURY_BASE_URL, QUANTFURY_HEADERS
from app.transformations.bingx.bingx_instruments_transformer import to_canonical_bingx_symbol

logger = logging.getLogger(__name__)


from app.services.market_feed_service import (
    fetch_bingx_tickers_and_funding,
    fetch_bybit_linear_tickers,
    fetch_crypto_underlying_spot,
    fetch_funding_metrics_map,
    fetch_quantfury_trades_batch,
    format_countdown,
    get_us_stock_market_status,
)

_format_countdown = format_countdown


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
    
    # 1. Delta-Neutral Quantitative Calculation
    calc = calculate_delta_neutral_arbitrage(
        perp_bid=perp_bid,
        perp_ask=perp_ask,
        qf_bid=qf_bid,
        qf_ask=qf_ask,
        funding_rate_raw=funding_rate_raw,
        base_taker_fee=base_taker_fee,
        referral_discount_pct=referral_discount_pct,
        capital_usd=capital_usd,
        funding_interval_hours=funding_interval_hours,
    )

    # 2. Predictive & Carry Health Classification
    funding_trend = None
    trend_label = None
    projected_net_3c_usd = None

    if median_7d_pct is not None or decay_ratio is not None or pos_ratio_pct is not None:
        p_ratio = pos_ratio_pct if pos_ratio_pct is not None else 100.0
        m_7d = median_7d_pct if median_7d_pct is not None else funding_rate_pct
        d_ratio = decay_ratio if decay_ratio is not None else 1.0

        funding_trend = detect_funding_trend(
            live_rate_pct=funding_rate_pct,
            settled_rate_pct=funding_rate_pct,
            median_7d_pct=m_7d,
            pos_ratio_pct=p_ratio,
            decay_ratio=d_ratio,
        )
        labels = {
            "REVERSAL_RISK": "🔴 Riesgo Reversión",
            "DECAYING": "🟠 Desinflándose",
            "ACCELERATING": "🟢 Acelerando",
            "STEADY": "🔵 Estable",
        }
        trend_label = labels.get(funding_trend, "🔵 Estable")

        # Projected 24h Net Gain (3 Cycles) accounting for mean-reversion
        if funding_trend == "REVERSAL_RISK":
            projected_net_3c_usd = round(calc.total_net_1c_usd, 2)
        elif median_7d_pct is not None and abs(median_7d_pct) > 0:
            proj_rate_3c = abs(funding_rate_raw) + 2.0 * abs(median_7d_pct / 100.0)
            proj_funding_3c_usd = calc.ref_price * proj_rate_3c
            proj_net_per_unit = proj_funding_3c_usd + calc.spread_total_usd + calc.fee_total_usd
            projected_net_3c_usd = round(calc.units * proj_net_per_unit, 2)
        else:
            projected_net_3c_usd = round(calc.total_net_3c_usd, 2)
    else:
        projected_net_3c_usd = round(calc.total_net_3c_usd, 2)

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
        spread_in_usd=calc.spread_in_usd,
        spread_out_usd=calc.spread_out_usd,
        spread_total_usd=calc.spread_total_usd,
        spread_total_pct=calc.spread_total_pct,
        fee_exchange_pct=calc.round_trip_fee_pct,
        fee_total_usd=calc.fee_total_usd,
        funding_1c_usd=calc.funding_1c_usd,
        net_1c_usd=calc.net_1c_usd,
        net_1c_pct=calc.net_1c_pct,
        funding_3c_usd=calc.funding_3c_usd,
        net_3c_usd=calc.net_3c_usd,
        net_3c_pct=calc.net_3c_pct,
        breakeven_cycles=calc.breakeven_cycles,
        is_profitable_1c=calc.is_profitable_1c,
        is_profitable_3c=calc.is_profitable_3c,
        category=category,
        strategy_direction=calc.strategy_direction,
        direction_label=calc.direction_label,
        capital_usd=capital_usd,
        units=calc.units,
        total_funding_1c_usd=calc.total_funding_1c_usd,
        total_net_1c_usd=calc.total_net_1c_usd,
        total_net_3c_usd=calc.total_net_3c_usd,
        median_7d_pct=median_7d_pct,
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

    # 4. Fetch Hyperliquid data
    from app.services.live_tickers import get_hyperliquid_live_tickers
    hyperliquid_tickers = get_hyperliquid_live_tickers()
    
    # 5. Fetch persistent funding metrics (7d median, decay, pos_ratio)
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
                min_p = min(item_bng.perp_bid, item_bng.qf_ask)
                if min_p > 0 and (abs(item_bng.perp_bid - item_bng.qf_ask) / min_p) <= 0.15:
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
                min_p = min(item_byb.perp_bid, item_byb.qf_ask)
                if min_p > 0 and (abs(item_byb.perp_bid - item_byb.qf_ask) / min_p) <= 0.15:
                    items.append(item_byb)

        # C. Hyperliquid Row (for Crypto & HIP-3 Stock/ETF pairs)
        if cat in ("stocks", "stock", "etfs", "etf"):
            hl_tick = hyperliquid_tickers.get(f"xyz:{sym}") or hyperliquid_tickers.get(f"{sym}-USDC")
            hl_sym = hl_tick.get("symbol", f"{sym}-USDC") if hl_tick else f"{sym}-USDC"
        else:
            hl_sym = f"{sym}-PERP"
            hl_tick = hyperliquid_tickers.get(hl_sym)

        if hl_tick and hl_tick.get("bid") and qf_data.get("ask"):
            m_hl = metrics_map.get(("hyperliquid", hl_sym), {})
            item_hl = calculate_arbitrage_item(
                symbol=sym,
                asset_name=name,
                category=cat,
                exchange="hyperliquid",
                perp_symbol=hl_sym,
                qf_symbol=qf_sym,
                perp_bid=float(hl_tick.get("bid", 0.0)),
                perp_ask=float(hl_tick.get("ask", 0.0)),
                perp_last=float(hl_tick.get("last_price", 0.0)),
                qf_bid=qf_data["bid"],
                qf_ask=qf_data["ask"],
                qf_last=qf_data["last"],
                funding_rate_raw=float(hl_tick.get("funding_rate", 0.0)),
                next_funding_time_ms=hl_tick.get("next_funding_time_ms"),
                funding_interval_hours=1,
                base_taker_fee=0.00025,  # 0.025% Hyperliquid Taker Fee
                referral_discount_pct=referral_discount_pct,
                capital_usd=capital_usd,
                median_7d_pct=m_hl.get("median_7d_pct"),
                decay_ratio=m_hl.get("decay_ratio_24h_7d"),
                pos_ratio_pct=m_hl.get("pos_ratio_pct"),
            )
            min_p = min(item_hl.perp_bid, item_hl.qf_ask)
            if min_p > 0 and (abs(item_hl.perp_bid - item_hl.qf_ask) / min_p) <= 0.15:
                items.append(item_hl)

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
