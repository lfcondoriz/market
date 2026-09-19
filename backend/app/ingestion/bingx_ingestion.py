import logging
from typing import Sequence

from app.models.instrument import Instrument
from app.repositories.funding_rates_repository import upsert_funding_rates
from app.repositories.instruments_repository import upsert_instruments
from app.sources.bingx.client import BingXClient
from app.transformations.bingx.bingx_funding_transformer import (
    transform_bingx_funding_list,
)
from app.transformations.bingx.bingx_instruments_transformer import (
    transform_bingx_instrument_list,
)

logger = logging.getLogger(__name__)


def ingest_bingx_instruments(category: str = "linear") -> int:
    """
    Fetch all active perpetual contracts from BingX Swap API and upsert into instruments table.
    """
    client = BingXClient()
    raw_contracts = client.fetch_contracts()
    if not raw_contracts:
        logger.warning("No contracts received from BingX API")
        return 0

    instruments = transform_bingx_instrument_list(raw_contracts, category=category)
    count = upsert_instruments(instruments)
    logger.info("BingX instruments ingestion complete: %d instruments upserted", count)
    return count


def ingest_bingx_funding_history_for_symbol(
    client: BingXClient,
    symbol: str,
    category: str = "linear",
    limit: int = 1000,
) -> int:
    """
    Fetch and save historical funding rates for a single BingX symbol.
    """
    raw_history = client.fetch_funding_history(symbol=symbol, limit=limit)
    if not raw_history:
        return 0

    records = transform_bingx_funding_list(raw_history, category=category)
    return upsert_funding_rates(records)


def ingest_bingx_funding(
    symbols: Sequence[str] | None = None,
    category: str = "linear",
    limit: int = 1000,
    sync_all: bool = False,
) -> int:
    """
    Ingest funding rates for BingX symbols.
    If symbols is None and not sync_all, defaults to Top liquid symbols.
    """
    client = BingXClient()

    if symbols:
        target_symbols = list(symbols)
    elif sync_all:
        contracts = client.fetch_contracts()
        target_symbols = [c["symbol"] for c in contracts if c.get("symbol") and c.get("currency") == "USDT"]
    else:
        # Top 50 popular symbols
        target_symbols = [
            "BTC-USDT", "ETH-USDT", "SOL-USDT", "BNB-USDT", "XRP-USDT",
            "DOGE-USDT", "ADA-USDT", "AVAX-USDT", "SUI-USDT", "LINK-USDT",
            "NEAR-USDT", "APT-USDT", "PEPE-USDT", "SHIB-USDT", "LTC-USDT",
            "DOT-USDT", "BCH-USDT", "UNI-USDT", "FET-USDT", "TAO-USDT",
            "RENDER-USDT", "AAVE-USDT", "TIA-USDT", "AR-USDT", "ICP-USDT",
            "ETC-USDT", "FIL-USDT", "ATOM-USDT", "OP-USDT", "ARB-USDT",
            "INJ-USDT", "KAS-USDT", "WIF-USDT", "FLOKI-USDT", "BONK-USDT",
            "STX-USDT", "FTM-USDT", "MATIC-USDT", "POL-USDT", "SEI-USDT",
            "RUNE-USDT", "GALA-USDT", "JUP-USDT", "PENDLE-USDT", "ONDO-USDT",
            "ENA-USDT", "WLD-USDT", "ORDI-USDT", "CFX-USDT", "TRX-USDT"
        ]

    total_records = 0
    logger.info("Starting BingX funding ingestion for %d symbols...", len(target_symbols))

    for idx, sym in enumerate(target_symbols, 1):
        try:
            count = ingest_bingx_funding_history_for_symbol(
                client=client,
                symbol=sym,
                category=category,
                limit=limit,
            )
            total_records += count
            if idx % 10 == 0 or idx == len(target_symbols):
                logger.info(
                    "BingX funding progress: [%d/%d] symbols processed (%d records saved)",
                    idx,
                    len(target_symbols),
                    total_records,
                )
        except Exception as exc:
            logger.warning("Error ingesting BingX funding for symbol %s: %s", sym, exc)

    # Trigger precalculation of metrics for BingX
    try:
        from app.services.funding_rate_service import refresh_funding_metrics_summary
        cnt = refresh_funding_metrics_summary(category=category, exchange="bingx")
        logger.info("Refreshed BingX funding metrics for %d symbols", cnt)
    except Exception as exc:
        logger.warning("Error refreshing BingX funding metrics: %s", exc)

    return total_records
