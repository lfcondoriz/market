from datetime import datetime, timedelta, timezone
import logging
from typing import Any
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.db.connection import engine
from app.models.kline import Kline
from app.schemas.kline import KlineHistoryResponse, KlinePoint

logger = logging.getLogger(__name__)

INTERVAL_TO_SQL: dict[str, str] = {
    "1": "1 minute",
    "3": "3 minutes",
    "5": "5 minutes",
    "15": "15 minutes",
    "30": "30 minutes",
    "60": "1 hour",
    "120": "2 hours",
    "240": "4 hours",
    "360": "6 hours",
    "720": "12 hours",
    "D": "1 day",
    "1D": "1 day",
    "W": "1 week",
    "1W": "1 week",
    "M": "1 month",
    "1M": "1 month",
}

MULTIPLES_OF_5 = {
    "15", "30", "60", "120", "240", "360", "720",
    "D", "1D", "W", "1W", "M", "1M",
}


def _rollup_from_base(
    db: Session,
    exchange: str,
    category: str,
    symbol: str,
    target_interval: str,
    base_interval: str,
    start_time: datetime | None,
    end_time: datetime | None,
    limit: int,
    ascending: bool,
) -> list[KlinePoint]:
    sql_bucket = INTERVAL_TO_SQL.get(target_interval)
    if not sql_bucket:
        return []

    conditions = [
        "exchange = :exchange",
        "category = :category",
        "symbol = :symbol",
        "interval = :base_interval",
    ]
    params: dict[str, Any] = {
        "exchange": exchange,
        "category": category,
        "symbol": symbol,
        "base_interval": base_interval,
        "bucket_interval": sql_bucket,
        "limit": limit,
    }

    if start_time:
        conditions.append("open_time >= :start_time")
        params["start_time"] = start_time
    if end_time:
        conditions.append("open_time <= :end_time")
        params["end_time"] = end_time

    where_clause = " AND ".join(conditions)
    # If end_time is provided (or neither), anchor query to end_time by ordering DESC with LIMIT,
    # then reverse to chronological order. If only start_time is provided, order ASC.
    if end_time or not start_time:
        order_dir = "DESC"
    else:
        order_dir = "ASC"

    query_str = f"""
        SELECT 
            time_bucket('{sql_bucket}'::interval, open_time) AS bucket,
            first(open_price, open_time) AS open,
            max(high_price) AS high,
            min(low_price) AS low,
            last(close_price, open_time) AS close,
            sum(volume) AS volume,
            sum(turnover) AS turnover
        FROM klines
        WHERE {where_clause}
        GROUP BY bucket
        ORDER BY bucket {order_dir}
        LIMIT :limit
    """

    rows = list(db.execute(text(query_str), params).mappings().all())
    if order_dir == "DESC" and ascending:
        rows.reverse()
    elif order_dir == "ASC" and not ascending:
        rows.reverse()

    return [
        KlinePoint(
            time=int(r["bucket"].timestamp()),
            timestamp_iso=r["bucket"],
            open=float(r["open"]),
            high=float(r["high"]),
            low=float(r["low"]),
            close=float(r["close"]),
            volume=float(r["volume"]),
            turnover=float(r["turnover"]) if r["turnover"] is not None else None,
        )
        for r in rows
    ]


