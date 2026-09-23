from datetime import datetime, timezone
import logging
from typing import Any
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.db.connection import engine
from app.models.pipeline_run import PipelineRun

logger = logging.getLogger(__name__)


def create_pipeline_run(
    pipeline_name: str,
    exchange: str = "all",
    trigger_type: str = "scheduled",
) -> PipelineRun:
    """Create a new pending/running pipeline execution log entry."""
    with Session(engine) as session:
        run = PipelineRun(
            pipeline_name=pipeline_name,
            exchange=exchange,
            status="running",
            trigger_type=trigger_type,
            started_at=datetime.now(timezone.utc),
        )
        session.add(run)
        session.commit()
        session.refresh(run)
        return run


def finish_pipeline_run(
    run_id: int,
    status: str,  # "success" or "failed"
    records_inserted: int = 0,
    error_message: str | None = None,
) -> PipelineRun | None:
    """Mark a pipeline run as finished with duration and result."""
    with Session(engine) as session:
        run = session.get(PipelineRun, run_id)
        if not run:
            return None

        finished_at = datetime.now(timezone.utc)
        run.finished_at = finished_at
        run.status = status
        run.records_inserted = records_inserted
        run.error_message = error_message

        if run.started_at:
            delta = finished_at - run.started_at
            run.duration_ms = int(delta.total_seconds() * 1000)

        session.commit()
        session.refresh(run)
        return run


def get_latest_pipeline_runs(limit: int = 20) -> list[dict[str, Any]]:
    """Retrieve recent pipeline execution history."""
    with Session(engine) as session:
        stmt = select(PipelineRun).order_by(desc(PipelineRun.started_at)).limit(limit)
        runs = session.execute(stmt).scalars().all()
        return [
            {
                "id": r.id,
                "pipeline_name": r.pipeline_name,
                "exchange": r.exchange,
                "status": r.status,
                "trigger_type": r.trigger_type,
                "records_inserted": r.records_inserted,
                "duration_ms": r.duration_ms,
                "started_at": r.started_at.isoformat() if r.started_at else None,
                "finished_at": r.finished_at.isoformat() if r.finished_at else None,
                "error_message": r.error_message,
            }
            for r in runs
        ]


def get_pipeline_health_summary() -> dict[str, Any]:
    """
    Returns an aggregated summary of the last execution for each pipeline and exchange.
    Useful for healthcheck badges and frontend status indicators.
    """
    with Session(engine) as session:
        stmt = select(PipelineRun).order_by(desc(PipelineRun.started_at)).limit(100)
        runs = session.execute(stmt).scalars().all()

        latest_map: dict[str, dict[str, Any]] = {}
        for r in runs:
            key = f"{r.pipeline_name}:{r.exchange}"
            if key not in latest_map:
                latest_map[key] = {
                    "pipeline_name": r.pipeline_name,
                    "exchange": r.exchange,
                    "last_status": r.status,
                    "last_run_at": r.started_at.isoformat() if r.started_at else None,
                    "duration_ms": r.duration_ms,
                    "records_inserted": r.records_inserted,
                    "error_message": r.error_message,
                }

        return latest_map
