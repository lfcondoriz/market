import logging
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.connection import engine
from app.models.instrument import Instrument
from app.repositories.funding_rates_repository import upsert_funding_rates
from app.repositories.instruments_repository import (
    mark_missing_instruments_delisted,
    upsert_instruments,
)
from app.services.hyperliquid_service import (
    classify_xyz_symbol,
    fetch_hyperliquid_funding_history,
    fetch_hyperliquid_meta_and_contexts,
)

logger = logging.getLogger(__name__)


def ingest_hyperliquid_instruments(category: str = "linear") -> int:
    """
    Fetch all active perpetual contracts from Hyperliquid L1 Info API across:
    1. Native DEX (235 Crypto perps)
    2. HIP-3 Trade[XYZ] DEX (142 Stocks, ETFs, Commodities, Forex, Indices)
    Upserts into the PostgreSQL instruments table.
    """
    batches = [
        (fetch_hyperliquid_meta_and_contexts(dex=None), "crypto", None),
        (fetch_hyperliquid_meta_and_contexts(dex="xyz"), "hip3_xyz", "xyz"),
    ]

    instruments: list[dict[str, Any]] = []
    seen_symbols: set[str] = set()

    for (universe, asset_ctxs), origin, dex_name in batches:
        if not universe:
            logger.warning("No instruments received from Hyperliquid Info API for dex=%s", dex_name)
            continue

        for i, u in enumerate(universe):
            raw_name = u.get("name", "").strip()
            if not raw_name:
                continue

            sz_decimals = u.get("szDecimals", 3)
            qty_step = str(Decimal("1") / (Decimal("10") ** sz_decimals)) if sz_decimals else "1"
            max_leverage = u.get("maxLeverage", 50)

            if dex_name == "xyz":
                coin = raw_name.replace("xyz:", "").upper().strip()
                sym_type = classify_xyz_symbol(coin)
                display_name = f"{coin}-USDC"
                api_symbol = raw_name
            else:
                coin = raw_name.upper().strip()
                sym_type = "crypto"
                display_name = f"{coin}-PERP"
                api_symbol = coin

            canonical_symbol = f"{coin}-PERP"
            if canonical_symbol in seen_symbols:
                canonical_symbol = f"{coin}-USDC" if dex_name == "xyz" else f"{coin}2-PERP"
            seen_symbols.add(canonical_symbol)

            is_delisted = bool(u.get("isDelisted", False))
            instruments.append({
                "exchange": "hyperliquid",
                "category": category,
                "symbol": canonical_symbol,
                "contract_type": "linear",
                "status": "Delisted" if is_delisted else "Trading",
                "base_coin": coin,
                "quote_coin": "USDC",
                "settle_coin": "USDC",
                "display_name": display_name,
                "api_symbol": api_symbol,
                "symbol_type": sym_type,
                "funding_interval": 60,  # Hyperliquid funding settles every 1 hour (60 minutes)
                "max_leverage": str(max_leverage),
                "min_order_qty": qty_step,
                "qty_step": qty_step,
                "raw_payload": u,
            })

    count = upsert_instruments(instruments)
    if instruments:
        from sqlalchemy import text
        mark_missing_instruments_delisted("hyperliquid", category, [inst["symbol"] for inst in instruments])
        with Session(engine) as session:
            session.execute(
                text(
                    "UPDATE instruments SET delisted_at = COALESCE(delisted_at, :now) "
                    "WHERE exchange = 'hyperliquid' AND status = 'Delisted' AND delisted_at IS NULL;"
                ),
                {"now": datetime.now(timezone.utc)},
            )
            session.commit()
    logger.info("Hyperliquid instruments ingestion complete: %d instruments upserted (Crypto + HIP-3 Stocks)", count)
    return count


