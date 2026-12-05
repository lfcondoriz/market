import json
import logging
import time
import urllib.request
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.db.connection import engine
from app.models.funding_metric_summary import FundingMetricSummary
from app.models.funding_rate import FundingRate
from app.models.instrument import Instrument
from app.quant.carry_metrics import (
    calculate_annualized_apr,
    calculate_breakeven_days,
    calculate_breakeven_hours,
    calculate_intervals_per_day,
    detect_funding_trend,
)
from app.schemas.funding_rate import (
    ArbitrageLeg,
    ArbitrageSpreadPoint,
    FundingArbitrageResponse,
    FundingRateHistoryResponse,
    FundingRatePoint,
    FundingRateSummaryItem,
    MarketSummaryResponse,
)

from app.services.live_tickers import (
    get_binance_live_tickers,
    get_bingx_live_tickers,
    get_bybit_live_tickers,
    get_hyperliquid_live_tickers,
)

logger = logging.getLogger(__name__)

_get_bybit_live_tickers = get_bybit_live_tickers
_get_bingx_live_tickers = get_bingx_live_tickers
_get_binance_live_tickers = get_binance_live_tickers
_get_hyperliquid_live_tickers = get_hyperliquid_live_tickers
_MARKET_SUMMARY_CACHE: dict[str, Any] = {}  # key: f"{category}_{exchange}"


def get_funding_rate_history(
    category: str,
    symbol: str,
    exchange: str = "bybit",
    start_time: datetime | None = None,
    end_time: datetime | None = None,
    limit: int = 10000,
    session: Session | None = None,
) -> FundingRateHistoryResponse:
    clean_sym = symbol.strip().upper()
    active_exchange = exchange.lower()
    if "-" in clean_sym and active_exchange not in ("bingx", "hyperliquid"):
        active_exchange = "bingx"

    if active_exchange == "bingx":
        from app.transformations.bingx.bingx_instruments_transformer import to_canonical_bingx_symbol
        clean_sym = to_canonical_bingx_symbol(clean_sym)
    elif active_exchange == "hyperliquid":
        clean_coin = (
            clean_sym.replace("-PERP", "")
            .replace("USDC", "")
            .replace("USDT", "")
            .strip()
        )
        clean_sym = f"{clean_coin}-PERP"

    def _execute(db: Session) -> FundingRateHistoryResponse:
        query = select(FundingRate).where(
            FundingRate.exchange == active_exchange,
            FundingRate.category == category,
            FundingRate.symbol == clean_sym,
        )

        if start_time:
            query = query.where(FundingRate.funding_rate_timestamp >= start_time)
        if end_time:
            query = query.where(FundingRate.funding_rate_timestamp <= end_time)

        query = query.order_by(FundingRate.funding_rate_timestamp.desc()).limit(limit)
        records = list(db.execute(query).scalars().all())

        # If BingX and no records found in DB yet, dynamically sync on demand
        if not records and active_exchange == "bingx":
            try:
                from app.ingestion.bingx_ingestion import (
                    ingest_bingx_funding_history_for_symbol,
                    resolve_bingx_symbol,
                )
                from app.sources.bingx.client import BingXClient

                can_sym, api_sym, stat = resolve_bingx_symbol(clean_sym)
                if stat == "Trading":
                    logger.info("On-demand funding sync for BingX symbol %s (%s)...", can_sym, api_sym)
                    ingest_bingx_funding_history_for_symbol(
                        client=BingXClient(),
                        api_symbol=api_sym,
                        canonical_symbol=can_sym,
                        category=category,
                        limit=limit,
                    )
                    records = list(db.execute(query).scalars().all())
            except Exception as ex:
                logger.warning("Dynamic BingX sync failed for %s: %s", clean_sym, ex)

        # If Binance and no records found in DB yet, dynamically sync on demand
        if not records and active_exchange == "binance":
            try:
                from app.ingestion.binance_ingestion import ingest_binance_funding_history_for_symbol
                from app.sources.binance.client import BinanceClient

                logger.info("On-demand funding sync for Binance symbol %s...", clean_sym)
                ingest_binance_funding_history_for_symbol(
                    client=BinanceClient(),
                    symbol=clean_sym,
                    category=category,
                    limit=limit,
                )
                records = list(db.execute(query).scalars().all())
            except Exception as ex:
                logger.warning("Dynamic Binance sync failed for %s: %s", clean_sym, ex)

        # If Hyperliquid and no records found in DB yet, dynamically sync on demand
        if not records and active_exchange == "hyperliquid":
            try:
                from app.ingestion.hyperliquid_ingestion import ingest_hyperliquid_funding_history_for_symbol

                logger.info("On-demand funding sync for Hyperliquid symbol %s...", clean_sym)
                ingest_hyperliquid_funding_history_for_symbol(
                    symbol=clean_sym,
                    category=category,
                    limit=limit,
                )
                records = list(db.execute(query).scalars().all())
            except Exception as ex:
                logger.warning("Dynamic Hyperliquid sync failed for %s: %s", clean_sym, ex)

        records.reverse()

        points: list[FundingRatePoint] = []
        seen_timestamps: set[int] = set()
        for r in records:
            ts = int(r.funding_rate_timestamp.timestamp())
            if ts in seen_timestamps:
                continue
            seen_timestamps.add(ts)
            val = float(r.funding_rate)
            points.append(
                FundingRatePoint(
                    time=ts,
                    timestamp_iso=r.funding_rate_timestamp,
                    value=val,
                    funding_rate=val,
                    funding_rate_percentage=round(val * 100, 6),
                )
            )

        # Strictly order points ascending by time for Lightweight Charts
        points.sort(key=lambda p: p.time)

        return FundingRateHistoryResponse(
            exchange=active_exchange,
            category=category,
            symbol=clean_sym,
            count=len(points),
            data=points,
        )

    if session:
        return _execute(session)
    with Session(engine) as database:
        return _execute(database)


