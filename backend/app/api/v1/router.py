from fastapi import APIRouter

from app.api.v1.endpoints import (
    announcements,
    arbitrage,
    backtest,
    dividends,
    funding_rates,
    health,
    instruments,
    klines,
    sync,
    watchlists,
)

api_router = APIRouter()

api_router.include_router(health.router, prefix="/health", tags=["Health"])
api_router.include_router(sync.router, tags=["Sync Pipelines"])
api_router.include_router(announcements.router, tags=["Announcements"])
api_router.include_router(instruments.router, prefix="/instruments", tags=["Instruments"])
api_router.include_router(funding_rates.router, prefix="/funding-rates", tags=["Funding Rates"])
api_router.include_router(klines.router, prefix="/klines", tags=["Klines"])
api_router.include_router(watchlists.router, prefix="/watchlists", tags=["Watchlists"])
api_router.include_router(dividends.router, prefix="/dividends", tags=["Dividends"])
api_router.include_router(backtest.router, prefix="/backtest", tags=["Backtesting"])
api_router.include_router(arbitrage.router, tags=["Arbitrage"])

