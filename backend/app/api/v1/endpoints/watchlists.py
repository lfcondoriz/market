from fastapi import APIRouter, HTTPException, status

from app.schemas.watchlist import (
    WatchlistAddSymbol,
    WatchlistAddSymbolsBatch,
    WatchlistCreate,
    WatchlistReorder,
    WatchlistResponse,
    WatchlistUpdate,
)
from app.services import watchlist_service

router = APIRouter()


@router.get("", response_model=list[WatchlistResponse])
def get_all_watchlists():
    """
    Get all custom watchlists with their symbols.
    """
    return watchlist_service.get_all_watchlists()


@router.post("", response_model=WatchlistResponse, status_code=status.HTTP_201_CREATED)
def create_watchlist(data: WatchlistCreate):
    """
    Create a new custom watchlist.
    """
    try:
        return watchlist_service.create_watchlist(data)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.get("/{watchlist_id}", response_model=WatchlistResponse)
def get_watchlist(watchlist_id: int):
    """
    Get details of a specific watchlist by ID.
    """
    wl = watchlist_service.get_watchlist(watchlist_id)
    if not wl:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lista no encontrada")
    return wl


@router.put("/{watchlist_id}", response_model=WatchlistResponse)
def update_watchlist(watchlist_id: int, data: WatchlistUpdate):
    """
    Update a watchlist's name or color.
    """
    try:
        return watchlist_service.update_watchlist(watchlist_id, data)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.delete("/{watchlist_id}")
def delete_watchlist(watchlist_id: int):
    """
    Delete a custom watchlist. The default 'Favoritos' list cannot be deleted.
    """
    try:
        watchlist_service.delete_watchlist(watchlist_id)
        return {"success": True, "message": "Lista eliminada exitosamente"}
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post("/{watchlist_id}/symbols", response_model=WatchlistResponse)
def add_symbol_to_watchlist(watchlist_id: int, data: WatchlistAddSymbol):
    """
    Add a single symbol to a watchlist.
    """
    try:
        return watchlist_service.add_symbol_to_watchlist(watchlist_id, data.symbol)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post("/{watchlist_id}/symbols/batch", response_model=WatchlistResponse)
def add_symbols_batch(watchlist_id: int, data: WatchlistAddSymbolsBatch):
    """
    Add multiple symbols in batch to a watchlist (e.g. from pasted text or import).
    """
    try:
        return watchlist_service.add_symbols_batch(watchlist_id, data.symbols)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.delete("/{watchlist_id}/symbols/{symbol}", response_model=WatchlistResponse)
def remove_symbol_from_watchlist(watchlist_id: int, symbol: str):
    """
    Remove a symbol from a watchlist.
    """
    try:
        return watchlist_service.remove_symbol_from_watchlist(watchlist_id, symbol)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.put("/{watchlist_id}/reorder", response_model=WatchlistResponse)
def reorder_watchlist_symbols(watchlist_id: int, data: WatchlistReorder):
    """
    Reorder symbols within a watchlist.
    """
    try:
        return watchlist_service.reorder_watchlist(watchlist_id, data.symbols)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
