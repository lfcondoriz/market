import json
import time
import urllib.request
from datetime import datetime, timezone
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.db.connection import engine
from app.models.funding_rate import FundingRate
from app.models.instrument import Instrument
from app.schemas.funding_rate import (
    FundingRateHistoryResponse,
    FundingRatePoint,
    FundingRateSummaryItem,
    MarketSummaryResponse,
)

_LIVE_TICKERS_CACHE: dict[str, any] = {"timestamp": 0.0, "data": {}}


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

        if start_time and not end_time:
            query = query.order_by(FundingRate.funding_rate_timestamp.asc()).limit(limit)
            records = list(db.execute(query).scalars().all())
        else:
            query = query.order_by(FundingRate.funding_rate_timestamp.desc()).limit(limit)
            records = list(reversed(db.execute(query).scalars().all()))

        points: list[FundingRatePoint] = []
        for row in records:
            val = float(row.funding_rate)
            points.append(
                FundingRatePoint(
                    time=int(row.funding_rate_timestamp.timestamp()),
                    timestamp_iso=row.funding_rate_timestamp,
                    value=val,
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


def get_market_summary(
    category: str = "linear",
    top_limit: int = 10,
    session: Session | None = None,
) -> MarketSummaryResponse:
    def _execute(db: Session) -> MarketSummaryResponse:
        # 1. Fetch live market tickers from Bybit (cached 10s)
        live_bybit_map = _get_bybit_live_tickers(category)

        # 2. Historical Aggregations & Quality Analytics
        agg_sql = text("""
            WITH max_t AS (
                SELECT MAX(funding_rate_timestamp) as latest_t FROM funding_rates WHERE category = :cat
            )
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
        """)
        agg_rows = db.execute(agg_sql, {"cat": category}).all()
        agg_map = {}
        for r in agg_rows:
            avg_tot = float(r.avg_total or 0.0)
            std_d = float(r.std_dev or 0.0) if r.std_dev is not None else 0.0
            stability = round(avg_tot / std_d, 2) if std_d > 0 else 0.0

            pos_c = int(r.pos_count or 0)
            neg_c = int(r.neg_count or 0)
            zero_c = int(r.zero_count or 0)
            tot_c = int(r.count_total or 0)
            active_c = pos_c + neg_c

            # Active positive ratio (directional bias when funding is non-zero)
            active_pos_pct = round((pos_c / active_c) * 100, 1) if active_c > 0 else 0.0
            total_pos_pct = round((pos_c / tot_c) * 100, 1) if tot_c > 0 else 0.0

            agg_map[r.symbol] = {
                "sum_30d_pct": round(float(r.sum_30d or 0.0), 4),
                "avg_30d_pct": round(float(r.avg_30d or 0.0), 6) if r.avg_30d is not None else None,
                "sum_180d_pct": round(float(r.sum_180d or 0.0), 4),
                "avg_180d_pct": round(float(r.avg_180d or 0.0), 6) if r.avg_180d is not None else None,
                "sum_1y_pct": round(float(r.sum_1y or 0.0), 4),
                "avg_1y_pct": round(float(r.avg_1y or 0.0), 6) if r.avg_1y is not None else None,
                "sum_total_pct": round(float(r.sum_total or 0.0), 4),
                "avg_total_pct": round(avg_tot, 6) if r.avg_total is not None else None,
                "funding_stddev": round(std_d, 4),
                "stability_score": stability,
                "history_count": tot_c,
                "pos_count": pos_c,
                "neg_count": neg_c,
                "zero_count": zero_c,
                "pos_ratio_pct": active_pos_pct,
                "total_pos_ratio_pct": total_pos_pct,
                "history_days": float(r.days_span or 0.0),
            }

        # 3. Subquery for latest settled funding rate per symbol from database
        subquery = (
            select(
                FundingRate.symbol,
                FundingRate.category,
                FundingRate.funding_rate,
                FundingRate.funding_rate_timestamp,
                func.row_number()
                .over(
                    partition_by=[FundingRate.category, FundingRate.symbol],
                    order_by=FundingRate.funding_rate_timestamp.desc(),
                )
                .label("rn"),
            )
            .where(FundingRate.category == category)
            .subquery()
        )

        latest_query = (
            select(
                subquery.c.symbol,
                subquery.c.category,
                subquery.c.funding_rate,
                subquery.c.funding_rate_timestamp,
                Instrument.symbol_type,
            )
            .select_from(subquery)
            .outerjoin(
                Instrument,
                (subquery.c.category == Instrument.category)
                & (subquery.c.symbol == Instrument.symbol),
            )
            .where(subquery.c.rn == 1)
        )
        rows = db.execute(latest_query).all()

        summary_items: list[FundingRateSummaryItem] = []
        total_live_pct = 0.0

        for r in rows:
            sym = r.symbol
            settled_val = float(r.funding_rate)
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

            # Get historical aggregates
            h_agg = agg_map.get(sym, {})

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
                    sum_30d_pct=h_agg.get("sum_30d_pct"),
                    sum_180d_pct=h_agg.get("sum_180d_pct"),
                    sum_1y_pct=h_agg.get("sum_1y_pct"),
                    sum_total_pct=h_agg.get("sum_total_pct"),
                    avg_30d_pct=h_agg.get("avg_30d_pct"),
                    avg_180d_pct=h_agg.get("avg_180d_pct"),
                    avg_1y_pct=h_agg.get("avg_1y_pct"),
                    avg_total_pct=h_agg.get("avg_total_pct"),
                    history_count=h_agg.get("history_count"),
                    pos_count=h_agg.get("pos_count"),
                    neg_count=h_agg.get("neg_count"),
                    zero_count=h_agg.get("zero_count"),
                    pos_ratio_pct=h_agg.get("pos_ratio_pct"),
                    total_pos_ratio_pct=h_agg.get("total_pos_ratio_pct"),
                    history_days=h_agg.get("history_days"),
                    funding_stddev=h_agg.get("funding_stddev"),
                    stability_score=h_agg.get("stability_score"),
                    break_even_days=break_even_days,
                    latest_funding_rate=live_val,
                    latest_funding_rate_pct=round(live_pct, 6),
                    annualized_apr_pct=round(live_apr, 2),
                    next_funding_time=next_funding_time,
                    last_updated=r.funding_rate_timestamp,
                )
            )

        # Sort by live funding rate descending
        sorted_by_rate = sorted(summary_items, key=lambda x: x.live_funding_rate, reverse=True)
        top_positive = sorted_by_rate[:top_limit]
        top_negative = sorted(summary_items, key=lambda x: x.live_funding_rate)[:top_limit]

        avg_pct = (total_live_pct / len(summary_items)) if summary_items else 0.0
        avg_apr = avg_pct * 3 * 365

        return MarketSummaryResponse(
            total_symbols=len(summary_items),
            average_funding_rate_pct=round(avg_pct, 6),
            average_apr_pct=round(avg_apr, 2),
            top_positive=top_positive,
            top_negative=top_negative,
            items=sorted_by_rate,
        )

    if session:
        return _execute(session)
    with Session(engine) as database:
        return _execute(database)
