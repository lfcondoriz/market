from fastapi import APIRouter, Query

from app.schemas.arbitrage import ArbitrageResponse
from app.services.arbitrage_service import get_poc_arbitrage_data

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
