import logging
from fastapi import APIRouter, HTTPException, status

from app.schemas.backtest import GridBacktestRequest, GridBacktestResponse
from app.services.grid_backtest_service import execute_grid_simulation

logger = logging.getLogger(__name__)

router = APIRouter()


@router.post("/grid", response_model=GridBacktestResponse)
def run_grid_backtest(request: GridBacktestRequest) -> GridBacktestResponse:
    """
    Execute high-speed Grid Trading Strategy backtesting over historical klines.
    """
    if request.min_price >= request.max_price:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El precio mínimo debe ser estrictamente inferior al precio máximo de la grilla.",
        )

    if request.grid_levels < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El número de niveles de grilla debe ser de al menos 2.",
        )

    try:
        return execute_grid_simulation(request)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )
    except Exception as exc:
        logger.error("Error running grid backtest: %s", exc, exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error en simulación de grilla: {exc}",
        )
