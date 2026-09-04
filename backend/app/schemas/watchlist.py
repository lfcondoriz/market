from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field


class WatchlistItemResponse(BaseModel):
    symbol: str
    position: int
    added_at: datetime

    model_config = ConfigDict(from_attributes=True)


class WatchlistResponse(BaseModel):
    id: int
    name: str
    is_default: bool = False
    color: str | None = None
    created_at: datetime
    updated_at: datetime
    symbols: list[str] = Field(default_factory=list)
    count: int = 0

    model_config = ConfigDict(from_attributes=True)


class WatchlistCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    color: str | None = None
    symbols: list[str] = Field(default_factory=list)


class WatchlistUpdate(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=100)
    color: str | None = None


class WatchlistAddSymbol(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=50)


class WatchlistAddSymbolsBatch(BaseModel):
    symbols: list[str] = Field(..., min_length=1)


class WatchlistReorder(BaseModel):
    symbols: list[str] = Field(...)
