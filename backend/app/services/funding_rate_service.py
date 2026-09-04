import json
import time
import urllib.request
from datetime import datetime, timezone
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.db.connection import engine
from app.models.funding_metric_summary import FundingMetricSummary
from app.models.funding_rate import FundingRate
from app.models.instrument import Instrument
from app.schemas.funding_rate import (
    FundingRateHistoryResponse,
    FundingRatePoint,
    FundingRateSummaryItem,
    MarketSummaryResponse,
)

_LIVE_TICKERS_CACHE: dict[str, any] = {"timestamp": 0.0, "data": {}}
_MARKET_SUMMARY_CACHE: dict[str, any] = {"timestamp": 0.0, "data": None}


def _get_bybit_live_tickers(category: str = "linear") -> dict[str, dict]:
    """
    Fetch live tickers for all active linear contracts from Bybit API.
    Cached in memory for 10 seconds to avoid latency and API limits.
    """
    global _LIVE_TICKERS_CACHE
    now = time.time()
    if now - _LIVE_TICKERS_CACHE["timestamp"] < 10.0 and _LIVE_TICKERS_CACHE["data"]:
        return _LIVE_TICKERS_CACHE["data"]

    try:
        url = f"https://api.bybit.com/v5/market/tickers?category={category}"
        req = urllib.request.Request(url, headers={"User-Agent": "MarketApp/1.0"})
        with urllib.request.urlopen(req, timeout=4.0) as res:
            payload = json.loads(res.read().decode("utf-8"))
            items = payload.get("result", {}).get("list", [])
            live_dict = {item["symbol"]: item for item in items if "symbol" in item}
            _LIVE_TICKERS_CACHE = {"timestamp": now, "data": live_dict}
            return live_dict
    except Exception as e:
        print(f"Notice: Using cached/fallback Bybit live tickers ({e})")

    return _LIVE_TICKERS_CACHE.get("data", {})


def get_funding_rate_history(
    category: str,
    symbol: str,
    start_time: datetime | None = None,
    end_time: datetime | None = None,
    limit: int = 1000,
    session: Session | None = None,
) -> FundingRateHistoryResponse:
    def _execute(db: Session) -> FundingRateHistoryResponse:
        query = select(FundingRate).where(
            FundingRate.category == category,
            FundingRate.symbol == symbol,
        )

        if start_time:
            query = query.where(FundingRate.funding_rate_timestamp >= start_time)
        if end_time:
            query = query.where(FundingRate.funding_rate_timestamp <= end_time)

        query = query.order_by(FundingRate.funding_rate_timestamp.desc()).limit(limit)

        records = list(db.execute(query).scalars().all())
        records.reverse()

        points: list[FundingRatePoint] = []
        for r in records:
            val = float(r.funding_rate)
            points.append(
                FundingRatePoint(
                    time=int(r.funding_rate_timestamp.timestamp()),
                    timestamp_iso=r.funding_rate_timestamp,
                    value=val,
                    funding_rate=val,
                    funding_rate_percentage=round(val * 100, 6),
                )
            )

        return FundingRateHistoryResponse(
            category=category,
            symbol=symbol,
            count=len(points),
            data=points,
        )

    if session:
        return _execute(session)
    with Session(engine) as database:
        return _execute(database)


