from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.connection import engine
from app.models.watchlist import Watchlist, WatchlistItem
from app.schemas.watchlist import (
    WatchlistCreate,
    WatchlistResponse,
    WatchlistUpdate,
)


def _to_response(watchlist: Watchlist) -> WatchlistResponse:
    symbols = [item.symbol for item in watchlist.items]
    return WatchlistResponse(
        id=watchlist.id,
        name=watchlist.name,
        is_default=watchlist.is_default,
        color=watchlist.color,
        created_at=watchlist.created_at,
        updated_at=watchlist.updated_at,
        symbols=symbols,
        count=len(symbols),
    )


def ensure_default_watchlist(session: Session) -> Watchlist:
    """
    Ensure the default 'Favoritos' watchlist exists.
    """
    stmt = select(Watchlist).where(Watchlist.is_default.is_(True))
    default_wl = session.execute(stmt).scalar_one_or_none()
    if not default_wl:
        default_wl = Watchlist(
            name="Favoritos",
            is_default=True,
            color="#F59E0B",  # Amber/Star color
        )
        session.add(default_wl)
        session.commit()
        session.refresh(default_wl)
    return default_wl


def get_all_watchlists(session: Session | None = None) -> list[WatchlistResponse]:
    def _execute(db: Session) -> list[WatchlistResponse]:
        ensure_default_watchlist(db)
        stmt = select(Watchlist).order_by(Watchlist.is_default.desc(), Watchlist.id.asc())
        watchlists = list(db.execute(stmt).scalars().all())
        return [_to_response(wl) for wl in watchlists]

    if session:
        return _execute(session)
    with Session(engine) as db:
        return _execute(db)


def get_watchlist(watchlist_id: int, session: Session | None = None) -> WatchlistResponse | None:
    def _execute(db: Session) -> WatchlistResponse | None:
        stmt = select(Watchlist).where(Watchlist.id == watchlist_id)
        wl = db.execute(stmt).scalar_one_or_none()
        return _to_response(wl) if wl else None

    if session:
        return _execute(session)
    with Session(engine) as db:
        return _execute(db)


def create_watchlist(data: WatchlistCreate, session: Session | None = None) -> WatchlistResponse:
    def _execute(db: Session) -> WatchlistResponse:
        name = data.name.strip()
        # Check if name already exists
        existing = db.execute(select(Watchlist).where(func.lower(Watchlist.name) == func.lower(name))).scalar_one_or_none()
        if existing:
            raise ValueError(f"Ya existe una lista con el nombre '{name}'")

        wl = Watchlist(name=name, color=data.color)
        db.add(wl)
        db.flush()

        # Add initial symbols if provided
        seen = set()
        for idx, sym in enumerate(data.symbols):
            s = sym.strip().upper()
            if s and s not in seen:
                seen.add(s)
                item = WatchlistItem(watchlist_id=wl.id, symbol=s, position=idx)
                db.add(item)

        db.commit()
        db.refresh(wl)
        return _to_response(wl)

    if session:
        return _execute(session)
    with Session(engine) as db:
        return _execute(db)


def update_watchlist(watchlist_id: int, data: WatchlistUpdate, session: Session | None = None) -> WatchlistResponse:
    def _execute(db: Session) -> WatchlistResponse:
        wl = db.execute(select(Watchlist).where(Watchlist.id == watchlist_id)).scalar_one_or_none()
        if not wl:
            raise ValueError(f"Lista con ID {watchlist_id} no encontrada")

        if data.name is not None:
            new_name = data.name.strip()
            if not new_name:
                raise ValueError("El nombre no puede estar vacío")
            # Check duplicate name
            existing = db.execute(
                select(Watchlist).where(
                    func.lower(Watchlist.name) == func.lower(new_name),
                    Watchlist.id != watchlist_id,
                )
            ).scalar_one_or_none()
            if existing:
                raise ValueError(f"Ya existe otra lista con el nombre '{new_name}'")
            wl.name = new_name

        if data.color is not None:
            wl.color = data.color

        db.commit()
        db.refresh(wl)
        return _to_response(wl)

    if session:
        return _execute(session)
    with Session(engine) as db:
        return _execute(db)


