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


def resolve_bingx_symbol(term: str) -> tuple[str, str, str]:
    """
    Translates a clean ticker or symbol (e.g. 'IEF', 'IEF-USDT', 'AAPL', 'BTC')
    to (raw_bingx_symbol, display_name, status).
    """
    clean = term.strip().upper()
    dash = clean if "-" in clean else f"{clean}-USDT"
    from sqlalchemy import text
    from sqlalchemy.orm import Session
    from app.db.connection import engine

    with Session(engine) as session:
        row = session.execute(
            text("""
                SELECT symbol, display_name, status 
                FROM instruments 
                WHERE exchange = 'bingx' 
                  AND (
                    UPPER(symbol) = :c 
                    OR UPPER(display_name) = :c 
                    OR UPPER(display_name) = :d
                    OR UPPER(base_coin) = :c
                  )
                ORDER BY CASE WHEN UPPER(symbol) = :c THEN 1 WHEN UPPER(display_name) = :c THEN 2 ELSE 3 END
                LIMIT 1;
            """),
            {"c": clean, "d": dash},
        ).fetchone()
        if row:
            return str(row[0]), str(row[1] or row[0]), str(row[2])
    return clean, clean, "Trading"


def ingest_bingx_funding(
    symbols: Sequence[str] | None = None,
    category: str = "linear",
    limit: int = 1000,
    sync_all: bool = False,
) -> int:
    """
    Ingest funding rates for BingX symbols.
    Supports clean canonical tickers (e.g. 'IEF-USDT', 'AAPL', 'BTC-USDT').
    Automatically skips paused/closed contracts to avoid API 109415 errors.
    """
    client = BingXClient()

    if symbols:
        target_items: list[tuple[str, str]] = []
        for s in symbols:
            raw_sym, disp_name, st = resolve_bingx_symbol(s)
            if st.lower() in ("closed", "paused"):
                logger.warning(
                    "Activo '%s' (%s) está actualmente pausado/cerrado en BingX. Omitiendo descarga de fondeo.",
                    disp_name,
                    raw_sym,
                )
                continue
            target_items.append((raw_sym, disp_name))
    elif sync_all:
        contracts = client.fetch_contracts()
        # Only fetch active trading contracts (status == 1)
        target_items = [
            (c["symbol"], c.get("displayName") or c["symbol"])
            for c in contracts
            if c.get("symbol") and c.get("currency") == "USDT" and c.get("status") == 1
        ]
    else:
        # Top 50 popular symbols
        top_symbols = [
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
        target_items = [(s, s) for s in top_symbols]

    total_records = 0
    logger.info("Starting BingX funding ingestion for %d active symbols...", len(target_items))

    for idx, (raw_sym, disp_name) in enumerate(target_items, 1):
        try:
            count = ingest_bingx_funding_history_for_symbol(
                client=client,
                symbol=raw_sym,
                category=category,
                limit=limit,
            )
            total_records += count
            if idx % 10 == 0 or idx == len(target_items):
                logger.info(
                    "BingX funding progress: [%d/%d] (%s -> %s) %d records saved",
                    idx,
                    len(target_items),
                    disp_name,
                    raw_sym,
                    total_records,
                )
        except Exception as exc:
            logger.warning("Error ingesting BingX funding for symbol %s: %s", raw_sym, exc)

    # Trigger precalculation of metrics for BingX
    try:
        from app.services.funding_rate_service import refresh_funding_metrics_summary
        cnt = refresh_funding_metrics_summary(category=category, exchange="bingx")
        logger.info("Refreshed BingX funding metrics for %d symbols", cnt)
    except Exception as exc:
        logger.warning("Error refreshing BingX funding metrics: %s", exc)

    return total_records
