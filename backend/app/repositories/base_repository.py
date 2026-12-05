import logging
from typing import Any, Type

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.db.connection import engine
from app.models.base import Base

logger = logging.getLogger(__name__)

DEFAULT_UPSERT_CHUNK_SIZE = 2000


def generic_upsert(
    model_class: Type[Base],
    index_elements: list[str],
    values: list[dict[str, Any]],
    session: Session | None = None,
    chunk_size: int = DEFAULT_UPSERT_CHUNK_SIZE,
    exclude_on_update: set[str] | None = None,
) -> int:
    """
    Perform a PostgreSQL ON CONFLICT DO UPDATE (upsert) for any SQLAlchemy model,
    chunking large payloads to avoid exceeding PostgreSQL parameter limits (65535).
    """
    if not values:
        return 0

    skip_update_cols = set(index_elements) | (exclude_on_update or set())

    def _execute(db: Session) -> int:
        total_processed = 0

        for i in range(0, len(values), chunk_size):
            chunk = values[i : i + chunk_size]

            statement = insert(model_class).values(chunk)
            excluded = statement.excluded

            update_columns = {
                column.name: getattr(excluded, column.name)
                for column in model_class.__table__.columns
                if column.name not in skip_update_cols
            }

            statement = statement.on_conflict_do_update(
                index_elements=index_elements,
                set_=update_columns,
            )

            db.execute(statement)
            total_processed += len(chunk)

        if session is None:
            db.commit()

        return total_processed

    if session is not None:
        return _execute(session)

    with Session(engine) as database:
        return _execute(database)