def delete_watchlist(watchlist_id: int, session: Session | None = None) -> bool:
    def _execute(db: Session) -> bool:
        wl = db.execute(select(Watchlist).where(Watchlist.id == watchlist_id)).scalar_one_or_none()
        if not wl:
            raise ValueError(f"Lista con ID {watchlist_id} no encontrada")
        if wl.is_default:
            raise ValueError("No se puede eliminar la lista principal de Favoritos")

        db.delete(wl)
        db.commit()
        return True

    if session:
        return _execute(session)
    with Session(engine) as db:
        return _execute(db)


def add_symbol_to_watchlist(watchlist_id: int, symbol: str, session: Session | None = None) -> WatchlistResponse:
    def _execute(db: Session) -> WatchlistResponse:
        wl = db.execute(select(Watchlist).where(Watchlist.id == watchlist_id)).scalar_one_or_none()
        if not wl:
            raise ValueError(f"Lista con ID {watchlist_id} no encontrada")

        sym = symbol.strip().upper()
        # Check if already present
        existing = db.execute(
            select(WatchlistItem).where(
                WatchlistItem.watchlist_id == watchlist_id,
                WatchlistItem.symbol == sym,
            )
        ).scalar_one_or_none()

        if not existing:
            # Get max position
            max_pos = db.execute(
                select(func.coalesce(func.max(WatchlistItem.position), -1)).where(
                    WatchlistItem.watchlist_id == watchlist_id
                )
            ).scalar() or -1

            item = WatchlistItem(watchlist_id=watchlist_id, symbol=sym, position=max_pos + 1)
            db.add(item)
            db.commit()
            db.refresh(wl)

        return _to_response(wl)

    if session:
        return _execute(session)
    with Session(engine) as db:
        return _execute(db)


def add_symbols_batch(watchlist_id: int, symbols: list[str], session: Session | None = None) -> WatchlistResponse:
    def _execute(db: Session) -> WatchlistResponse:
        wl = db.execute(select(Watchlist).where(Watchlist.id == watchlist_id)).scalar_one_or_none()
        if not wl:
            raise ValueError(f"Lista con ID {watchlist_id} no encontrada")

        existing_symbols = {item.symbol for item in wl.items}
        max_pos = db.execute(
            select(func.coalesce(func.max(WatchlistItem.position), -1)).where(
                WatchlistItem.watchlist_id == watchlist_id
            )
        ).scalar() or -1

        added_any = False
        curr_pos = max_pos + 1
        for sym in symbols:
            s = sym.strip().upper()
            if s and s not in existing_symbols:
                existing_symbols.add(s)
                item = WatchlistItem(watchlist_id=watchlist_id, symbol=s, position=curr_pos)
                db.add(item)
                curr_pos += 1
                added_any = True

        if added_any:
            db.commit()
            db.refresh(wl)

        return _to_response(wl)

    if session:
        return _execute(session)
    with Session(engine) as db:
        return _execute(db)


def remove_symbol_from_watchlist(watchlist_id: int, symbol: str, session: Session | None = None) -> WatchlistResponse:
    def _execute(db: Session) -> WatchlistResponse:
        wl = db.execute(select(Watchlist).where(Watchlist.id == watchlist_id)).scalar_one_or_none()
        if not wl:
            raise ValueError(f"Lista con ID {watchlist_id} no encontrada")

        sym = symbol.strip().upper()
        item = db.execute(
            select(WatchlistItem).where(
                WatchlistItem.watchlist_id == watchlist_id,
                WatchlistItem.symbol == sym,
            )
        ).scalar_one_or_none()

        if item:
            db.delete(item)
            db.commit()
            db.refresh(wl)

        return _to_response(wl)

    if session:
        return _execute(session)
    with Session(engine) as db:
        return _execute(db)


def reorder_watchlist(watchlist_id: int, symbols: list[str], session: Session | None = None) -> WatchlistResponse:
    def _execute(db: Session) -> WatchlistResponse:
        wl = db.execute(select(Watchlist).where(Watchlist.id == watchlist_id)).scalar_one_or_none()
        if not wl:
            raise ValueError(f"Lista con ID {watchlist_id} no encontrada")

        items_map = {item.symbol: item for item in wl.items}
        for pos, sym in enumerate(symbols):
            s = sym.strip().upper()
            if s in items_map:
                items_map[s].position = pos

        db.commit()
        db.refresh(wl)
        return _to_response(wl)

    if session:
        return _execute(session)
    with Session(engine) as db:
        return _execute(db)
