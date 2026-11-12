import logging
from typing import Any, Literal
from fastapi import APIRouter, BackgroundTasks, HTTPException
from pydantic import BaseModel, Field

from app.scheduler import get_scheduler_info
from app.services.pipeline_service import (
    get_pipeline_status,
    run_dividends_pipeline,
    run_funding_pipeline,
    run_instruments_pipeline,
    run_regimes_pipeline,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/sync", tags=["sync"])


class TriggerSyncRequest(BaseModel):
    pipeline: Literal["funding", "instruments", "dividends", "regimes"] = Field(
        default="funding",
        description="Target pipeline to execute.",
    )
    exchange: Literal["all", "bybit", "bingx", "binance", "hyperliquid"] = Field(
        default="all",
        description="Exchange to sync (bybit, bingx, binance, hyperliquid, or all).",
    )


@router.get("/status")
def get_sync_status() -> dict[str, Any]:
    """
    Returns pipeline health summary, scheduler status, registered jobs,
    next run times, and recent execution audit logs.
    """
    scheduler_info = get_scheduler_info()
    pipeline_status = get_pipeline_status()

    return {
        "scheduler": scheduler_info,
        "health": pipeline_status["health"],
        "recent_runs": pipeline_status["recent_runs"],
    }


def _execute_sync_task(pipeline: str, exchange: str) -> None:
    """Helper executed in background thread pool."""
    logger.info("Manual sync triggered via API: pipeline=%s exchange=%s", pipeline, exchange)
    if pipeline == "funding":
        run_funding_pipeline(exchange=exchange, trigger_type="manual")
    elif pipeline == "instruments":
        run_instruments_pipeline(exchange=exchange, trigger_type="manual")
    elif pipeline == "dividends":
        run_dividends_pipeline(trigger_type="manual")
    elif pipeline == "regimes":
        run_regimes_pipeline(trigger_type="manual")


@router.post("/trigger")
def trigger_sync(
    request: TriggerSyncRequest,
    background_tasks: BackgroundTasks,
) -> dict[str, Any]:
    """
    Trigger an on-demand synchronization in the background.
    Returns immediately while the task runs asynchronously with lock protection.
    """
    background_tasks.add_task(
        _execute_sync_task,
        pipeline=request.pipeline,
        exchange=request.exchange,
    )

    return {
        "status": "queued",
        "pipeline": request.pipeline,
        "exchange": request.exchange,
        "message": f"Pipeline '{request.pipeline}' for exchange '{request.exchange}' has been queued in background.",
    }