def refresh_funding_metrics_summary(
    category: str = "linear",
    session: Session | None = None,
) -> int:
    """
    Precompute and store historical funding aggregations and risk metrics into funding_metrics_summary in PostgreSQL.
    This allows get_market_summary to respond in ~30ms instead of 5+ seconds.
    """
    upsert_sql = text("""
        WITH max_t AS (
            SELECT MAX(funding_rate_timestamp) as latest_t 
            FROM funding_rates 
            WHERE category = :cat
        ),
        latest_rates AS (
            SELECT symbol, category, funding_rate, funding_rate_timestamp
            FROM (
                SELECT 
                    symbol, category, funding_rate, funding_rate_timestamp,
                    ROW_NUMBER() OVER (PARTITION BY category, symbol ORDER BY funding_rate_timestamp DESC) as rn
                FROM funding_rates
                WHERE category = :cat
            ) lr
            WHERE rn = 1
        ),
        aggregations AS (
            SELECT 
                f.symbol,
                f.category,
                SUM(CASE WHEN f.funding_rate_timestamp >= (m.latest_t - interval '30 days') THEN f.funding_rate * 100 ELSE 0 END) as sum_30d,
                AVG(CASE WHEN f.funding_rate_timestamp >= (m.latest_t - interval '30 days') THEN f.funding_rate * 100 ELSE NULL END) as avg_30d,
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
            WHERE f.category = :cat
            GROUP BY f.symbol, f.category
        )
        INSERT INTO funding_metrics_summary (
            category, symbol, settled_funding_rate, settled_funding_rate_timestamp,
            sum_30d_pct, avg_30d_pct, sum_180d_pct, avg_180d_pct,
            sum_1y_pct, avg_1y_pct, sum_total_pct, avg_total_pct,
            funding_stddev, stability_score, history_count,
            pos_count, neg_count, zero_count, pos_ratio_pct, total_pos_ratio_pct,
            history_days, updated_at
        )
        SELECT 
            a.category,
            a.symbol,
            lr.funding_rate,
            lr.funding_rate_timestamp,
            ROUND(CAST(a.sum_30d as numeric), 4),
            ROUND(CAST(a.avg_30d as numeric), 6),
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
            NOW()
        FROM aggregations a
        LEFT JOIN latest_rates lr ON a.category = lr.category AND a.symbol = lr.symbol
        ON CONFLICT (category, symbol) DO UPDATE SET
            settled_funding_rate = EXCLUDED.settled_funding_rate,
            settled_funding_rate_timestamp = EXCLUDED.settled_funding_rate_timestamp,
            sum_30d_pct = EXCLUDED.sum_30d_pct,
            avg_30d_pct = EXCLUDED.avg_30d_pct,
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
            updated_at = NOW();
    """)

    def _run(db: Session) -> int:
        db.execute(upsert_sql, {"cat": category})
        db.commit()
        cnt = db.execute(
            select(func.count(FundingMetricSummary.symbol)).where(
                FundingMetricSummary.category == category
            )
        ).scalar() or 0
        global _MARKET_SUMMARY_CACHE
        _MARKET_SUMMARY_CACHE["timestamp"] = 0.0  # Invalidate response cache
        return cnt

    if session:
        return _run(session)
    with Session(engine) as database:
        return _run(database)