def refresh_funding_metrics_summary(
    category: str = "linear",
    exchange: str | None = "bybit",
    session: Session | None = None,
) -> int:
    """
    Precompute and store historical funding aggregations and risk metrics into funding_metrics_summary in PostgreSQL.
    Supports exchange='bybit', 'bingx', 'binance', or 'all'/None to recompute all three.
    """
    if exchange in ("all", None):
        total = 0
        for ex in ("bybit", "bingx", "binance", "hyperliquid"):
            total += refresh_funding_metrics_summary(category=category, exchange=ex, session=session)
        return total
    upsert_sql = text("""
        WITH max_t AS (
            SELECT MAX(funding_rate_timestamp) as latest_t 
            FROM funding_rates 
            WHERE category = :cat AND exchange = :ex
        ),
        latest_rates AS (
            SELECT 
                symbol, category, exchange, funding_rate, funding_rate_timestamp,
                NULLIF(raw_payload->>'markPrice', '')::double precision as mark_price
            FROM (
                SELECT 
                    symbol, category, exchange, funding_rate, funding_rate_timestamp, raw_payload,
                    ROW_NUMBER() OVER (PARTITION BY exchange, category, symbol ORDER BY funding_rate_timestamp DESC) as rn
                FROM funding_rates
                WHERE category = :cat AND exchange = :ex
            ) lr
            WHERE rn = 1
        ),
        aggregations AS (
            SELECT 
                f.symbol,
                f.category,
                f.exchange,
                PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY (f.funding_rate * 100)) FILTER (WHERE f.funding_rate_timestamp >= (m.latest_t - interval '7 days')) as med_7d,
                PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY (f.funding_rate * 100)) FILTER (WHERE f.funding_rate_timestamp >= (m.latest_t - interval '30 days')) as med_30d,
                SUM(CASE WHEN f.funding_rate_timestamp >= (m.latest_t - interval '24 hours') THEN f.funding_rate * 100 ELSE 0 END) as sum_24h,
                SUM(CASE WHEN f.funding_rate_timestamp >= (m.latest_t - interval '3 days') THEN f.funding_rate * 100 ELSE 0 END) as sum_3d,
                SUM(CASE WHEN f.funding_rate_timestamp >= (m.latest_t - interval '7 days') THEN f.funding_rate * 100 ELSE 0 END) as sum_7d,
                AVG(CASE WHEN f.funding_rate_timestamp >= (m.latest_t - interval '7 days') THEN f.funding_rate * 100 ELSE NULL END) as avg_7d,
                COUNT(CASE WHEN f.funding_rate_timestamp >= (m.latest_t - interval '24 hours') THEN 1 END) as count_24h,
                COUNT(CASE WHEN f.funding_rate_timestamp >= (m.latest_t - interval '7 days') THEN 1 END) as count_7d,
                SUM(CASE WHEN f.funding_rate_timestamp >= (m.latest_t - interval '30 days') THEN f.funding_rate * 100 ELSE 0 END) as sum_30d,
                AVG(CASE WHEN f.funding_rate_timestamp >= (m.latest_t - interval '30 days') THEN f.funding_rate * 100 ELSE NULL END) as avg_30d,
                SUM(CASE WHEN f.funding_rate_timestamp >= (m.latest_t - interval '90 days') THEN f.funding_rate * 100 ELSE 0 END) as sum_90d,
                AVG(CASE WHEN f.funding_rate_timestamp >= (m.latest_t - interval '90 days') THEN f.funding_rate * 100 ELSE NULL END) as avg_90d,
                SUM(CASE WHEN f.funding_rate_timestamp >= (m.latest_t - interval '180 days') THEN f.funding_rate * 100 ELSE 0 END) as sum_180d,
                AVG(CASE WHEN f.funding_rate_timestamp >= (m.latest_t - interval '180 days') THEN f.funding_rate * 100 ELSE NULL END) as avg_180d,
                SUM(CASE WHEN f.funding_rate_timestamp >= (m.latest_t - interval '365 days') THEN f.funding_rate * 100 ELSE 0 END) as sum_1y,
                AVG(CASE WHEN f.funding_rate_timestamp >= (m.latest_t - interval '365 days') THEN f.funding_rate * 100 ELSE NULL END) as avg_1y,
                SUM(f.funding_rate * 100) as sum_total,
                AVG(f.funding_rate * 100) as avg_total,
                STDDEV_SAMP(f.funding_rate * 100) as std_dev,
                COUNT(*) as count_total,
                COUNT(CASE WHEN f.funding_rate > 0 THEN 1 END) as pos_count,
                COUNT(CASE WHEN f.funding_rate < 0 THEN 1 END) as neg_count,
                COUNT(CASE WHEN f.funding_rate = 0 THEN 1 END) as zero_count,
                ROUND(EXTRACT(EPOCH FROM (MAX(f.funding_rate_timestamp) - MIN(f.funding_rate_timestamp))) / 86400, 1) as days_span
            FROM funding_rates f
            CROSS JOIN max_t m
            WHERE f.category = :cat AND f.exchange = :ex
            GROUP BY f.symbol, f.category, f.exchange
        )
        INSERT INTO funding_metrics_summary (
            exchange, category, symbol, settled_funding_rate, settled_funding_rate_timestamp,
            last_price,
            sum_7d_pct, avg_7d_pct,
            sum_30d_pct, avg_30d_pct,
            sum_90d_pct, avg_90d_pct,
            sum_180d_pct, avg_180d_pct,
            sum_1y_pct, avg_1y_pct, sum_total_pct, avg_total_pct,
            funding_stddev, stability_score, history_count,
            pos_count, neg_count, zero_count, pos_ratio_pct, total_pos_ratio_pct,
            history_days,
            median_7d_pct, median_30d_pct, decay_ratio_24h_7d, recent_24h_sum_pct, recent_3d_sum_pct, carry_quality_score,
            updated_at
        )
        SELECT 
            a.exchange,
            a.category,
            a.symbol,
            lr.funding_rate,
            lr.funding_rate_timestamp,
            lr.mark_price,
            ROUND(CAST(a.sum_7d as numeric), 4),
            ROUND(CAST(a.avg_7d as numeric), 6),
            ROUND(CAST(a.sum_30d as numeric), 4),
            ROUND(CAST(a.avg_30d as numeric), 6),
            ROUND(CAST(a.sum_90d as numeric), 4),
            ROUND(CAST(a.avg_90d as numeric), 6),
            ROUND(CAST(a.sum_180d as numeric), 4),
            ROUND(CAST(a.avg_180d as numeric), 6),
            ROUND(CAST(a.sum_1y as numeric), 4),
            ROUND(CAST(a.avg_1y as numeric), 6),
            ROUND(CAST(a.sum_total as numeric), 4),
            ROUND(CAST(a.avg_total as numeric), 6),
            ROUND(CAST(a.std_dev as numeric), 4),
            CASE 
                WHEN a.std_dev IS NOT NULL AND a.std_dev > 0 
                THEN ROUND(CAST((a.avg_total / a.std_dev) as numeric), 2)
                WHEN (a.std_dev IS NULL OR a.std_dev = 0) AND a.avg_total > 0 AND a.pos_count > 0 AND a.neg_count = 0
                THEN 10.00
                ELSE 0.0 
            END,
            a.count_total,
            a.pos_count,
            a.neg_count,
            a.zero_count,
            CASE 
                WHEN (a.pos_count + a.neg_count) > 0 
                THEN ROUND(CAST((CAST(a.pos_count as numeric) / (a.pos_count + a.neg_count) * 100) as numeric), 1)
                ELSE 0.0 
            END,
            CASE 
                WHEN a.count_total > 0 
                THEN ROUND(CAST((CAST(a.pos_count as numeric) / a.count_total * 100) as numeric), 1)
                ELSE 0.0 
            END,
            a.days_span,
            ROUND(CAST(a.med_7d as numeric), 4),
            ROUND(CAST(a.med_30d as numeric), 4),
            ROUND(CAST(
                CASE 
                    WHEN a.count_7d > 0 AND a.sum_7d != 0 AND a.count_24h > 0
                    THEN ((a.sum_24h / a.count_24h) / NULLIF((a.sum_7d / a.count_7d), 0))
                    ELSE 1.0 
                END as numeric
            ), 2),
            ROUND(CAST(a.sum_24h as numeric), 4),
            ROUND(CAST(a.sum_3d as numeric), 4),
            ROUND(CAST(
                GREATEST(0.0, LEAST(100.0, 
                    (CASE 
                        WHEN a.count_total > 0 AND (a.pos_count::float / a.count_total) >= 0.90 THEN 35.0
                        WHEN a.count_total > 0 AND (a.pos_count::float / a.count_total) >= 0.80 THEN 25.0
                        WHEN a.count_total > 0 AND (a.pos_count::float / a.count_total) >= 0.70 THEN 15.0
                        ELSE 0.0
                    END)
                    + (CASE 
                        WHEN a.std_dev IS NOT NULL AND a.std_dev > 0 
                        THEN LEAST(25.0, GREATEST(0.0, (a.avg_total / a.std_dev) * 15.0))
                        ELSE 10.0
                    END)
                    + (CASE 
                        WHEN a.med_7d IS NOT NULL AND a.med_7d > 0
                        THEN LEAST(25.0, (a.med_7d / 0.06) * 20.0)
                        ELSE 0.0
                    END)
                    + (CASE 
                        WHEN (a.med_7d IS NOT NULL AND a.med_7d <= 0) OR a.sum_24h < 0 THEN -30.0
                        ELSE 15.0
                    END)
                )) as numeric
            ), 1),
            NOW()
        FROM aggregations a
        LEFT JOIN latest_rates lr ON a.exchange = lr.exchange AND a.category = lr.category AND a.symbol = lr.symbol
        ON CONFLICT (exchange, category, symbol) DO UPDATE SET
            settled_funding_rate = EXCLUDED.settled_funding_rate,
            settled_funding_rate_timestamp = EXCLUDED.settled_funding_rate_timestamp,
            last_price = COALESCE(funding_metrics_summary.last_price, EXCLUDED.last_price),
            sum_7d_pct = EXCLUDED.sum_7d_pct,
            avg_7d_pct = EXCLUDED.avg_7d_pct,
            sum_30d_pct = EXCLUDED.sum_30d_pct,
            avg_30d_pct = EXCLUDED.avg_30d_pct,
            sum_90d_pct = EXCLUDED.sum_90d_pct,
            avg_90d_pct = EXCLUDED.avg_90d_pct,
            sum_180d_pct = EXCLUDED.sum_180d_pct,
            avg_180d_pct = EXCLUDED.avg_180d_pct,
            sum_1y_pct = EXCLUDED.sum_1y_pct,
            avg_1y_pct = EXCLUDED.avg_1y_pct,
            sum_total_pct = EXCLUDED.sum_total_pct,
            avg_total_pct = EXCLUDED.avg_total_pct,
            funding_stddev = EXCLUDED.funding_stddev,
            stability_score = EXCLUDED.stability_score,
            history_count = EXCLUDED.history_count,
            pos_count = EXCLUDED.pos_count,
            neg_count = EXCLUDED.neg_count,
            zero_count = EXCLUDED.zero_count,
            pos_ratio_pct = EXCLUDED.pos_ratio_pct,
            total_pos_ratio_pct = EXCLUDED.total_pos_ratio_pct,
            history_days = EXCLUDED.history_days,
            median_7d_pct = EXCLUDED.median_7d_pct,
            median_30d_pct = EXCLUDED.median_30d_pct,
            decay_ratio_24h_7d = EXCLUDED.decay_ratio_24h_7d,
            recent_24h_sum_pct = EXCLUDED.recent_24h_sum_pct,
            recent_3d_sum_pct = EXCLUDED.recent_3d_sum_pct,
            carry_quality_score = EXCLUDED.carry_quality_score,
            updated_at = NOW();
    """)

    def _run(db: Session) -> int:
        db.execute(upsert_sql, {"cat": category, "ex": exchange})
        db.commit()
        cnt = db.execute(
            select(func.count(FundingMetricSummary.symbol)).where(
                FundingMetricSummary.category == category,
                FundingMetricSummary.exchange == exchange,
            )
        ).scalar() or 0
        global _MARKET_SUMMARY_CACHE
        _MARKET_SUMMARY_CACHE.clear()  # Invalidate summary cache
        return cnt

    if session:
        return _run(session)
    with Session(engine) as database:
        return _run(database)


