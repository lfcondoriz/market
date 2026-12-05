from datetime import datetime, timezone
from typing import Any

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.db.connection import engine
from app.models.instrument import Instrument
from app.repositories.base_repository import generic_upsert


def upsert_instruments(
    values: list[dict[str, Any]],
    session: Session | None = None,
) -> int:
    return generic_upsert(
        model_class=Instrument,
        index_elements=["exchange", "category", "symbol"],
        values=values,
        session=session,
        exclude_on_update={
            "trading_regime",
            "previous_trading_regime",
            "regime_changed_at",
            "scheduled_delist_at",
            "close_only_at",
            "delist_notice_url",
        },
    )


def mark_missing_instruments_delisted(
    exchange: str,
    category: str,
    active_symbols: list[str],
    session: Session | None = None,
) -> int:
    """
    Soft-delete instruments omitted from an exchange's live API response.
    Dated futures past delivery_time are marked 'Closed'; perpetuals/spot are marked 'Delisted'
    with delisted_at preserved from initial removal.
    """
    if not active_symbols:
        return 0

    now = datetime.now(timezone.utc)

    def _execute(db: Session) -> int:
        res = db.execute(
            text(
                "UPDATE instruments "
                "SET status = CASE "
                "    WHEN delivery_time IS NOT NULL AND delivery_time <= :now THEN 'Closed' "
                "    ELSE 'Delisted' "
                "END, "
                "delisted_at = CASE "
                "    WHEN delivery_time IS NOT NULL AND delivery_time <= :now THEN delisted_at "
                "    ELSE COALESCE(delisted_at, :now) "
                "END "
                "WHERE exchange = :ex AND category = :cat "
                "AND status NOT IN ('Closed', 'Delisted', 'Settled') "
                "AND NOT (symbol = ANY(:syms));"
            ),
            {"ex": exchange, "cat": category, "syms": active_symbols, "now": now},
        )
        if session is None:
            db.commit()
        return res.rowcount or 0

    if session is not None:
        return _execute(session)

    with Session(engine) as database:
        return _execute(database)


def count_instruments(
    category: str,
    exchange: str = "bybit",
    session: Session | None = None,
) -> int:
    def _execute(db: Session) -> int:
        query = (
            select(func.count())
            .select_from(Instrument)
            .where(Instrument.category == category, Instrument.exchange == exchange)
        )
        return db.execute(query).scalar() or 0

    if session is not None:
        return _execute(session)

    with Session(engine) as database:
        return _execute(database)