def get_market_summary(
    category: str = "linear",
    top_limit: int = 10,
    session: Session | None = None,
) -> MarketSummaryResponse:
    global _MARKET_SUMMARY_CACHE
    now = time.time()
    # Return from memory cache if under 3 seconds old
    if (
        now - _MARKET_SUMMARY_CACHE["timestamp"] < 3.0
        and _MARKET_SUMMARY_CACHE["data"] is not None
    ):
        return _MARKET_SUMMARY_CACHE["data"]

    def _execute(db: Session) -> MarketSummaryResponse:
        # Check if precalculated table has rows; if empty, run initial precalculation
        has_rows = db.execute(
            select(func.count(FundingMetricSummary.symbol)).where(
                FundingMetricSummary.category == category
            )
        ).scalar()

        if not has_rows:
            refresh_funding_metrics_summary(category=category, session=db)

        # 1. Fetch live market tickers from Bybit (cached 10s)
        live_bybit_map = _get_bybit_live_tickers(category)

        # 2. Fast query from precalculated table
        fast_query = text("""
            SELECT 
                m.symbol,
                m.category,
                m.settled_funding_rate,
                m.settled_funding_rate_timestamp,
                m.sum_30d_pct,
                m.avg_30d_pct,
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
                i.symbol_type
            FROM funding_metrics_summary m
            LEFT JOIN instruments i ON m.category = i.category AND m.symbol = i.symbol
            WHERE m.category = :cat
        """)
        rows = db.execute(fast_query, {"cat": category}).all()

        summary_items: list[FundingRateSummaryItem] = []
        total_live_pct = 0.0

        for r in rows:
            sym = r.symbol
            settled_val = float(r.settled_funding_rate or 0.0)
            settled_pct = settled_val * 100
            settled_apr = settled_pct * 3 * 365

            # Market Ticker fields from Bybit
            live_ticker = live_bybit_map.get(sym)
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
                    if live_ticker.get("price24hPcnt"):
                        price_24h_pct = round(float(live_ticker["price24hPcnt"]) * 100, 2)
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

            # Blend with live Bybit ticker rate if available
            if live_ticker and live_ticker.get("fundingRate"):
                try:
                    live_val = float(live_ticker["fundingRate"])
                    live_pct = live_val * 100
                except (ValueError, TypeError):
                    live_val = settled_val
                    live_pct = settled_pct
            else:
                live_val = settled_val
                live_pct = settled_pct

            live_apr = live_pct * 3 * 365
            total_live_pct += live_pct

            # Calculate break-even days for 0.10% total fee
            break_even_days = None
            if live_pct > 0:
                daily_yield = live_pct * 3
                if daily_yield > 0:
                    break_even_days = round(0.10 / daily_yield, 1)

            next_funding_time = None
            if live_ticker and live_ticker.get("nextFundingTime"):
                try:
                    next_ms = int(live_ticker["nextFundingTime"])
                    next_funding_time = datetime.fromtimestamp(next_ms / 1000, tz=timezone.utc)
                except (ValueError, TypeError):
                    pass

            summary_items.append(
                FundingRateSummaryItem(
                    symbol=sym,
                    category=r.category,
                    symbol_type=r.symbol_type or "crypto",
                    last_price=last_price,
                    price_24h_pct=price_24h_pct,
                    turnover_24h=turnover_24h,
                    volume_24h=volume_24h,
                    open_interest=open_interest,
                    open_interest_value=open_interest_value,
                    oi_vol_ratio=oi_vol_ratio,
                    live_funding_rate=live_val,
                    live_funding_rate_pct=round(live_pct, 6),
                    live_annualized_apr_pct=round(live_apr, 2),
                    settled_funding_rate=settled_val,
                    settled_funding_rate_pct=round(settled_pct, 6),
                    settled_annualized_apr_pct=round(settled_apr, 2),
                    sum_30d_pct=r.sum_30d_pct,
                    sum_180d_pct=r.sum_180d_pct,
                    sum_1y_pct=r.sum_1y_pct,
                    sum_total_pct=r.sum_total_pct,
                    avg_30d_pct=r.avg_30d_pct,
                    avg_180d_pct=r.avg_180d_pct,
                    avg_1y_pct=r.avg_1y_pct,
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
                    latest_funding_rate=live_val,
                    latest_funding_rate_pct=round(live_pct, 6),
                    annualized_apr_pct=round(live_apr, 2),
                    next_funding_time=next_funding_time,
                    last_updated=r.settled_funding_rate_timestamp or datetime.now(timezone.utc),
                )
            )

        # Sort summary items
        summary_items.sort(key=lambda x: x.live_funding_rate_pct, reverse=True)

        avg_pct = round(total_live_pct / len(summary_items), 6) if summary_items else 0.0
        avg_apr = round(avg_pct * 3 * 365, 2)

        resp = MarketSummaryResponse(
            total_symbols=len(summary_items),
            average_funding_rate_pct=avg_pct,
            average_apr_pct=avg_apr,
            top_positive=summary_items[:top_limit],
            top_negative=list(reversed(summary_items[-top_limit:])),
            items=summary_items,
        )

        _MARKET_SUMMARY_CACHE["timestamp"] = time.time()
        _MARKET_SUMMARY_CACHE["data"] = resp
        return resp

    if session:
        return _execute(session)
    with Session(engine) as database:
        return _execute(database)