_LAST_PRICE_PERSIST_TIME: dict[str, float] = {}


def _persist_live_prices_to_db(db: Session, exchange: str, category: str, tickers: dict[str, dict]) -> None:
    """
    Periodically persist live prices into funding_metrics_summary so that when
    markets close (e.g. night, weekends), the database always retains the last
    known closing price, 24h change %, and turnover.
    Throttled to run at most once every 60 seconds per exchange.
    """
    now = time.time()
    last_run = _LAST_PRICE_PERSIST_TIME.get(exchange, 0.0)
    if now - last_run < 60.0 or not tickers:
        return

    _LAST_PRICE_PERSIST_TIME[exchange] = now
    try:
        updates = []
        for sym, tick in tickers.items():
            lp = tick.get("lastPrice") or tick.get("markPrice")
            if lp is None:
                continue
            try:
                flp = float(lp)
                chg = None
                if tick.get("price24hPcnt") is not None:
                    c = float(tick["price24hPcnt"])
                    chg = round(c * 100, 2) if exchange == "bybit" else round(c, 2)
                turn = float(tick["turnover24h"]) if tick.get("turnover24h") else None
                updates.append({
                    "ex": exchange,
                    "cat": category,
                    "sym": sym,
                    "lp": flp,
                    "chg": chg,
                    "turn": turn,
                })
            except (ValueError, TypeError):
                continue

        if updates:
            db.execute(
                text("""
                    UPDATE funding_metrics_summary
                    SET 
                        last_price = COALESCE(:lp, last_price),
                        price_24h_pct = COALESCE(:chg, price_24h_pct),
                        turnover_24h = COALESCE(:turn, turnover_24h),
                        updated_at = NOW()
                    WHERE exchange = :ex AND category = :cat AND symbol = :sym
                """),
                updates,
            )
            db.commit()
    except Exception as e:
        logger.warning("Failed to persist live prices to DB for %s: %s", exchange, e)
        db.rollback()


