import calendar
from datetime import date, datetime, timedelta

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
    only_bybit: bool = Query(False, description="Show only instruments tradable on Bybit (deprecated, use exchange)"),
    exchange: str | None = Query("all", description="Filter by exchange: 'all', 'bybit', 'bingx'"),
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
        exchange=exchange,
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


@router.post("/sync-all-history")
def sync_all_history(workers: int = Query(8, ge=1, le=16)):
    """
    Trigger full historical dividend ingestion for all Bybit stocks and ETFs.
    """
    try:
        return dividend_service.sync_all_bybit_history(max_workers=workers)
    except Exception as err:
        raise HTTPException(status_code=500, detail=f"Failed to sync history: {err}")


@router.post("/sync-upcoming")
def sync_upcoming(months_ahead: int = Query(3, ge=1, le=12)):
    """
    Sync upcoming dividend announcements for the next N months.
    """
    try:
        return dividend_service.sync_upcoming_announcements(months_ahead=months_ahead)
    except Exception as err:
        raise HTTPException(status_code=500, detail=f"Failed to sync upcoming: {err}")


@router.post("/clean-invalid")
def clean_invalid():
    """
    Purge any non-equity (e.g. commodities like BZUSDT) from the bybit_symbol field in dividends.
    """
    try:
        cleaned = dividend_service.clean_invalid_dividend_mappings()
        return {"status": "success", "cleaned_records": cleaned}
    except Exception as err:
        raise HTTPException(status_code=500, detail=f"Failed to clean invalid records: {err}")


@router.post("/sync-all-bingx-history")
def sync_all_bingx_history(workers: int = Query(8, ge=1, le=16)):
    """
    Trigger full historical dividend ingestion for all BingX stocks and ETFs.
    """
    try:
        return dividend_service.sync_all_bingx_history(max_workers=workers)
    except Exception as err:
        raise HTTPException(status_code=500, detail=f"Failed to sync BingX history: {err}")


@router.post("/link-bingx")
def link_bingx():
    """
    Link existing dividend records to BingX contract symbols.
    """
    try:
        linked = dividend_service.link_existing_dividends_to_bingx()
        return {"status": "success", "linked_records": linked}
    except Exception as err:
        raise HTTPException(status_code=500, detail=f"Failed to link BingX records: {err}")


@router.post("/sync-quantfury")
def sync_quantfury(
    month: str | None = Query(None, description="Month to sync in YYYY-MM format (e.g. 2026-09)"),
    start_date: date | None = Query(None, description="Start date"),
    end_date: date | None = Query(None, description="End date"),
):
    """
    Sync declared dividends from Quantfury (stocks and ETFs) into PostgreSQL.
    """
    from app.db.connection import engine
    from sqlalchemy.orm import Session

    if month:
        parts = month.split("-")
        year = int(parts[0])
        m = int(parts[1])
        num_days = calendar.monthrange(year, m)[1]
        s_date = date(year, m, 1)
        e_date = date(year, m, num_days)
    elif start_date and end_date:
        s_date = start_date
        e_date = end_date
    else:
        today = datetime.utcnow().date()
        s_date = date(today.year, today.month, 1)
        e_date = date(today.year, today.month, calendar.monthrange(today.year, today.month)[1])

    try:
        with Session(engine) as session:
            saved = dividend_service.sync_quantfury_dividends_for_range(session, s_date, e_date)
            return {
                "status": "success",
                "start_date": str(s_date),
                "end_date": str(e_date),
                "events_saved": saved,
            }
    except Exception as err:
        raise HTTPException(status_code=500, detail=f"Failed to sync Quantfury dividends: {err}")


@router.get("/quantfury/economic-calendar")
def get_quantfury_economic_calendar():
    """
    Retrieve global macroeconomic indicators and central bank events from Quantfury.
    """
    try:
        items = dividend_service.fetch_quantfury_economic_calendar()
        return {"status": "success", "count": len(items), "data": items}
    except Exception as err:
        raise HTTPException(status_code=500, detail=f"Failed to fetch economic calendar: {err}")


@router.get("/quantfury/earnings-calendar")
def get_quantfury_earnings_calendar(
    from_date: date | None = Query(None),
    to_date: date | None = Query(None),
):
    """
    Retrieve upcoming corporate earnings and consensus EPS estimates from Quantfury.
    """
    today = datetime.utcnow().date()
    s_date = from_date or today
    e_date = to_date or (s_date + timedelta(days=30))

    try:
        items = dividend_service.fetch_quantfury_earnings_calendar(s_date, e_date)
        return {"status": "success", "count": len(items), "data": items}
    except Exception as err:
        raise HTTPException(status_code=500, detail=f"Failed to fetch earnings calendar: {err}")


@router.get("/quantfury/symbol/{symbol}")
def get_quantfury_symbol_insight(symbol: str):
    """
    Retrieve Quantfury's direct dividend insight for a specific ticker (e.g. VGK, AAPL, SPY).
    """
    try:
        clean_sym = symbol.upper().replace("USDT", "").strip()
        data = dividend_service.fetch_quantfury_single_dividend(clean_sym)
        return {"status": "success", "symbol": clean_sym, "data": data}
    except Exception as err:
        raise HTTPException(status_code=500, detail=f"Failed to fetch symbol insight for {symbol}: {err}")



