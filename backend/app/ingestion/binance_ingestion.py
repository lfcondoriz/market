from concurrent.futures import ThreadPoolExecutor
import logging
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.connection import engine
from app.models.instrument import Instrument
from app.repositories.funding_rates_repository import upsert_funding_rates
from app.repositories.instruments_repository import upsert_instruments
from app.sources.binance.client import BinanceClient
from app.transformations.binance.binance_transformer import (
    transform_binance_funding_record,
    transform_binance_instrument,
)

logger = logging.getLogger(__name__)


def ingest_binance_instruments(category: str = "linear") -> int:
    """
    Fetch all perpetual contracts from Binance USDⓈ-M Futures and upsert into instruments table.
    """
    client = BinanceClient()
    exchange_info = client.fetch_exchange_info()
    symbols_data = exchange_info.get("symbols", [])
    if not symbols_data:
        logger.warning("No symbols received from Binance Futures exchangeInfo")
        return 0

    # Capture non-standard funding intervals (e.g. 4h, 2h)
    interval_map: dict[str, int] = {}
    try:
        funding_info = client.fetch_funding_info()
        for item in funding_info:
            sym = item.get("symbol")
            hrs = item.get("fundingIntervalHours")
            if sym and hrs is not None:
                interval_map[sym] = int(hrs) * 60
    except Exception as e:
        logger.debug("Could not fetch Binance fundingInfo overrides: %s", e)

    transformed: list[dict[str, Any]] = []
    for raw in symbols_data:
        sym = raw.get("symbol", "")
        interval_min = interval_map.get(sym, 480)  # default 8 hours (480 min)
        inst = transform_binance_instrument(raw, funding_interval_minutes=interval_min)
        if inst:
            transformed.append(inst)

    if not transformed:
        return 0

    count = upsert_instruments(transformed)
    logger.info("Binance instruments ingestion complete: %d instruments upserted", count)
    return count


def ingest_binance_funding_history_for_symbol(
    client: BinanceClient,
    symbol: str,
    category: str = "linear",
    limit: int | None = None,
    reset_history: bool = False,
) -> int:
    """
    Fetch and save historical funding rates for a single Binance symbol.
    """
    from app.ingestion.funding_rates import get_symbol_time_bounds

    clean_sym = symbol.upper().strip()
    start_time = None

    if not reset_history and limit is None:
        _oldest, newest = get_symbol_time_bounds(
            category=category,
            symbol=clean_sym,
            exchange="binance",
        )
        if newest is not None:
            # Overlap by 8 hours to ensure boundary updates
            start_time = max(0, newest - (8 * 3600 * 1000))

    raw_history = client.fetch_funding_history(
        symbol=clean_sym,
        start_time=start_time,
        limit=limit or 1000,
    )
    if not raw_history:
        return 0

    records: list[dict[str, Any]] = []
    for r in raw_history:
        try:
            records.append(transform_binance_funding_record(r, category=category))
        except Exception as e:
            logger.debug("Skipping invalid Binance funding record: %s", e)

    if not records:
        return 0

    return upsert_funding_rates(records)


def ingest_binance_all_active_funding(
    category: str = "linear",
    limit_per_symbol: int = 200,
    max_workers: int = 8,
) -> dict[str, Any]:
    """
    Sync recent funding rates for all active Binance instruments and recompute metrics summary.
    """
    client = BinanceClient()

    with Session(engine) as session:
        stmt = (
            select(Instrument.symbol)
            .where(
                Instrument.exchange == "binance",
                Instrument.category == category,
                Instrument.status == "Trading",
            )
            .order_by(Instrument.symbol.asc())
        )
        symbols = session.execute(stmt).scalars().all()

    if not symbols:
        # Ingest instruments first if not present
        ingest_binance_instruments(category=category)
        with Session(engine) as session:
            symbols = session.execute(stmt).scalars().all()

    total_symbols = len(symbols)
    total_records = 0

    def _sync_single(sym: str) -> int:
        try:
            return ingest_binance_funding_history_for_symbol(
                client=client,
                symbol=sym,
                category=category,
                limit=limit_per_symbol,
            )
        except Exception as err:
            logger.warning("Error syncing Binance funding for %s: %s", sym, err)
            return 0

    with ThreadPoolExecutor(max_workers=max_workers) as executor:
        for saved in executor.map(_sync_single, symbols):
            total_records += saved

    # Trigger precomputed metrics summary refresh for Binance
    from app.services.funding_rate_service import refresh_funding_metrics_summary
    refresh_funding_metrics_summary(category=category, exchange="binance")

    logger.info("Binance funding sync complete: %d records across %d symbols", total_records, total_symbols)
    return {
        "exchange": "binance",
        "category": category,
        "total_symbols": total_symbols,
        "records_inserted": total_records,
    }