def get_market_summary(
    category: str = "linear",
    exchange: str = "all",
    top_limit: int = 10,
    session: Session | None = None,
) -> MarketSummaryResponse:
    target_exchange = (exchange or "all").lower()
    cache_key = f"{category}_{target_exchange}"
    global _MARKET_SUMMARY_CACHE
    now = time.time()

    cached_entry = _MARKET_SUMMARY_CACHE.get(cache_key)
    if cached_entry and (now - cached_entry["timestamp"] < 3.0):
        return cached_entry["data"]

    def _execute(db: Session) -> MarketSummaryResponse:
        # 1. Fetch live market tickers
        bybit_tickers = {}
        bingx_tickers = {}
        binance_tickers = {}
        hyperliquid_tickers = {}
        if target_exchange in ("all", "bybit"):
            bybit_tickers = _get_bybit_live_tickers(category)
            _persist_live_prices_to_db(db, "bybit", category, bybit_tickers)
        if target_exchange in ("all", "bingx"):
            bingx_tickers = _get_bingx_live_tickers()
            _persist_live_prices_to_db(db, "bingx", category, bingx_tickers)
        if target_exchange in ("all", "binance"):
            binance_tickers = _get_binance_live_tickers()
            _persist_live_prices_to_db(db, "binance", category, binance_tickers)
        if target_exchange in ("all", "hyperliquid"):
            hyperliquid_tickers = _get_hyperliquid_live_tickers()
            _persist_live_prices_to_db(db, "hyperliquid", category, hyperliquid_tickers)

        # 2. Fast query from precalculated metrics table (exclude retired/delisted contracts)
        where_clause = "WHERE m.category = :cat AND (i.status IS NULL OR i.status NOT IN ('Delisted', 'Closed'))"
        params: dict[str, Any] = {"cat": category}
        if target_exchange != "all":
            where_clause += " AND m.exchange = :ex"
            params["ex"] = target_exchange

        fast_query = text(f"""
            SELECT 
                m.exchange,
                m.symbol,
                m.category,
                m.settled_funding_rate,
                m.settled_funding_rate_timestamp,
                m.last_price as db_last_price,
                m.price_24h_pct as db_price_24h_pct,
                m.turnover_24h as db_turnover_24h,
                m.sum_7d_pct,
                m.avg_7d_pct,
                m.sum_30d_pct,
                m.avg_30d_pct,
                m.sum_90d_pct,
                m.avg_90d_pct,
                m.sum_180d_pct,
                m.avg_180d_pct,
                m.sum_1y_pct,
                m.avg_1y_pct,
                m.sum_total_pct,
                m.avg_total_pct,
                m.funding_stddev,
                m.stability_score,
                m.history_count,
                m.pos_count,
                m.neg_count,
                m.zero_count,
                m.pos_ratio_pct,
                m.total_pos_ratio_pct,
                m.history_days,
                m.median_7d_pct,
                m.median_30d_pct,
                m.decay_ratio_24h_7d,
                m.recent_24h_sum_pct,
                m.recent_3d_sum_pct,
                m.carry_quality_score,
                i.symbol_type,
                i.display_name,
                i.api_symbol,
                i.funding_interval
            FROM funding_metrics_summary m
            LEFT JOIN instruments i ON m.exchange = i.exchange AND m.category = i.category AND m.symbol = i.symbol
            {where_clause}
        """)
        rows = db.execute(fast_query, params).all()

        summary_items: list[FundingRateSummaryItem] = []
        total_live_pct = 0.0

        for r in rows:
            sym = r.symbol
            row_exchange = r.exchange

            # Select appropriate live ticker source
            if row_exchange == "bybit":
                live_ticker = bybit_tickers.get(sym)
            elif row_exchange == "binance":
                live_ticker = binance_tickers.get(sym)
            elif row_exchange == "hyperliquid":
                clean_c = sym.replace("-PERP", "")
                live_ticker = (
                    hyperliquid_tickers.get(sym)
                    or hyperliquid_tickers.get(clean_c)
                    or (hyperliquid_tickers.get(r.api_symbol) if r.api_symbol else None)
                )
            else:
                live_ticker = bingx_tickers.get(sym)
                if not live_ticker and r.api_symbol:
                    live_ticker = bingx_tickers.get(r.api_symbol)

            interval_mins = r.funding_interval or 480
            if live_ticker and live_ticker.get("fundingIntervalHours") is not None:
                try:
                    interval_mins = int(live_ticker["fundingIntervalHours"]) * 60
                except (ValueError, TypeError):
                    pass

            intervals_per_day = calculate_intervals_per_day(interval_mins)
            settled_val = float(r.settled_funding_rate or 0.0)
            settled_pct = settled_val * 100
            settled_apr = calculate_annualized_apr(settled_pct, interval_mins)

            is_market_closed = False
            last_price = None
            price_24h_pct = None
            turnover_24h = None
            volume_24h = None
            open_interest = None
            open_interest_value = None
            oi_vol_ratio = None

            if live_ticker:
                try:
                    if live_ticker.get("lastPrice"):
                        last_price = float(live_ticker["lastPrice"])
                    elif live_ticker.get("markPrice"):
                        # If ticker doesn't have lastPrice (e.g. BingX stock after hours), use markPrice
                        last_price = float(live_ticker["markPrice"])
                        is_market_closed = True

                    if live_ticker.get("price24hPcnt") is not None:
                        # In BingX it's already percentage e.g. "5.87", in Bybit it's ratio "0.0587"
                        raw_chg = float(live_ticker["price24hPcnt"])
                        if row_exchange == "bybit":
                            price_24h_pct = round(raw_chg * 100, 2)
                        else:
                            price_24h_pct = round(raw_chg, 2)
                    if live_ticker.get("turnover24h"):
                        turnover_24h = round(float(live_ticker["turnover24h"]), 2)
                    if live_ticker.get("volume24h"):
                        volume_24h = round(float(live_ticker["volume24h"]), 2)
                    if live_ticker.get("openInterest"):
                        open_interest = round(float(live_ticker["openInterest"]), 2)
                    if live_ticker.get("openInterestValue"):
                        open_interest_value = round(float(live_ticker["openInterestValue"]), 2)

                    if open_interest_value and turnover_24h and turnover_24h > 0:
                        oi_vol_ratio = round(open_interest_value / turnover_24h, 2)
                except (ValueError, TypeError):
                    pass

            # Fallback to persistent DB closing values if live_ticker is missing or last_price is missing
            if last_price is None and r.db_last_price is not None:
                last_price = float(r.db_last_price)
                is_market_closed = True
                if price_24h_pct is None and r.db_price_24h_pct is not None:
                    price_24h_pct = float(r.db_price_24h_pct)
                if turnover_24h is None and r.db_turnover_24h is not None:
                    turnover_24h = float(r.db_turnover_24h)

            # Live funding rate
            if live_ticker and live_ticker.get("fundingRate") is not None:
                try:
                    live_val = float(live_ticker["fundingRate"])
                    live_pct = live_val * 100
                except (ValueError, TypeError):
                    live_val = settled_val
                    live_pct = settled_pct
            else:
                live_val = settled_val
                live_pct = settled_pct

            live_apr = calculate_annualized_apr(live_pct, interval_mins)
            total_live_pct += live_pct

            # Calculate break-even days & hours for 0.10% total fee
            break_even_days = calculate_breakeven_days(live_pct, total_roundtrip_fee_pct=0.10, interval_minutes=interval_mins)
            breakeven_hours = calculate_breakeven_hours(live_pct, total_roundtrip_fee_pct=0.10, interval_minutes=interval_mins)

            # Determine microstructural funding trend
            pos_ratio = r.pos_ratio_pct or 0.0
            med_7d = r.median_7d_pct or 0.0
            decay = r.decay_ratio_24h_7d if r.decay_ratio_24h_7d is not None else 1.0

            funding_trend = detect_funding_trend(
                live_rate_pct=live_pct,
                settled_rate_pct=settled_pct,
                median_7d_pct=med_7d,
                pos_ratio_pct=pos_ratio,
                decay_ratio=decay,
            )

            next_funding_time = None
            if live_ticker and live_ticker.get("nextFundingTime"):
                try:
                    next_ms = int(live_ticker["nextFundingTime"])
                    next_funding_time = datetime.fromtimestamp(next_ms / 1000, tz=timezone.utc)
                except (ValueError, TypeError):
                    pass

            summary_items.append(
                FundingRateSummaryItem(
                    exchange=row_exchange,
                    symbol=sym,
                    category=r.category,
                    symbol_type=r.symbol_type or "crypto",
                    display_name=r.display_name,
                    api_symbol=r.api_symbol,
                    funding_interval=interval_mins,
                    last_price=last_price,
                    price_24h_pct=price_24h_pct,
                    turnover_24h=turnover_24h,
                    volume_24h=volume_24h,
                    open_interest=open_interest,
                    open_interest_value=open_interest_value,
                    oi_vol_ratio=oi_vol_ratio,
                    is_market_closed=is_market_closed,
                    live_funding_rate=live_val,
                    live_funding_rate_pct=round(live_pct, 6),
                    live_annualized_apr_pct=round(live_apr, 2),
                    settled_funding_rate=settled_val,
                    settled_funding_rate_pct=round(settled_pct, 6),
                    settled_annualized_apr_pct=round(settled_apr, 2),
                    sum_7d_pct=r.sum_7d_pct,
                    avg_7d_pct=r.avg_7d_pct,
                    sum_30d_pct=r.sum_30d_pct,
                    avg_30d_pct=r.avg_30d_pct,
                    sum_90d_pct=r.sum_90d_pct,
                    avg_90d_pct=r.avg_90d_pct,
                    sum_180d_pct=r.sum_180d_pct,
                    avg_180d_pct=r.avg_180d_pct,
                    sum_1y_pct=r.sum_1y_pct,
                    avg_1y_pct=r.avg_1y_pct,
                    sum_total_pct=r.sum_total_pct,
                    avg_total_pct=r.avg_total_pct,
                    history_count=r.history_count,
                    pos_count=r.pos_count,
                    neg_count=r.neg_count,
                    zero_count=r.zero_count,
                    pos_ratio_pct=r.pos_ratio_pct,
                    total_pos_ratio_pct=r.total_pos_ratio_pct,
                    history_days=r.history_days,
                    funding_stddev=r.funding_stddev,
                    stability_score=r.stability_score,
                    break_even_days=break_even_days,
                    breakeven_hours=breakeven_hours,
                    median_7d_pct=r.median_7d_pct,
                    median_30d_pct=r.median_30d_pct,
                    decay_ratio=r.decay_ratio_24h_7d,
                    funding_trend=funding_trend,
                    recent_24h_sum_pct=r.recent_24h_sum_pct,
                    recent_3d_sum_pct=r.recent_3d_sum_pct,
                    carry_quality_score=r.carry_quality_score,
                    latest_funding_rate=live_val,
                    latest_funding_rate_pct=round(live_pct, 6),
                    annualized_apr_pct=round(live_apr, 2),
                    next_funding_time=next_funding_time,
                    last_updated=r.settled_funding_rate_timestamp or datetime.now(timezone.utc),
                )
            )

        # Sort summary items by live funding rate percentage descending
        summary_items.sort(key=lambda x: x.live_funding_rate_pct, reverse=True)

        avg_pct = round(total_live_pct / len(summary_items), 6) if summary_items else 0.0
        avg_apr = round(avg_pct * 3 * 365, 2)

        resp = MarketSummaryResponse(
            exchange=target_exchange,
            total_symbols=len(summary_items),
            average_funding_rate_pct=avg_pct,
            average_apr_pct=avg_apr,
            top_positive=summary_items[:top_limit],
            top_negative=list(reversed(summary_items[-top_limit:])),
            items=summary_items,
        )

        _MARKET_SUMMARY_CACHE[cache_key] = {"timestamp": time.time(), "data": resp}
        return resp

    if session:
        return _execute(session)
    with Session(engine) as database:
        return _execute(database)


