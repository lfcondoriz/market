from datetime import datetime

from fastapi import APIRouter, Query

from app.schemas.funding_rate import (
    FundingArbitrageResponse,
    FundingRateHistoryResponse,
    MarketSummaryResponse,
)
from app.services import funding_rate_service

router = APIRouter()


@router.get("/summary", response_model=MarketSummaryResponse)
def get_market_summary(
    category: str = Query("linear", description="Instrument category (default linear)"),
    exchange: str = Query("all", description="Exchange filter: 'all', 'bybit', 'bingx', 'binance', 'hyperliquid'"),
    limit: int = Query(10, ge=1, le=50, description="Top items limit"),
):
    """
    Get current market summary including top positive/negative funding rates and estimated APR.
    Supports exchange filtering: 'all', 'bybit', 'bingx', 'binance', 'hyperliquid'.
    """
    return funding_rate_service.get_market_summary(
        category=category,
        exchange=exchange,
        top_limit=limit,
    )


@router.post("/summary/refresh")
def refresh_market_summary(
    category: str = Query("linear", description="Instrument category"),
    exchange: str = Query("bybit", description="Exchange to recompute: 'bybit', 'bingx', 'binance', 'hyperliquid', or 'all'"),
):
    """
    Manually trigger recomputation and storage of historical funding metrics in PostgreSQL.
    """
    count = funding_rate_service.refresh_funding_metrics_summary(category=category, exchange=exchange)
    return {"status": "success", "category": category, "exchange": exchange, "updated_symbols": count}


@router.get("/arbitrage/spread", response_model=FundingArbitrageResponse)
def get_funding_arbitrage(
    symbol: str = Query("BTC", description="Base asset or symbol to compare (e.g. BTC, ETH, SOL)"),
    category: str = Query("linear", description="Instrument category"),
    days: int = Query(90, ge=1, le=365, description="Days of historical spread to calculate"),
):
    """
    Compare funding rates between Bybit and BingX for a given base asset.
    Returns live spread APR and time-aligned historical spread points.
    """
    return funding_rate_service.get_cross_exchange_arbitrage(
        base_asset=symbol,
        category=category,
        days=days,
    )


@router.get("/{symbol}", response_model=FundingRateHistoryResponse)
def get_symbol_funding_history(
    symbol: str,
    category: str = Query("linear", description="Instrument category"),
    exchange: str = Query("bybit", description="Exchange: 'bybit', 'bingx', 'binance', or 'hyperliquid'"),
    start_time: datetime | None = Query(None, description="Start datetime filter (ISO 8601)"),
    end_time: datetime | None = Query(None, description="End datetime filter (ISO 8601)"),
    limit: int = Query(10000, ge=1, le=50000, description="Maximum number of historical points"),
):
    """
    Get historical funding rates for a specific symbol formatted for TradingView Lightweight Charts.
    """
    return funding_rate_service.get_funding_rate_history(
        category=category,
        symbol=symbol.strip().upper(),
        exchange=exchange,
        start_time=start_time,
        end_time=end_time,
        limit=limit,
    )
