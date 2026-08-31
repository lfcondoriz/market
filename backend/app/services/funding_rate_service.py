import json
import time
import urllib.request
from datetime import datetime, timezone
from sqlalchemy import func, select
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

        # 2. Subquery for latest settled funding rate per symbol from database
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

            # Blend with live Bybit ticker if available
            live_ticker = live_bybit_map.get(sym)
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
                    live_funding_rate=live_val,
                    live_funding_rate_pct=round(live_pct, 6),
                    live_annualized_apr_pct=round(live_apr, 2),
                    settled_funding_rate=settled_val,
                    settled_funding_rate_pct=round(settled_pct, 6),
                    settled_annualized_apr_pct=round(settled_apr, 2),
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