def get_kline_history(
    symbol: str,
    category: str = "linear",
    interval: str = "1",
    exchange: str = "bybit",
    start_time: datetime | None = None,
    end_time: datetime | None = None,
    limit: int = 1000,
    ascending: bool = True,
    session: Session | None = None,
) -> KlineHistoryResponse:
    """
    Query historical candlesticks for a symbol, category, and interval,
    formatted for TradingView Lightweight Charts and technical analytics.
    Falls back to on-the-fly TimescaleDB rollup if native interval is missing.
    """
    def _execute(db: Session) -> KlineHistoryResponse:
        # 1. Query native stored interval if available
        query = select(Kline).where(
            Kline.exchange == exchange,
            Kline.category == category,
            Kline.symbol == symbol,
            Kline.interval == interval,
        )

        if start_time:
            query = query.where(Kline.open_time >= start_time)
        if end_time:
            query = query.where(Kline.open_time <= end_time)

        if end_time or not start_time:
            query = query.order_by(Kline.open_time.desc())
            if limit:
                query = query.limit(limit)
            records = list(db.execute(query).scalars().all())
            if ascending:
                records.reverse()
        else:
            query = query.order_by(Kline.open_time.asc())
            if limit:
                query = query.limit(limit)
            records = list(db.execute(query).scalars().all())
            if not ascending:
                records.reverse()

        # Check if base 1m exists and is more complete/recent than native interval
        should_use_rollup = False
        if interval != "1":
            from sqlalchemy import func
            newest_1m = db.execute(
                select(func.max(Kline.open_time)).where(
                    Kline.exchange == exchange,
                    Kline.category == category,
                    Kline.symbol == symbol,
                    Kline.interval == "1",
                )
            ).scalar_one_or_none()

            if newest_1m and interval in INTERVAL_TO_SQL:
                if not records:
                    should_use_rollup = True
                elif records:
                    newest_rec_time = max(r.open_time for r in records)
                    if newest_1m > newest_rec_time + timedelta(hours=2):
                        should_use_rollup = True

        if should_use_rollup:
            rolled_points = _rollup_from_base(
                db=db,
                exchange=exchange,
                category=category,
                symbol=symbol,
                target_interval=interval,
                base_interval="1",
                start_time=start_time,
                end_time=end_time,
                limit=limit,
                ascending=ascending,
            )
            if rolled_points:
                return KlineHistoryResponse(
                    category=category,
                    symbol=symbol,
                    interval=interval,
                    count=len(rolled_points),
                    data=rolled_points,
                )

        if records:
            points: list[KlinePoint] = [
                KlinePoint(
                    time=int(row.open_time.timestamp()),
                    timestamp_iso=row.open_time,
                    open=float(row.open_price),
                    high=float(row.high_price),
                    low=float(row.low_price),
                    close=float(row.close_price),
                    volume=float(row.volume),
                    turnover=float(row.turnover) if row.turnover is not None else None,
                )
                for row in records
            ]
            return KlineHistoryResponse(
                category=category,
                symbol=symbol,
                interval=interval,
                count=len(points),
                data=points,
            )

        # 2. On-the-fly TimescaleDB Rollup if native interval not found
        # Check if base 1m exists
        has_1m = db.execute(
            select(Kline.open_time).where(
                Kline.exchange == exchange,
                Kline.category == category,
                Kline.symbol == symbol,
                Kline.interval == "1",
            ).limit(1)
        ).scalar_one_or_none()

        base_int: str | None = "1" if has_1m else None

        if not base_int and interval in MULTIPLES_OF_5:
            # Fall back to 5m as base interval
            has_5m = db.execute(
                select(Kline.open_time).where(
                    Kline.exchange == exchange,
                    Kline.category == category,
                    Kline.symbol == symbol,
                    Kline.interval == "5",
                ).limit(1)
            ).scalar_one_or_none()
            if has_5m:
                base_int = "5"

        if base_int:
            rolled_points = _rollup_from_base(
                db=db,
                exchange=exchange,
                category=category,
                symbol=symbol,
                target_interval=interval,
                base_interval=base_int,
                start_time=start_time,
                end_time=end_time,
                limit=limit,
                ascending=ascending,
            )
            if rolled_points:
                return KlineHistoryResponse(
                    category=category,
                    symbol=symbol,
                    interval=interval,
                    count=len(rolled_points),
                    data=rolled_points,
                )

        # Fallback to direct exchange API fetch if no klines in DB for requested range
        if exchange == "bybit":
            try:
                from app.sources.bybit.client import BybitMarketClient
                bybit_client = BybitMarketClient()
                start_ms = int(start_time.timestamp() * 1000) if start_time else None
                end_ms = int(end_time.timestamp() * 1000) if end_time else None
                raw_bars = bybit_client.fetch_klines(
                    symbol=symbol,
                    category=category,
                    interval=interval,
                    start_time=start_ms,
                    end_time=end_ms,
                    limit=limit or 50000,
                )
                if raw_bars:
                    if ascending:
                        raw_bars.reverse()
                    direct_points = [
                        KlinePoint(
                            time=int(b[0]) // 1000,
                            timestamp_iso=datetime.fromtimestamp(int(b[0]) / 1000, tz=timezone.utc),
                            open=float(b[1]),
                            high=float(b[2]),
                            low=float(b[3]),
                            close=float(b[4]),
                            volume=float(b[5]),
                            turnover=float(b[6]) if len(b) > 6 and b[6] else None,
                        )
                        for b in raw_bars
                    ]
                    return KlineHistoryResponse(
                        category=category,
                        symbol=symbol,
                        interval=interval,
                        count=len(direct_points),
                        data=direct_points,
                    )
            except Exception as e:
                logger.warning("Could not fetch live Bybit klines fallback for %s: %s", symbol, e)

        if exchange == "binance":
            try:
                from app.sources.binance.client import BinanceClient
                b_client = BinanceClient()
                start_ms = int(start_time.timestamp() * 1000) if start_time else None
                end_ms = int(end_time.timestamp() * 1000) if end_time else None
                raw_bars = b_client.fetch_klines(
                    symbol=symbol,
                    interval=interval,
                    limit=min(limit or 1500, 1500),
                    start_time=start_ms,
                    end_time=end_ms,
                )
                if raw_bars:
                    direct_points = []
                    for b in raw_bars:
                        open_sec = int(b[0]) // 1000
                        direct_points.append(
                            KlinePoint(
                                time=open_sec,
                                timestamp_iso=datetime.fromtimestamp(open_sec, tz=timezone.utc),
                                open=float(b[1]),
                                high=float(b[2]),
                                low=float(b[3]),
                                close=float(b[4]),
                                volume=float(b[5]),
                                turnover=float(b[7]) if len(b) > 7 and b[7] is not None else None,
                            )
                        )
                    if not ascending:
                        direct_points.reverse()
                    return KlineHistoryResponse(
                        category=category,
                        symbol=symbol,
                        interval=interval,
                        count=len(direct_points),
                        data=direct_points,
                    )
            except Exception as e:
                logger.warning("Could not fetch live Binance klines fallback for %s: %s", symbol, e)

        if exchange == "bingx":
            try:
                from app.sources.bingx.client import BingXClient
                bx_client = BingXClient()
                start_ms = int(start_time.timestamp() * 1000) if start_time else None
                end_ms = int(end_time.timestamp() * 1000) if end_time else None
                bx_interval = (
                    f"{interval}m"
                    if interval.isdigit() and int(interval) < 60
                    else ("1h" if interval == "60" else interval)
                )
                raw_bars = bx_client.fetch_klines(
                    symbol=symbol.replace("USDT", "-USDT") if "-" not in symbol else symbol,
                    interval=bx_interval,
                    start_time=start_ms,
                    end_time=end_ms,
                    limit=min(limit or 1000, 1000),
                )
                if raw_bars:
                    direct_points = []
                    for b in raw_bars:
                        open_sec = int(b["time"]) // 1000
                        direct_points.append(
                            KlinePoint(
                                time=open_sec,
                                timestamp_iso=datetime.fromtimestamp(open_sec, tz=timezone.utc),
                                open=float(b["open"]),
                                high=float(b["high"]),
                                low=float(b["low"]),
                                close=float(b["close"]),
                                volume=float(b["volume"]),
                                turnover=None,
                            )
                        )
                    if not ascending:
                        direct_points.reverse()
                    return KlineHistoryResponse(
                        category=category,
                        symbol=symbol,
                        interval=interval,
                        count=len(direct_points),
                        data=direct_points,
                    )
            except Exception as e:
                logger.warning("Could not fetch live BingX klines fallback for %s: %s", symbol, e)

        return KlineHistoryResponse(
            category=category,
            symbol=symbol,
            interval=interval,
            count=0,
            data=[],
        )

    if session:
        return _execute(session)
    with Session(engine) as database:
        return _execute(database)
