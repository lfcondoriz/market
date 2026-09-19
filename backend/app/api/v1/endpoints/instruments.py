from fastapi import APIRouter, HTTPException, Query

from app.schemas.instrument import InstrumentResponse, PaginatedResponse
from app.services import instrument_service

router = APIRouter()


@router.get("", response_model=PaginatedResponse[InstrumentResponse])
def list_instruments(
    category: str = Query("linear", description="Instrument category (e.g. linear, spot)"),
    exchange: str | None = Query(None, description="Filter by exchange ('bybit', 'bingx', or omit for all)"),
    symbol_type: str | None = Query(None, description="Filter by symbol type (e.g. stock, innovation)"),
    search: str | None = Query(None, description="Search term for symbol or base coin"),
    page: int = Query(1, ge=1, description="Page number"),
    limit: int = Query(50, ge=1, le=5000, description="Items per page"),
):
    """
    Get a paginated list of market instruments with optional filtering by exchange, type or search term.
    """
    return instrument_service.get_paginated_instruments(
        category=category,
        exchange=exchange,
        symbol_type=symbol_type,
        search=search,
        page=page,
        limit=limit,
    )


@router.get("/{symbol}", response_model=InstrumentResponse)
def get_instrument_detail(
    symbol: str,
    category: str = Query("linear", description="Instrument category"),
    exchange: str | None = Query(None, description="Exchange ('bybit' or 'bingx')"),
):
    """
    Get detailed specification of a specific instrument symbol.
    """
    clean_sym = symbol.strip().upper()
    effective_exchange = exchange or ("bingx" if "-" in clean_sym else None)
    instrument = instrument_service.get_instrument_by_symbol(
        category=category,
        symbol=clean_sym,
        exchange=effective_exchange,
    )
    if not instrument:
        raise HTTPException(
            status_code=404,
            detail=f"Instrument '{symbol}' not found in category '{category}'",
        )
    return instrument
