import logging
import threading
import time
from typing import Any

from app.ingestion.bingx_ingestion import (
    ingest_bingx_funding,
    ingest_bingx_instruments,
)
from app.ingestion.funding_rates import ingest_funding_rates
from app.ingestion.instruments import ingest_instruments
from app.repositories.pipeline_runs_repository import (
    create_pipeline_run,
    finish_pipeline_run,
    get_pipeline_health_summary,
    get_latest_pipeline_runs,
)
from app.services.funding_rate_service import refresh_funding_metrics_summary

logger = logging.getLogger(__name__)

# Mutexes to prevent overlapping execution of the same pipeline
_LOCKS: dict[str, threading.Lock] = {
    "instruments": threading.Lock(),
    "funding": threading.Lock(),
    "dividends": threading.Lock(),
    "regimes": threading.Lock(),
}


def run_instruments_pipeline(
    exchange: str = "all",
    category: str = "linear",
    trigger_type: str = "scheduled",
) -> dict[str, Any]:
    """
    Orchestrated catalog synchronization for Bybit and/or BingX.
    Records audit status in pipeline_runs.
    """
    lock = _LOCKS["instruments"]
    if not lock.acquire(blocking=False):
        msg = "Instruments pipeline is already running. Skipping concurrent execution."
        logger.warning(msg)
        return {"status": "skipped", "message": msg}

    run = create_pipeline_run(
        pipeline_name="instruments",
        exchange=exchange,
        trigger_type=trigger_type,
    )
    start_time = time.time()
    total_records = 0

    try:
        if exchange in ("bybit", "all"):
            logger.info("Pipeline: Ingesting Bybit instruments (category=%s)...", category)
            bybit_res = ingest_instruments(category=category)
            total_records += (bybit_res or 0)
            if category == "linear":
                logger.info("Pipeline: Ingesting Bybit spot instruments...")
                bybit_spot_res = ingest_instruments(category="spot")
                total_records += (bybit_spot_res or 0)

        if exchange in ("bingx", "all"):
            logger.info("Pipeline: Ingesting BingX instruments (category=%s)...", category)
            bingx_res = ingest_bingx_instruments(category=category)
            total_records += (bingx_res or 0)

        if exchange in ("binance", "all"):
            logger.info("Pipeline: Ingesting Binance instruments (category=%s)...", category)
            from app.ingestion.binance_ingestion import ingest_binance_instruments
            binance_res = ingest_binance_instruments(category=category)
            total_records += (binance_res or 0)

        if exchange in ("hyperliquid", "all"):
            logger.info("Pipeline: Ingesting Hyperliquid instruments (category=%s)...", category)
            from app.ingestion.hyperliquid_ingestion import ingest_hyperliquid_instruments
            hl_res = ingest_hyperliquid_instruments(category=category)
            total_records += (hl_res or 0)

        if exchange in ("quantfury", "all"):
            logger.info("Pipeline: Ingesting Quantfury share/ETF instruments...")
            from app.ingestion.quantfury_ingestion import ingest_quantfury_instruments
            qf_res = ingest_quantfury_instruments()
            total_records += (qf_res or 0)

        # Refresh Quantfury <-> Exchanges arbitrage catalog
        try:
            from app.services.arbitrage_catalog import build_and_save_catalog
            build_and_save_catalog()
            logger.info("Pipeline: Refreshed multi-asset arbitrage catalog.")
        except Exception as cat_err:
            logger.warning("Pipeline: Could not refresh arbitrage catalog: %s", cat_err)

        # Re-link existing dividends to any newly added exchange instruments
        try:
            from app.services.dividends.synchronizer import link_all_dividend_exchanges
            link_res = link_all_dividend_exchanges()
            logger.info("Pipeline: Re-linked dividends to exchanges: %s", link_res)
        except Exception as link_err:
            logger.warning("Pipeline: Could not re-link dividends to exchanges: %s", link_err)

        # Refresh official delisting announcements for advance warning tags
        try:
            from app.services.announcements_service import sync_delisting_announcements
            sync_delisting_announcements()
        except Exception as ann_err:
            logger.warning("Pipeline: Could not refresh delisting announcements: %s", ann_err)

        finish_pipeline_run(
            run_id=run.id,
            status="success",
            records_inserted=total_records,
        )
        duration_s = round(time.time() - start_time, 2)
        logger.info(
            "Instruments pipeline completed successfully in %ss. Total records: %d",
            duration_s,
            total_records,
        )
        return {
            "status": "success",
            "run_id": run.id,
            "records_inserted": total_records,
            "duration_seconds": duration_s,
        }
    except Exception as exc:
        err_msg = str(exc)
        logger.exception("Error in instruments pipeline: %s", err_msg)
        finish_pipeline_run(
            run_id=run.id,
            status="failed",
            error_message=err_msg,
        )
        return {
            "status": "failed",
            "run_id": run.id,
            "error": err_msg,
        }
    finally:
        lock.release()


