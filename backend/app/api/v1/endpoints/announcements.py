from typing import Any
from fastapi import APIRouter

from app.services.announcements_service import (
    get_delisting_announcements,
    sync_delisting_announcements,
)

router = APIRouter(prefix="/announcements", tags=["announcements"])


@router.get("/delistings")
def list_delisting_announcements(force_refresh: bool = False) -> dict[str, Any]:
    """
    Returns upcoming and recent exchange delisting notices (BingX & Bybit)
    with exact UTC close-only / delist schedules, live countdowns, and impacted dividends.
    """
    return get_delisting_announcements(force_refresh=force_refresh)


@router.post("/sync")
def refresh_delisting_announcements() -> dict[str, Any]:
    """
    Force an immediate fetch and DB update of exchange delisting announcements.
    """
    res = sync_delisting_announcements()
    return {"status": "ok", **res}
