import logging

from sqlalchemy import text

from app.db.connection import engine
from app.models.base import Base
from app.models.dividend import Dividend  # noqa: F401
from app.models.funding_metric_summary import FundingMetricSummary  # noqa: F401
from app.models.funding_rate import FundingRate  # noqa: F401
from app.models.instrument import Instrument  # noqa: F401
from app.models.kline import Kline  # noqa: F401
from app.models.pipeline_run import PipelineRun  # noqa: F401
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
                "ALTER TABLE instruments ADD COLUMN IF NOT EXISTS delisted_at TIMESTAMPTZ;"
                "ALTER TABLE instruments ADD COLUMN IF NOT EXISTS scheduled_delist_at TIMESTAMPTZ;"
                "ALTER TABLE instruments ADD COLUMN IF NOT EXISTS close_only_at TIMESTAMPTZ;"
                "ALTER TABLE instruments ADD COLUMN IF NOT EXISTS delist_notice_url VARCHAR(300);"
                "ALTER TABLE funding_metrics_summary ADD COLUMN IF NOT EXISTS exchange VARCHAR(20) NOT NULL DEFAULT 'bybit';"
                "ALTER TABLE funding_metrics_summary ADD COLUMN IF NOT EXISTS last_price DOUBLE PRECISION;"
                "ALTER TABLE funding_metrics_summary ADD COLUMN IF NOT EXISTS price_24h_pct DOUBLE PRECISION;"
                "ALTER TABLE funding_metrics_summary ADD COLUMN IF NOT EXISTS turnover_24h DOUBLE PRECISION;"
                "ALTER TABLE klines ADD COLUMN IF NOT EXISTS exchange VARCHAR(20) NOT NULL DEFAULT 'bybit';"
                "CREATE INDEX IF NOT EXISTS idx_funding_rates_lookup ON funding_rates (exchange, symbol, funding_rate_timestamp DESC);"
                "CREATE INDEX IF NOT EXISTS idx_instruments_lookup ON instruments (exchange, symbol);"
                "CREATE INDEX IF NOT EXISTS idx_funding_metrics_exchange ON funding_metrics_summary (exchange);"
                "CREATE INDEX IF NOT EXISTS idx_klines_lookup ON klines (exchange, category, symbol, interval, open_time DESC);"
                "ALTER TABLE instruments ALTER COLUMN max_order_qty TYPE NUMERIC;"
                "ALTER TABLE instruments ALTER COLUMN min_order_qty TYPE NUMERIC;"
                "ALTER TABLE instruments ALTER COLUMN qty_step TYPE NUMERIC;"
                "ALTER TABLE instruments ALTER COLUMN post_only_max_order_qty TYPE NUMERIC;"
                "ALTER TABLE instruments ALTER COLUMN max_mkt_order_qty TYPE NUMERIC;"
                "ALTER TABLE instruments ALTER COLUMN min_notional_value TYPE NUMERIC;"
                "ALTER TABLE instruments ALTER COLUMN min_price TYPE NUMERIC;"
                "ALTER TABLE instruments ALTER COLUMN max_price TYPE NUMERIC;"
                "ALTER TABLE instruments ALTER COLUMN tick_size TYPE NUMERIC;"
                "ALTER TABLE instruments ALTER COLUMN min_leverage TYPE NUMERIC;"
                "ALTER TABLE instruments ALTER COLUMN max_leverage TYPE NUMERIC;"
                "ALTER TABLE instruments ALTER COLUMN leverage_step TYPE NUMERIC;"
                "ALTER TABLE instruments ALTER COLUMN delivery_fee_rate TYPE NUMERIC;"
                "ALTER TABLE instruments ALTER COLUMN upper_funding_rate TYPE NUMERIC;"
                "ALTER TABLE instruments ALTER COLUMN lower_funding_rate TYPE NUMERIC;"
            )
        )
        # Ensure TimescaleDB hypertable and columnar compression policy are active
        try:
            conn.execute(
                text(
                    "SELECT create_hypertable('klines', 'open_time', if_not_exists => TRUE, chunk_time_interval => INTERVAL '1 month');"
                    "ALTER TABLE klines SET ("
                    "  timescaledb.compress,"
                    "  timescaledb.compress_segmentby = 'exchange, category, symbol, interval',"
                    "  timescaledb.compress_orderby = 'open_time DESC'"
                    ");"
                    "SELECT add_compression_policy('klines', INTERVAL '7 days', if_not_exists => TRUE);"
                )
            )
        except Exception as exc:
            logger.info("TimescaleDB hypertable setup notice: %s", exc)

        # Mark any orphaned 'running' jobs from a previous server process as 'interrupted'
        conn.execute(
            text(
                "UPDATE pipeline_runs SET status = 'interrupted', "
                "error_message = 'Server restarted while pipeline was running' "
                "WHERE status = 'running';"
            )
        )
        conn.commit()
    logger.info("Database schema check finished")


def create_tables() -> None:
    ensure_tables_exist()


if __name__ == "__main__":
    create_tables()