import pytest
from app.scheduler.scheduler import get_scheduler, get_scheduler_info, start_scheduler, shutdown_scheduler


def test_scheduler_jobs_registration():
    start_scheduler()
    info = get_scheduler_info()
    assert info["running"] is True
    assert info["jobs_count"] >= 6

    job_ids = {j["id"] for j in info["jobs"]}
    assert "funding_settlement_sync" in job_ids
    assert "funding_hourly_sweep" in job_ids
    assert "catalog_daily_sync" in job_ids
    assert "dividends_declarations_sync" in job_ids
    assert "bingx_regimes_daily_audit" in job_ids
    assert "delisting_announcements_monitor" in job_ids

    # Find the bingx_regimes_daily_audit job and inspect trigger
    regimes_job = next(j for j in info["jobs"] if j["id"] == "bingx_regimes_daily_audit")
    assert "21" in regimes_job["trigger"]
    assert "15" in regimes_job["trigger"]
    assert "mon-fri" in regimes_job["trigger"]