def run_funding_pipeline(
    exchange: str = "all",
    category: str = "linear",
    trigger_type: str = "scheduled",
    symbols: list[str] | None = None,
    reset_history: bool = False,
) -> dict[str, Any]:
    """
    Orchestrated incremental funding ingestion for Bybit and/or BingX.
    Automatically recalculates funding_metrics_summary post-ingestion.
    """
    lock = _LOCKS["funding"]
    if not lock.acquire(blocking=False):
        msg = "Funding pipeline is already running. Skipping concurrent execution."
        logger.warning(msg)
        return {"status": "skipped", "message": msg}

    run = create_pipeline_run(
        pipeline_name="funding",
        exchange=exchange,
        trigger_type=trigger_type,
    )
    start_time = time.time()
    total_records = 0

    try:
        # 1. Bybit funding ingestion
        if exchange in ("bybit", "all"):
            logger.info("Pipeline: Ingesting Bybit funding (incremental, category=%s)...", category)
            bybit_count = ingest_funding_rates(
                exchange="bybit",
                category=category,
                symbols=symbols,
                reset_history=reset_history,
            )
            total_records += (bybit_count or 0)

        # 2. BingX funding ingestion
        if exchange in ("bingx", "all"):
            logger.info("Pipeline: Ingesting BingX funding (incremental, category=%s)...", category)
            bingx_count = ingest_bingx_funding(
                symbols=symbols,
                category=category,
                sync_all=(symbols is None),
                reset_history=reset_history,
            )
            total_records += (bingx_count or 0)

        # 3. Binance funding ingestion
        if exchange in ("binance", "all"):
            logger.info("Pipeline: Ingesting Binance funding (category=%s)...", category)
            from app.ingestion.binance_ingestion import ingest_binance_all_active_funding
            binance_res = ingest_binance_all_active_funding(category=category, limit_per_symbol=100)
            total_records += (binance_res.get("records_inserted", 0) if isinstance(binance_res, dict) else 0)

        # 4. Hyperliquid funding ingestion
        if exchange in ("hyperliquid", "all"):
            logger.info("Pipeline: Ingesting Hyperliquid funding (category=%s)...", category)
            from app.ingestion.hyperliquid_ingestion import ingest_hyperliquid_all_active_funding
            hl_res = ingest_hyperliquid_all_active_funding(category=category, hours_history=72)
            total_records += (hl_res.get("records_inserted", 0) if isinstance(hl_res, dict) else 0)

        # 5. Post-ingestion metrics refresh
        logger.info("Pipeline: Refreshing precalculated funding metrics summary...")
        try:
            if exchange == "all":
                refresh_funding_metrics_summary(category=category, exchange=None)
            else:
                refresh_funding_metrics_summary(category=category, exchange=exchange)
        except Exception as met_err:
            logger.warning("Pipeline: Failed to refresh metrics: %s", met_err)

        finish_pipeline_run(
            run_id=run.id,
            status="success",
            records_inserted=total_records,
        )
        duration_s = round(time.time() - start_time, 2)
        logger.info(
            "Funding pipeline completed successfully in %ss. Total records: %d",
            duration_s,
            total_records,
        )
        return {
            "status": "success",
            "run_id": run.id,
            "records_inserted": total_records,
            "duration_seconds": duration_s,
        }
    except Exception as exc:
        err_msg = str(exc)
        logger.exception("Error in funding pipeline: %s", err_msg)
        finish_pipeline_run(
            run_id=run.id,
            status="failed",
            error_message=err_msg,
        )
        return {
            "status": "failed",
            "run_id": run.id,
            "error": err_msg,
        }
    finally:
        lock.release()


