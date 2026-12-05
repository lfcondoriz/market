import logging
from typing import Sequence

from app.models.instrument import Instrument
from app.repositories.funding_rates_repository import upsert_funding_rates
from app.repositories.instruments_repository import (
    mark_missing_instruments_delisted,
    upsert_instruments,
)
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
    Fetch all perpetual contracts from BingX Swap API and upsert into instruments table.
    Ensures legacy symbols with hyphens or raw prefixes are cleared first.
    """
    client = BingXClient()
    raw_contracts = client.fetch_contracts()
    if not raw_contracts:
        logger.warning("No contracts received from BingX API")
        return 0

    # Fetch live premium index to capture accurate dynamic funding intervals (1h, 4h, 8h)
    raw_premium = client.fetch_premium_index()
    interval_map: dict[str, int] = {}
    for item in raw_premium:
        sym = item.get("symbol")
        hours = item.get("fundingIntervalHours")
        if sym and hours is not None:
            try:
                interval_map[sym] = int(hours) * 60
            except (ValueError, TypeError):
                pass

    instruments = transform_bingx_instrument_list(
        raw_contracts,
        category=category,
        interval_map=interval_map,
    )
    if not instruments:
        return 0

    valid_symbols = [inst["symbol"] for inst in instruments]
    delisted_count = mark_missing_instruments_delisted("bingx", category, valid_symbols)
    count = upsert_instruments(instruments)
    logger.info(
        "BingX instruments ingestion complete: %d upserted, %d marked delisted",
        count,
        delisted_count,
    )
    return count


def ingest_bingx_funding_history_for_symbol(
    client: BingXClient,
    api_symbol: str,
    canonical_symbol: str | None = None,
    category: str = "linear",
    limit: int | None = None,
    reset_history: bool = False,
) -> int:
    """
    Fetch and save historical funding rates for a single BingX symbol.
    Queries BingX using api_symbol and stores canonical_symbol in funding_rates table.
    If limit is None and not reset_history, performs an incremental sync using the newest timestamp in DB.
    """
    from app.ingestion.funding_rates import get_symbol_time_bounds

    target_sym = canonical_symbol or api_symbol
    start_time = None

    if not reset_history and target_sym and limit is None:
        _oldest, newest = get_symbol_time_bounds(
            category=category,
            symbol=target_sym,
            exchange="bingx",
        )
        if newest is not None:
            # Overlap by 8 hours to ensure latest boundary intervals are captured and updated cleanly
            start_time = max(0, newest - (8 * 3600 * 1000))

    raw_history = client.fetch_funding_history(
        symbol=api_symbol,
        start_time=start_time,
        limit=limit,
    )
    if not raw_history:
        return 0

    records = transform_bingx_funding_list(
        raw_history,
        category=category,
        canonical_symbol=canonical_symbol,
    )
    return upsert_funding_rates(records)


def resolve_bingx_symbol(term: str) -> tuple[str, str, str]:
    """
    Translates any user/CLI ticker input (e.g. 'NVDAUSDT', 'NVDA', 'NVDA-USDT', 'NCSKNVDA2USD-USDT')
    to (canonical_symbol, api_symbol, status).
    Example: 'NVDA' -> ('NVDAUSDT', 'NCSKNVDA2USD-USDT', 'Trading')
    Example: 'BTC'  -> ('BTCUSDT', 'BTC-USDT', 'Trading')
    """
    clean = term.strip().upper()
    clean_no_dash = clean.replace("-", "")
    term_usdt = clean_no_dash if clean_no_dash.endswith("USDT") else f"{clean_no_dash}USDT"

    from sqlalchemy import text
    from sqlalchemy.orm import Session
    from app.db.connection import engine
    from app.transformations.bingx.bingx_instruments_transformer import to_canonical_bingx_symbol

    with Session(engine) as session:
        row = session.execute(
            text("""
                SELECT symbol, api_symbol, status 
                FROM instruments 
                WHERE exchange = 'bingx' 
                  AND (
                    UPPER(symbol) = :c 
                    OR UPPER(symbol) = :u
                    OR UPPER(api_symbol) = :c
                    OR UPPER(base_coin) = :c
                    OR UPPER(base_coin) = :b
                  )
                ORDER BY 
                  CASE 
                    WHEN UPPER(symbol) = :u THEN 1
                    WHEN UPPER(symbol) = :c THEN 2
                    WHEN UPPER(api_symbol) = :c THEN 3
                    ELSE 4 
                  END
                LIMIT 1;
            """),
            {
                "c": clean,
                "u": term_usdt,
                "b": clean_no_dash[:-4] if clean_no_dash.endswith("USDT") else clean_no_dash,
            },
        ).fetchone()
        if row:
            can_sym = str(row[0])
            api_sym = str(row[1] or row[0])
            stat = str(row[2])
            return can_sym, api_sym, stat

    # Fallback if instruments table is not populated yet
    can_sym = to_canonical_bingx_symbol(clean)
    api_sym = clean if ("-" in clean or clean.startswith("NC")) else f"{clean.replace('USDT', '')}-USDT"
    return can_sym, api_sym, "Trading"


def ingest_bingx_funding(
    symbols: Sequence[str] | None = None,
    category: str = "linear",
    limit: int | None = None,
    sync_all: bool = False,
    reset_history: bool = False,
) -> int:
    """
    Ingest funding rates for BingX symbols using clean canonical tickers.
    Automatically skips paused/closed contracts to avoid API 109415 errors.
    If limit is None and not reset_history, performs fast incremental sync.
    If reset_history is True, downloads the full available history.
    """
    client = BingXClient()
    from app.transformations.bingx.bingx_instruments_transformer import to_canonical_bingx_symbol

    target_items: list[tuple[str, str]] = []  # (canonical_symbol, api_symbol)

    if symbols:
        for s in symbols:
            can_sym, api_sym, status = resolve_bingx_symbol(s)
            if status != "Trading":
                msg = (
                    f"[-] AVISO: El contrato '{can_sym}' (BingX ID: {api_sym}) está en estado '{status}' (pausado/cerrado) en BingX.\n"
                    f"    La API oficial de BingX bloquea consultas de fondeo para contratos pausados con el error 109415.\n"
                    f"    Omitiendo descarga de fondeo para '{can_sym}'."
                )
                print(msg)
                logger.info(msg)
                continue
            print(f"[*] Identificado activo BingX: {can_sym} (API: {api_sym}, Estado: {status})")
            target_items.append((can_sym, api_sym))
    elif sync_all:
        print("[*] Obteniendo lista completa de contratos perpetuos activos en BingX...")
        contracts = client.fetch_contracts()
        for c in contracts:
            if c.get("symbol") and c.get("currency") == "USDT" and c.get("status") == 1:
                raw_sym = c["symbol"]
                disp_name = c.get("displayName")
                can_sym = to_canonical_bingx_symbol(raw_sym, disp_name)
                target_items.append((can_sym, raw_sym))
    else:
        # Default top popular crypto + top stock perps
        top_symbols = [
            "BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT",
            "DOGEUSDT", "ADAUSDT", "AVAXUSDT", "SUIUSDT", "LINKUSDT",
            "NEARUSDT", "APTUSDT", "PEPEUSDT", "SHIBUSDT", "LTCUSDT",
            "DOTUSDT", "BCHUSDT", "UNIUSDT", "FETUSDT", "TAOUSDT",
            "RENDERUSDT", "AAVEUSDT", "TIAUSDT", "ARUSDT", "ICPUSDT",
            "ETCUSDT", "FILUSDT", "ATOMUSDT", "OPUSDT", "ARBUSDT",
            "INJUSDT", "KASUSDT", "WIFUSDT", "FLOKIUSDT", "BONKUSDT",
            "STXUSDT", "FTMUSDT", "MATICUSDT", "POLUSDT", "SEIUSDT",
            "RUNEUSDT", "GALAUSDT", "JUPUSDT", "PENDLEUSDT", "ONDOUSDT",
            "ENAUSDT", "WLDUSDT", "ORDIUSDT", "CFXUSDT", "TRXUSDT"
        ]
        for s in top_symbols:
            can_sym, api_sym, status = resolve_bingx_symbol(s)
            if status == "Trading":
                target_items.append((can_sym, api_sym))

    if not target_items:
        print("[!] No se encontraron activos activos para sincronizar.")
        return 0

    total_records = 0
    sync_mode = "COMPLETO (forzado)" if reset_history else "INCREMENTAL"
    print(f"[*] Iniciando sincronización de fondeo [{sync_mode}] en BingX para {len(target_items)} símbolo(s)...")
    logger.info("Starting BingX funding ingestion [%s] for %d active symbols...", sync_mode, len(target_items))

    for idx, (can_sym, api_sym) in enumerate(target_items, 1):
        try:
            count = ingest_bingx_funding_history_for_symbol(
                client=client,
                api_symbol=api_sym,
                canonical_symbol=can_sym,
                category=category,
                limit=limit,
                reset_history=reset_history,
            )
            total_records += count
            print(f"[+] [{idx}/{len(target_items)}] {can_sym} ({api_sym}): {count} registros sincronizados.")
            logger.info(
                "BingX funding progress: [%d/%d] (%s -> %s) %d records saved",
                idx,
                len(target_items),
                can_sym,
                api_sym,
                total_records,
            )
        except Exception as exc:
            print(f"[!] Error descargando fondeo para {can_sym} ({api_sym}): {exc}")
            logger.warning("Error ingesting BingX funding for symbol %s (%s): %s", can_sym, api_sym, exc)

    # Trigger precalculation of metrics for BingX
    try:
        from app.services.funding_rate_service import refresh_funding_metrics_summary
        print("[*] Actualizando métricas y resúmenes de fondeo precalculados en PostgreSQL...")
        cnt = refresh_funding_metrics_summary(category=category, exchange="bingx")
        print(f"[+] Métricas de fondeo de BingX recalculadas para {cnt} símbolos.")
        logger.info("Refreshed BingX funding metrics for %d symbols", cnt)
    except Exception as exc:
        logger.warning("Error refreshing BingX funding metrics: %s", exc)

    return total_records
