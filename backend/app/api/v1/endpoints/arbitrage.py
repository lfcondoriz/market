from typing import Literal
from fastapi import APIRouter, Query

from app.schemas.arbitrage import ArbitrageResponse
from app.schemas.cross_arbitrage import CrossArbitrageResponse
from app.services.arbitrage_service import get_poc_arbitrage_data
from app.services.cross_arbitrage_service import get_cross_exchange_arbitrage_data

router = APIRouter(prefix="/arbitrage", tags=["arbitrage"])


@router.get("/poc", response_model=ArbitrageResponse)
def get_arbitrage_poc(
    capital: float = Query(10000.0, description="Total simulated capital allocation in USD", ge=10.0),
    referral_discount_pct: float = Query(45.0, description="Referral cashback discount % (e.g. 45.0)", ge=0.0, le=100.0),
    category: str = Query("all", description="Asset category: all | crypto | stocks | etfs"),
):
    """
    Get live delta-neutral arbitrage opportunity metrics between Quantfury and Bybit/BingX
    across mapped catalog pairs (Crypto, Stocks, ETFs).
    """
    return get_poc_arbitrage_data(
        capital_usd=capital,
        referral_discount_pct=referral_discount_pct,
        category=category,
    )


@router.get("/cross-exchange", response_model=CrossArbitrageResponse)
def get_cross_exchange_arbitrage(
    capital: float = Query(10000.0, description="Total simulated capital allocation across both legs in USD", ge=10.0),
    leverage: int = Query(1, description="Simulated leverage per leg (1x to 10x)", ge=1, le=10),
    mode: Literal["market", "limit"] = Query("market", description="Order execution mode: market (taker) | limit (maker)"),
    exchange_pair: str = Query("best_global", description="Exchange pair slug, e.g. best_global | bybit_bingx | qf_bybit | bybit_hyperliquid | etc."),
    excluded_exchanges: str = Query("", description="Comma-separated exchanges to exclude, e.g. 'quantfury,binance'"),
    category: str = Query("all", description="Asset category: all | crypto | stocks | etfs"),
    referral_discount_pct: float = Query(45.0, description="Referral cashback discount % on fees (e.g. 45.0)", ge=0.0, le=100.0),
    min_apr: float = Query(0.0, description="Minimum annualized funding spread %"),
    force_refresh: bool = Query(False, description="Bypass in-memory snapshot cache and fetch fresh live data"),
):
    """
    Get live delta-neutral cross-exchange arbitrage opportunities comparing any pair of exchanges:
    Quantfury, Bybit, BingX, Hyperliquid, Binance.
    Supports Market (Taker) vs Limit (Maker) modes, custom capital, leverage scaling, and exclusion filters.
    """
    return get_cross_exchange_arbitrage_data(
        capital_usd=capital,
        leverage=leverage,
        execution_mode=mode,
        exchange_pair=exchange_pair,
        excluded_exchanges_str=excluded_exchanges,
        category=category,
        referral_discount_pct=referral_discount_pct,
        min_apr=min_apr,
        force_refresh=force_refresh,
    )