def run_dividends_pipeline(
    trigger_type: str = "scheduled",
    months_ahead: int = 3,
) -> dict[str, Any]:
    """
    Orchestrated synchronization for upcoming dividend announcements.
    """
    lock = _LOCKS["dividends"]
    if not lock.acquire(blocking=False):
        msg = "Dividends pipeline is already running. Skipping concurrent execution."
        logger.warning(msg)
        return {"status": "skipped", "message": msg}

    run = create_pipeline_run(
        pipeline_name="dividends",
        exchange="all",
        trigger_type=trigger_type,
    )
    start_time = time.time()

    try:
        from app.services.dividend_service import sync_upcoming_announcements
        logger.info("Pipeline: Syncing upcoming dividend declarations (months_ahead=%d)...", months_ahead)
        res = sync_upcoming_announcements(months_ahead=months_ahead)
        events_saved = (res.get("nasdaq_events", 0) + res.get("quantfury_events", 0)) if isinstance(res, dict) else 0

        finish_pipeline_run(
            run_id=run.id,
            status="success",
            records_inserted=events_saved,
        )
        duration_s = round(time.time() - start_time, 2)
        return {
            "status": "success",
            "run_id": run.id,
            "records_inserted": events_saved,
            "duration_seconds": duration_s,
        }
    except Exception as exc:
        err_msg = str(exc)
        logger.exception("Error in dividends pipeline: %s", err_msg)
        finish_pipeline_run(
            run_id=run.id,
            status="failed",
            error_message=err_msg,
        )
        return {
            "status": "failed",
            "run_id": run.id,
            "error": err_msg,
        }
    finally:
        lock.release()


def run_regimes_pipeline(
    trigger_type: str = "scheduled",
) -> dict[str, Any]:
    """
    Orchestrated verification and audit of exchange trading regimes (24/7 vs 18h market close).
    Runs post-market close (18:15 ART / 21:15 UTC Mon-Fri) to detect any broker schedule migrations.
    """
    lock = _LOCKS["regimes"]
    if not lock.acquire(blocking=False):
        msg = "Regimes pipeline is already running. Skipping concurrent execution."
        logger.warning(msg)
        return {"status": "skipped", "message": msg}

    run = create_pipeline_run(
        pipeline_name="regimes",
        exchange="bingx",
        trigger_type=trigger_type,
    )
    start_time = time.time()

    try:
        from app.services.dividends.regime_service import get_bingx_contract_regimes
        logger.info("Pipeline: Auditing BingX contract trading regimes...")
        regimes_map = get_bingx_contract_regimes()
        count = len(regimes_map)

        finish_pipeline_run(
            run_id=run.id,
            status="success",
            records_inserted=count,
        )
        duration_s = round(time.time() - start_time, 2)
        logger.info(
            "Regimes pipeline completed successfully in %ss. Total contracts checked: %d",
            duration_s,
            count,
        )
        return {
            "status": "success",
            "run_id": run.id,
            "records_inserted": count,
            "duration_seconds": duration_s,
        }
    except Exception as exc:
        err_msg = str(exc)
        logger.exception("Error in regimes pipeline: %s", err_msg)
        finish_pipeline_run(
            run_id=run.id,
            status="failed",
            error_message=err_msg,
        )
        return {
            "status": "failed",
            "run_id": run.id,
            "error": err_msg,
        }
    finally:
        lock.release()


def get_pipeline_status() -> dict[str, Any]:
    """Get current health summary and recent runs."""
    return {
        "health": get_pipeline_health_summary(),
        "recent_runs": get_latest_pipeline_runs(limit=10),
    }
