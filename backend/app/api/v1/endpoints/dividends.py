import calendar
from datetime import date, datetime

from fastapi import APIRouter, HTTPException, Query

from app.schemas.dividend import (
    DividendCalendarResponse,
    DividendHistoryResponse,
    DividendSyncResponse,
)
from app.services import dividend_service

router = APIRouter()


@router.get("/calendar", response_model=DividendCalendarResponse)
def get_dividend_calendar(
    month: str | None = Query(None, description="Month filter in YYYY-MM format (e.g. 2026-09)"),
    start_date: date | None = Query(None, description="Custom start date filter"),
    end_date: date | None = Query(None, description="Custom end date filter"),
    only_bybit: bool = Query(False, description="Show only instruments tradable on Bybit"),
    asset_type: str | None = Query(None, description="Filter by asset type (stock, etf, all)"),
    search: str | None = Query(None, description="Search query for ticker or company name"),
):
    """
    Retrieve dividend calendar events for a specific month or date range,
    compatible with Thinkorswim (Schwab) Calendar View.
    """
    if month:
        try:
            parts = month.split("-")
            year = int(parts[0])
            m = int(parts[1])
            num_days = calendar.monthrange(year, m)[1]
            start_date = date(year, m, 1)
            end_date = date(year, m, num_days)
        except Exception:
            raise HTTPException(status_code=400, detail="Invalid month format, expected YYYY-MM (e.g. 2026-09)")
    elif not start_date or not end_date:
        # Default to current month
        today = datetime.utcnow().date()
        year = today.year
        m = today.month
        num_days = calendar.monthrange(year, m)[1]
        start_date = date(year, m, 1)
        end_date = date(year, m, num_days)

    return dividend_service.get_calendar_events(
        start_date=start_date,
        end_date=end_date,
        only_bybit=only_bybit,
        asset_type=asset_type,
        search=search,
    )


@router.get("/history/{symbol}", response_model=DividendHistoryResponse)
def get_symbol_dividend_history(symbol: str):
    """
    Get comprehensive historical dividend payments and yield metrics for a specific asset.
    """
    try:
        return dividend_service.get_symbol_history(symbol=symbol)
    except Exception as err:
        raise HTTPException(status_code=500, detail=f"Error retrieving dividend history for '{symbol}': {err}")


@router.post("/sync", response_model=DividendSyncResponse)
def sync_dividends(
    month: str = Query(..., description="Target month to sync in YYYY-MM format (e.g. 2026-09)")
):
    """
    Manually trigger synchronization of dividend events from Nasdaq for a given month.
    """
    try:
        parts = month.split("-")
        year = int(parts[0])
        m = int(parts[1])
        num_days = calendar.monthrange(year, m)[1]
        start_date = date(year, m, 1)
        end_date = date(year, m, num_days)

        synced_days, saved_count = dividend_service.sync_month_dividends(year, m)

        return DividendSyncResponse(
            status="success",
            month=month,
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            synced_days=synced_days,
            total_events_saved=saved_count,
        )
    except Exception as err:
        raise HTTPException(status_code=500, detail=f"Failed to sync dividends for month '{month}': {err}")
