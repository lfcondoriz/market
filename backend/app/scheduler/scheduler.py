import logging
from typing import Any
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.interval import IntervalTrigger

from app.services.pipeline_service import (
    run_dividends_pipeline,
    run_funding_pipeline,
    run_instruments_pipeline,
    run_regimes_pipeline,
)

logger = logging.getLogger(__name__)

_scheduler: BackgroundScheduler | None = None


def get_scheduler() -> BackgroundScheduler:
    """Get or create singleton BackgroundScheduler instance."""
    global _scheduler
    if _scheduler is None:
        _scheduler = BackgroundScheduler(
            timezone="UTC",
            job_defaults={
                "coalesce": True,            # Coalesce missed jobs into a single run
                "max_instances": 1,          # Prevent overlapping runs of the same job
                "misfire_grace_time": 300,   # 5-minute grace period
            },
        )
    return _scheduler


def start_scheduler() -> None:
    """Register cron jobs and start the background scheduler."""
    sched = get_scheduler()
    if sched.running:
        logger.info("Scheduler is already running.")
        return

    # Job 1: Main 8h Funding Settlements Sync (00:02, 08:02, 16:02 UTC)
    sched.add_job(
        func=run_funding_pipeline,
        kwargs={"exchange": "all", "trigger_type": "scheduled"},
        trigger=CronTrigger(hour="0,8,16", minute="2", timezone="UTC"),
        id="funding_settlement_sync",
        name="Funding Settlement Sync (00:02, 08:02, 16:02 UTC)",
        replace_existing=True,
    )

    # Job 2: Hourly Incremental Sweep (checks for 1h/4h funding cycles + metric sync)
    sched.add_job(
        func=run_funding_pipeline,
        kwargs={"exchange": "all", "trigger_type": "scheduled"},
        trigger=CronTrigger(minute="5", timezone="UTC"),
        id="funding_hourly_sweep",
        name="Funding Hourly Incremental Sweep",
        replace_existing=True,
    )

    # Job 3: Twice-Daily Catalog & Instrument Specs Sync (00:05 and 14:05 UTC)
    sched.add_job(
        func=run_instruments_pipeline,
        kwargs={"exchange": "all", "trigger_type": "scheduled"},
        trigger=CronTrigger(hour="0,14", minute="5", timezone="UTC"),
        id="catalog_daily_sync",
        name="Instruments Catalog Sync (00:05 & 14:05 UTC)",
        replace_existing=True,
    )

    # Job 4: Upcoming Dividends Declarations (every 4 hours)
    sched.add_job(
        func=run_dividends_pipeline,
        kwargs={"trigger_type": "scheduled"},
        trigger=IntervalTrigger(hours=4, timezone="UTC"),
        id="dividends_declarations_sync",
        name="Dividends Declarations Sync (every 4h)",
        replace_existing=True,
    )

    # Job 5: Daily BingX Contract Regimes Audit (18:15 ART / 21:15 UTC Mon-Fri)
    # Audits all BingX equity contracts right after Wall Street close (18:00 ART)
    # to detect and persist any schedule regime migrations (18h close -> 24/7).
    sched.add_job(
        func=run_regimes_pipeline,
        kwargs={"trigger_type": "scheduled"},
        trigger=CronTrigger(day_of_week="mon-fri", hour="21", minute="15", timezone="UTC"),
        id="bingx_regimes_daily_audit",
        name="Daily BingX Trading Regimes Audit (18:15 ART / 21:15 UTC Mon-Fri)",
        replace_existing=True,
    )

    # Job 6: Exchange Delisting Announcements Monitor (every 30 minutes)
    # Detects official BingX & Bybit delisting notices hours/days in advance.
    from app.services.announcements_service import sync_delisting_announcements
    sched.add_job(
        func=sync_delisting_announcements,
        trigger=IntervalTrigger(minutes=30, timezone="UTC"),
        id="delisting_announcements_monitor",
        name="Exchange Delisting Announcements Monitor (every 30m)",
        replace_existing=True,
    )

    sched.start()
    logger.info("Automated Background Scheduler started successfully with %d jobs.", len(sched.get_jobs()))


def shutdown_scheduler() -> None:
    """Gracefully shutdown the background scheduler."""
    global _scheduler
    if _scheduler and _scheduler.running:
        logger.info("Shutting down background scheduler...")
        _scheduler.shutdown(wait=False)
        _scheduler = None
        logger.info("Background scheduler stopped.")


def get_scheduler_info() -> dict[str, Any]:
    """Retrieve scheduler state and next run times for all registered jobs."""
    sched = get_scheduler()
    jobs_info = []
    for job in sched.get_jobs():
        jobs_info.append({
            "id": job.id,
            "name": job.name,
            "next_run_time": job.next_run_time.isoformat() if job.next_run_time else None,
            "trigger": str(job.trigger),
        })

    return {
        "running": sched.running,
        "timezone": "UTC",
        "jobs_count": len(jobs_info),
        "jobs": jobs_info,
    }