def normalize_base_asset(symbol: str) -> str:
    """
    Extract canonical base asset name from either Bybit or BingX symbol format.
    Examples:
      'BTCUSDT' -> 'BTC'
      'BTC-USDT' -> 'BTC'
      '1000PEPE-USDT' -> '1000PEPE'
      'ETH' -> 'ETH'
    """
    s = symbol.strip().upper()
    if "-" in s:
        return s.split("-")[0]
    if s.endswith("USDT"):
        return s[:-4]
    if s.endswith("PERP"):
        return s[:-4]
    return s


def get_cross_exchange_arbitrage(
    base_asset: str = "BTC",
    category: str = "linear",
    days: int = 90,
) -> FundingArbitrageResponse:
    """
    Calculate real-time and historical funding rate spread between Bybit and BingX for a given base asset.
    """
    clean_base = normalize_base_asset(base_asset)
    bybit_symbol = f"{clean_base}USDT"
    bingx_symbol = f"{clean_base}USDT"

    # Fetch histories for both
    bybit_hist = get_funding_rate_history(category=category, symbol=bybit_symbol, exchange="bybit", limit=1000)
    bingx_hist = get_funding_rate_history(category=category, symbol=bingx_symbol, exchange="bingx", limit=1000)

    # Get live tickers
    bybit_tickers = _get_bybit_live_tickers(category)
    bingx_tickers = _get_bingx_live_tickers()

    bybit_live = bybit_tickers.get(bybit_symbol, {})
    bingx_live = bingx_tickers.get(bingx_symbol, {})

    # Live rates
    bybit_rate_pct = float(bybit_live.get("fundingRate") or (bybit_hist.data[-1].funding_rate_percentage if bybit_hist.data else 0.0))
    if bybit_live.get("fundingRate"):
        bybit_rate_pct = bybit_rate_pct * 100
    bybit_apr = bybit_rate_pct * 3 * 365

    bingx_rate_pct = float(bingx_live.get("fundingRate") or (bingx_hist.data[-1].funding_rate_percentage if bingx_hist.data else 0.0))
    if bingx_live.get("fundingRate"):
        bingx_rate_pct = bingx_rate_pct * 100
    bingx_apr = bingx_rate_pct * 3 * 365

    live_spread_pct = round(bybit_rate_pct - bingx_rate_pct, 6)
    live_spread_apr = round(abs(bybit_apr - bingx_apr), 2)

    # Determine strategy
    if bybit_apr > bingx_apr:
        rec_strat = f"Short Bybit ({bybit_symbol}) / Long BingX ({bingx_symbol})"
    elif bingx_apr > bybit_apr:
        rec_strat = f"Short BingX ({bingx_symbol}) / Long Bybit ({bybit_symbol})"
    else:
        rec_strat = "Neutral (Tasas Idénticas)"

    bybit_leg = ArbitrageLeg(
        exchange="bybit",
        symbol=bybit_symbol,
        last_price=float(bybit_live["lastPrice"]) if bybit_live.get("lastPrice") else None,
        live_funding_rate_pct=round(bybit_rate_pct, 6),
        live_annualized_apr_pct=round(bybit_apr, 2),
    )

    bingx_leg = ArbitrageLeg(
        exchange="bingx",
        symbol=bingx_symbol,
        last_price=float(bingx_live["lastPrice"]) if bingx_live.get("lastPrice") else None,
        live_funding_rate_pct=round(bingx_rate_pct, 6),
        live_annualized_apr_pct=round(bingx_apr, 2),
    )

    # Time alignment for historical spread
    bybit_map = {p.time: p.funding_rate_percentage for p in bybit_hist.data}
    bingx_map = {p.time: p.funding_rate_percentage for p in bingx_hist.data}

    # Intersect or union of timestamps
    all_times = sorted(set(bybit_map.keys()) | set(bingx_map.keys()))
    # Filter to requested days
    now_sec = int(time.time())
    start_sec = now_sec - (days * 86400)
    filtered_times = [t for t in all_times if t >= start_sec]

    spread_points: list[ArbitrageSpreadPoint] = []
    for t in filtered_times:
        b_pct = bybit_map.get(t)
        bx_pct = bingx_map.get(t)

        diff = (b_pct if b_pct is not None else 0.0) - (bx_pct if bx_pct is not None else 0.0)
        spread_apr = abs((b_pct or 0.0) - (bx_pct or 0.0)) * 3 * 365

        spread_points.append(
            ArbitrageSpreadPoint(
                time=t,
                timestamp_iso=datetime.fromtimestamp(t, tz=timezone.utc),
                bybit_rate_pct=round(b_pct, 6) if b_pct is not None else None,
                bingx_rate_pct=round(bx_pct, 6) if bx_pct is not None else None,
                spread_pct=round(diff, 6),
                spread_apr_pct=round(spread_apr, 2),
            )
        )

    return FundingArbitrageResponse(
        base_asset=clean_base,
        bybit_symbol=bybit_symbol,
        bingx_symbol=bingx_symbol,
        bybit_leg=bybit_leg,
        bingx_leg=bingx_leg,
        live_spread_pct=live_spread_pct,
        live_spread_apr_pct=live_spread_apr,
        recommended_strategy=rec_strat,
        historical_spread=spread_points,
    )