def ingest_hyperliquid_funding_history_for_symbol(
    symbol: str,
    category: str = "linear",
    limit: int | None = None,
    start_time: int | None = None,
    reset_history: bool = False,
) -> int:
    """
    Fetch and save historical hourly funding rates for a single Hyperliquid symbol.
    Supports both native crypto (BTC) and HIP-3 stocks (AMD, TSLA, NVDA).
    """
    from app.ingestion.funding_rates import get_symbol_time_bounds

    clean_coin = (
        symbol.replace("xyz:", "")
        .replace("-PERP", "")
        .replace("-USDC", "")
        .replace("USDC", "")
        .replace("USDT", "")
        .upper()
        .strip()
    )
    canonical_symbol = f"{clean_coin}-PERP"

    start_time_ms = start_time

    if not reset_history and start_time_ms is None and limit is None:
        _oldest, newest = get_symbol_time_bounds(
            category=category,
            symbol=canonical_symbol,
            exchange="hyperliquid",
        )
        if newest is not None:
            # Overlap by 2 hours to ensure latest boundary interval is updated cleanly
            start_time_ms = max(0, newest - (2 * 3600 * 1000))

    if start_time_ms is None:
        now_ms = int(time.time() * 1000)
        # Default to 30 days of hourly rates (720 hours) or specified limit
        hours_to_fetch = limit if limit and limit > 0 else (30 * 24)
        start_time_ms = max(0, now_ms - (hours_to_fetch * 3600 * 1000))

    raw_history = fetch_hyperliquid_funding_history(
        coin=clean_coin,
        start_time_ms=start_time_ms,
    )
    if not raw_history:
        return 0

    records: list[dict[str, Any]] = []
    for r in raw_history:
        try:
            t_ms = r.get("time")
            rate_raw = r.get("fundingRate")
            if t_ms and rate_raw is not None:
                dt = datetime.fromtimestamp(int(t_ms) // 1000, tz=timezone.utc).replace(second=0, microsecond=0)
                records.append({
                    "exchange": "hyperliquid",
                    "category": category,
                    "symbol": canonical_symbol,
                    "funding_rate_timestamp": dt,
                    "funding_rate": Decimal(str(rate_raw)),
                    "settlement_timestamp": dt,
                    "raw_payload": r,
                })
        except Exception as e:
            logger.debug("Skipping invalid Hyperliquid funding record for %s: %s", clean_coin, e)

    if not records:
        return 0

    return upsert_funding_rates(records)


def ingest_hyperliquid_all_active_funding(
    category: str = "linear",
    hours_history: int = 72,  # Default to 3 days (72 hours)
    max_workers: int = 5,
) -> dict[str, Any]:
    """
    Bulk ingestion of current and historical funding rates for all active Hyperliquid contracts
    (both native crypto and HIP-3 stocks/equities).
    """
    batches = [
        (fetch_hyperliquid_meta_and_contexts(dex=None), None),
        (fetch_hyperliquid_meta_and_contexts(dex="xyz"), "xyz"),
    ]

    now = datetime.now(timezone.utc)
    current_hour_dt = now.replace(minute=0, second=0, microsecond=0)
    base_records: list[dict[str, Any]] = []
    all_coins: list[str] = []
    seen_syms: set[str] = set()

    for (universe, asset_ctxs), dex_name in batches:
        if not universe or not asset_ctxs:
            continue

        for i, u in enumerate(universe):
            raw_name = u.get("name", "").strip()
            if not raw_name or i >= len(asset_ctxs):
                continue
            ctx = asset_ctxs[i]
            rate_str = ctx.get("funding")
            coin = raw_name.replace("xyz:", "").upper().strip()
            canonical_sym = f"{coin}-PERP"
            if canonical_sym in seen_syms:
                canonical_sym = f"{coin}-USDC" if dex_name == "xyz" else f"{coin}2-PERP"
            seen_syms.add(canonical_sym)
            all_coins.append(raw_name)

            if rate_str is not None:
                base_records.append({
                    "exchange": "hyperliquid",
                    "category": category,
                    "symbol": canonical_sym,
                    "funding_rate_timestamp": current_hour_dt,
                    "funding_rate": Decimal(str(rate_str)),
                    "settlement_timestamp": current_hour_dt,
                    "raw_payload": ctx,
                })

    total_inserted = 0
    if base_records:
        total_inserted += upsert_funding_rates(base_records)

    # Historical sync for active coins
    now_ms = int(time.time() * 1000)
    start_time_ms = max(0, now_ms - (hours_history * 3600 * 1000))

    def _sync_coin(coin_name: str) -> int:
        try:
            return ingest_hyperliquid_funding_history_for_symbol(
                symbol=coin_name,
                category=category,
                start_time=start_time_ms,
            )
        except Exception as e:
            logger.warning("Error syncing funding history for %s: %s", coin_name, e)
            return 0

    with ThreadPoolExecutor(max_workers=max_workers) as executor:
        futures = {executor.submit(_sync_coin, c): c for c in all_coins}
        for future in as_completed(futures):
            res = future.result()
            total_inserted += res

    logger.info(
        "Hyperliquid bulk funding ingestion complete: %d coins synced, %d records inserted/updated",
        len(all_coins),
        total_inserted,
    )
    return {"total_symbols": len(all_coins), "records_inserted": total_inserted}
