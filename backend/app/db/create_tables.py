import logging

from sqlalchemy import text

from app.db.connection import engine
from app.models.base import Base
from app.models.dividend import Dividend  # noqa: F401
from app.models.funding_metric_summary import FundingMetricSummary  # noqa: F401
from app.models.funding_rate import FundingRate  # noqa: F401
from app.models.instrument import Instrument  # noqa: F401
from app.models.kline import Kline  # noqa: F401
from app.models.watchlist import Watchlist, WatchlistItem  # noqa: F401

logger = logging.getLogger(__name__)


def ensure_tables_exist() -> None:
    """
    Ensure that all declared SQLAlchemy tables and indices exist in the database.
    """
    Base.metadata.create_all(bind=engine, checkfirst=True)
    with engine.connect() as conn:
        conn.execute(
            text(
                "ALTER TABLE dividends ADD COLUMN IF NOT EXISTS bingx_symbol VARCHAR(60);"
                "CREATE INDEX IF NOT EXISTS ix_dividends_bingx_symbol ON dividends (bingx_symbol);"
                "ALTER TABLE funding_rates ADD COLUMN IF NOT EXISTS exchange VARCHAR(20) NOT NULL DEFAULT 'bybit';"
                "ALTER TABLE instruments ADD COLUMN IF NOT EXISTS exchange VARCHAR(20) NOT NULL DEFAULT 'bybit';"
                "ALTER TABLE funding_metrics_summary ADD COLUMN IF NOT EXISTS exchange VARCHAR(20) NOT NULL DEFAULT 'bybit';"
                "ALTER TABLE klines ADD COLUMN IF NOT EXISTS exchange VARCHAR(20) NOT NULL DEFAULT 'bybit';"
                "CREATE INDEX IF NOT EXISTS idx_funding_rates_lookup ON funding_rates (exchange, symbol, funding_rate_timestamp DESC);"
                "CREATE INDEX IF NOT EXISTS idx_instruments_lookup ON instruments (exchange, symbol);"
                "CREATE INDEX IF NOT EXISTS idx_funding_metrics_exchange ON funding_metrics_summary (exchange);"
            )
        )
        conn.commit()
    logger.info("Database schema check finished")


def create_tables() -> None:
    ensure_tables_exist()


if __name__ == "__main__":
    create_tables()