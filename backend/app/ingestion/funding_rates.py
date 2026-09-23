import logging
import time

from pybit.unified_trading import HTTP
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.connection import engine
from app.models.funding_rate import FundingRate
from app.models.instrument import Instrument
from app.repositories.funding_rates_repository import upsert_funding_rates
from app.sources.bybit.client import create_client
from app.sources.bybit.funding_rates_source import fetch_get_funding_rate_history
from app.transformations.funding_rates_transformer import (
    transform_funding_rate_list,
)

logger = logging.getLogger(__name__)


def get_symbols_for_funding(
    category: str,
    symbol_type: str | None = None,
    symbols: list[str] | None = None,
    exchange: str = "bybit",
) -> list[str]:
    if symbols:
        return symbols

    with Session(engine) as database:
        query = select(Instrument.symbol).where(
            Instrument.category == category,
            Instrument.exchange == exchange,
            Instrument.status == "Trading",
        )

        if symbol_type is not None:
            query = query.where(Instrument.symbol_type == symbol_type)

        result = database.execute(query).scalars().all()

    return list(result)


def get_symbol_time_bounds(
    category: str,
    symbol: str,
    exchange: str = "bybit",
) -> tuple[int | None, int | None]:
    """
    Fetch the oldest and newest funding rate timestamps for a symbol in a single query.
    """
    with Session(engine) as database:
        query = select(
            func.min(FundingRate.funding_rate_timestamp),
            func.max(FundingRate.funding_rate_timestamp),
        ).where(
            FundingRate.exchange == exchange,
            FundingRate.category == category,
            FundingRate.symbol == symbol,
        )
        oldest_dt, newest_dt = database.execute(query).tuples().one()

    oldest = int(oldest_dt.timestamp() * 1000) if oldest_dt else None
    newest = int(newest_dt.timestamp() * 1000) if newest_dt else None

    return oldest, newest


def build_ranges_for_symbol(
    category: str,
    symbol: str,
    exchange: str = "bybit",
    start_time: int | None = None,
    end_time: int | None = None,
    reset_history: bool = False,
) -> list[tuple[int | None, int | None]]:
    if start_time is not None or end_time is not None:
        return [(start_time, end_time)]

    now_ms = int(time.time() * 1000)

    if reset_history:
        return [(None, now_ms)]

    oldest_ts, newest_ts = get_symbol_time_bounds(
        category=category,
        symbol=symbol,
        exchange=exchange,
    )

    if oldest_ts is None and newest_ts is None:
        return [(None, now_ms)]

    ranges: list[tuple[int | None, int | None]] = []

    # Incremental update: fetch from newest_ts to now_ms
    if newest_ts is not None and newest_ts < now_ms:
        ranges.append((newest_ts, now_ms))

    return ranges


def sync_symbol_funding_history(
    client: HTTP,
    category: str,
    symbol: str,
    exchange: str = "bybit",
    start_time: int | None = None,
    end_time: int | None = None,
    limit: int | None = None,
    reset_history: bool = False,
) -> int:
    total_processed = 0

    ranges = build_ranges_for_symbol(
        category=category,
        symbol=symbol,
        exchange=exchange,
        start_time=start_time,
        end_time=end_time,
        reset_history=reset_history,
    )

    if not ranges:
        logger.info(
            "No funding rate sync needed for symbol=%s category=%s exchange=%s",
            symbol,
            category,
            exchange,
        )
        return 0

    for current_start_time, current_end_time in ranges:
        raw_funding_rates = fetch_get_funding_rate_history(
            client=client,
            category=category,
            symbol=symbol,
            start_time=current_start_time,
            end_time=current_end_time,
            limit=limit,
        )

        if not raw_funding_rates:
            logger.info(
                "No funding rate data found for symbol=%s category=%s exchange=%s range=(%s,%s)",
                symbol,
                category,
                exchange,
                current_start_time,
                current_end_time,
            )
            continue

        funding_rates = transform_funding_rate_list(
            raw_funding_rates,
            category=category,
            exchange=exchange,
        )
        processed = upsert_funding_rates(funding_rates)
        total_processed += processed

        logger.info(
            "Funding rate sync finished: processed=%s category=%s exchange=%s symbol=%s range=(%s,%s)",
            processed,
            category,
            exchange,
            symbol,
            current_start_time,
            current_end_time,
        )

    return total_processed


def ingest_funding_rates(
    category: str = "linear",
    symbols: list[str] | None = None,
    symbol_type: str | None = None,
    exchange: str = "bybit",
    start_time: int | None = None,
    end_time: int | None = None,
    limit: int | None = None,
    reset_history: bool = False,
    client: HTTP | None = None,
) -> None:
    symbols_to_sync = get_symbols_for_funding(
        category=category,
        symbol_type=symbol_type,
        symbols=symbols,
        exchange=exchange,
    )

    if not symbols_to_sync:
        logger.warning(
            "No symbols selected for funding-rate ingestion: exchange=%s category=%s symbol_type=%s",
            exchange,
            category,
            symbol_type,
        )
        return 0

    active_client = client or create_client()
    total_records = 0

    for idx, symbol in enumerate(symbols_to_sync, 1):
        try:
            cnt = sync_symbol_funding_history(
                client=active_client,
                category=category,
                symbol=symbol,
                exchange=exchange,
                start_time=start_time,
                end_time=end_time,
                limit=limit,
                reset_history=reset_history,
            )
            total_records += (cnt or 0)
        except Exception as exc:
            logger.warning(
                "Error syncing funding rate for symbol=%s (exchange=%s): %s",
                symbol,
                exchange,
                exc,
            )

    try:
        from app.services.funding_rate_service import refresh_funding_metrics_summary
        logger.info("Updating precomputed funding_metrics_summary table for exchange=%s...", exchange)
        cnt = refresh_funding_metrics_summary(category=category, exchange=exchange)
        logger.info("Successfully updated funding_metrics_summary for %d symbols (exchange=%s)", cnt, exchange)
    except Exception as e:
        logger.warning("Could not refresh funding_metrics_summary: %s", e)

    return total_records


def main() -> None:
    ingest_funding_rates()


if __name__ == "__main__":
    main()
