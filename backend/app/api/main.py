import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.db.create_tables import ensure_tables_exist

logger = logging.getLogger(__name__)


async def _background_dividend_sync():
    """Periodically sync upcoming dividend announcements to keep calendar lag at zero."""
    await asyncio.sleep(5)  # Let application finish startup
    while True:
        try:
            from app.services.dividend_service import sync_upcoming_announcements
            logger.info("Running background sync of upcoming dividend announcements...")
            await asyncio.to_thread(sync_upcoming_announcements, months_ahead=3)
            logger.info("Background dividend sync completed.")
        except Exception as err:
            logger.warning("Background dividend sync error: %s", err)
        # Check every 4 hours
        await asyncio.sleep(14400)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Ensure database tables and indices exist on startup
    ensure_tables_exist()
    sync_task = asyncio.create_task(_background_dividend_sync())
    yield
    sync_task.cancel()
    try:
        await sync_task
    except asyncio.CancelledError:
        pass


app = FastAPI(
    title="Market Data Analytics API",
    description=(
        "REST API serving market instruments and historical funding rate "
        "analytics formatted for TradingView Lightweight Charts."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

# CORS Middleware to allow requests from React frontend (e.g. http://localhost:5173)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix="/api/v1")


@app.get("/", include_in_schema=False)
def root():
    return {
        "message": "Market Data Analytics API is running",
        "docs": "/docs",
        "health": "/api/v1/health",
    }
