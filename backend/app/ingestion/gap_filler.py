import io
import json
import logging
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import text
from app.db.connection import engine

logger = logging.getLogger(__name__)

BYBIT_KLINE_API = "https://api.bybit.com/v5/market/kline"


def detect_gaps(
    symbol: str = "BTCUSDT",
    exchange: str = "bybit",
    category: str = "linear",
    interval: str = "1",
    min_gap_minutes: int = 1,
) -> list[tuple[datetime, datetime, timedelta]]:
    """
    Detect all time discontinuities (gaps) in the klines hypertable.
    """
    query = text(f"""
        WITH ordered AS (
            SELECT 
                open_time,
                lag(open_time) OVER (ORDER BY open_time) as prev_time
            FROM klines
            WHERE symbol = :symbol 
              AND exchange = :exchange 
              AND category = :category 
              AND interval = :interval
        )
        SELECT 
            prev_time,
            open_time,
            open_time - prev_time as duration
        FROM ordered
        WHERE open_time - prev_time > interval '{min_gap_minutes} minutes'
        ORDER BY prev_time ASC;
    """)

    with engine.connect() as conn:
        rows = conn.execute(
            query,
            {
                "symbol": symbol,
                "exchange": exchange,
                "category": category,
                "interval": interval,
            },
        ).fetchall()

    return [(r[0], r[1], r[2]) for r in rows]


def _bulk_insert_buffer(buffer: io.StringIO, count: int) -> None:
    """
    Load a CSV buffer of candles into TimescaleDB using fast COPY.
    """
    if count == 0:
        return
    buffer.seek(0)
    with engine.connect() as conn:
        raw_conn = conn.connection
        with raw_conn.cursor() as cur:
            cur.execute("""
                CREATE TEMP TABLE temp_gap_klines (
                    exchange VARCHAR(20),
                    category VARCHAR(20),
                    symbol VARCHAR(50),
                    interval VARCHAR(10),
                    open_time TIMESTAMPTZ,
                    open_price NUMERIC(24,8),
                    high_price NUMERIC(24,8),
                    low_price NUMERIC(24,8),
                    close_price NUMERIC(24,8),
                    volume NUMERIC(32,8),
                    turnover NUMERIC(36,8)
                ) ON COMMIT DROP;
            """)
            with cur.copy("COPY temp_gap_klines FROM STDIN WITH (FORMAT CSV)") as copy_stream:
                copy_stream.write(buffer.getvalue())

            cur.execute("""
                INSERT INTO klines (
                    exchange, category, symbol, interval,
                    open_time, open_price, high_price, low_price, close_price, volume, turnover
                )
                SELECT 
                    exchange, category, symbol, interval,
                    open_time, open_price, high_price, low_price, close_price, volume, turnover
                FROM temp_gap_klines
                ON CONFLICT (exchange, category, symbol, interval, open_time) DO NOTHING;
            """)
        raw_conn.commit()


def fetch_kline_page(
    category: str,
    symbol: str,
    interval: str,
    start_ms: int,
    end_ms: int,
    limit: int = 1000,
    max_retries: int = 3,
) -> list[list[str]]:
    """
    Fetch a single page of klines from Bybit REST API with retry backoff.
    """
    url = (
        f"{BYBIT_KLINE_API}?category={category}&symbol={symbol}"
        f"&interval={interval}&start={start_ms}&end={end_ms}&limit={limit}"
    )

    req = urllib.request.Request(
        url,
        headers={"User-Agent": "Mozilla/5.0 (MarketGapFiller/1.0)"},
    )

    for attempt in range(max_retries):
        try:
            with urllib.request.urlopen(req, timeout=12) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                if data.get("retCode") == 0:
                    return data.get("result", {}).get("list", [])
                else:
                    logger.warning(
                        "Bybit API returned retCode=%s: %s",
                        data.get("retCode"),
                        data.get("retMsg"),
                    )
        except Exception as exc:
            logger.warning(
                "Attempt %d/%d failed fetching klines: %s",
                attempt + 1,
                max_retries,
                exc,
            )
            time.sleep(1.5 * (attempt + 1))

    return []


def fill_gap(
    gap_start: datetime,
    gap_end: datetime,
    symbol: str = "BTCUSDT",
    exchange: str = "bybit",
    category: str = "linear",
    interval: str = "1",
    step_minutes: int = 1,
) -> int:
    """
    Fill a specific gap by paginating backwards from gap_end down to gap_start.
    """
    step_ms = step_minutes * 60 * 1000
    start_ms = int(gap_start.timestamp() * 1000) + step_ms
    end_ms = int(gap_end.timestamp() * 1000) - step_ms

    if start_ms > end_ms:
        return 0

    expected_candles = (end_ms - start_ms) // step_ms + 1
    start_iso = gap_start.strftime("%Y-%m-%d %H:%M")
    end_iso = gap_end.strftime("%Y-%m-%d %H:%M")

    print(
        f"\n[+] Rellenando hueco: {start_iso} ➔ {end_iso} "
        f"(~{expected_candles:,} velas faltantes)..."
    )

    cur_end = end_ms
    total_gap_inserted = 0
    buffer = io.StringIO()
    buffer_count = 0
    t0 = time.time()

    while cur_end >= start_ms:
        rows = fetch_kline_page(
            category=category,
            symbol=symbol,
            interval=interval,
            start_ms=start_ms,
            end_ms=cur_end,
            limit=1000,
        )

        if not rows:
            break

        # Process candles (Bybit rows: [start_time_ms, open, high, low, close, volume, turnover])
        for r in rows:
            ts_ms = int(r[0])
            if ts_ms < start_ms or ts_ms > cur_end:
                continue

            dt_utc = datetime.fromtimestamp(ts_ms / 1000, tz=timezone.utc).isoformat()
            o, h, l, c, v = r[1], r[2], r[3], r[4], r[5]
            turnover = r[6] if len(r) > 6 and r[6] else "0"

            buffer.write(f"{exchange},{category},{symbol},{interval},{dt_utc},{o},{h},{l},{c},{v},{turnover}\n")
            buffer_count += 1
            total_gap_inserted += 1

        # Periodic bulk commit every 5,000 candles to keep memory lean
        if buffer_count >= 5000:
            _bulk_insert_buffer(buffer, buffer_count)
            buffer = io.StringIO()
            buffer_count = 0

        oldest_row_ts = int(rows[-1][0])
        next_end = oldest_row_ts - step_ms

        pct = min(100.0, (total_gap_inserted / max(1, expected_candles)) * 100)
        oldest_dt_str = datetime.fromtimestamp(oldest_row_ts / 1000, tz=timezone.utc).strftime("%Y-%m-%d %H:%M")
        elapsed = max(0.1, time.time() - t0)
        speed = total_gap_inserted / elapsed

        print(
            f"\r    [⏳] Progreso: {total_gap_inserted:,}/{expected_candles:,} ({pct:.1f}%) "
            f"| Fecha actual: {oldest_dt_str} UTC | {speed:.0f} velas/s",
            end="",
            flush=True,
        )

        if next_end < start_ms or len(rows) < 1000 or oldest_row_ts <= start_ms:
            break

        cur_end = next_end
        time.sleep(0.1)  # Smooth rate limiting (~8-10 req/s, well within Bybit limits)

    # Flush remaining buffer
    if buffer_count > 0:
        _bulk_insert_buffer(buffer, buffer_count)

    elapsed_gap = time.time() - t0
    print(
        f"\r    [✓] Hueco completado: {total_gap_inserted:,} velas insertadas en {elapsed_gap:.1f}s."
    )
    return total_gap_inserted


def fill_all_gaps(
    symbol: str = "BTCUSDT",
    exchange: str = "bybit",
    category: str = "linear",
    interval: str = "1",
) -> int:
    """
    Detect all gaps and fill them sequentially until 100% continuous data is achieved.
    """
    print(f"\n==================================================================")
    print(f"[*] INICIANDO AUDITORÍA Y RELLENO DE CORTES (GAP FILLER)")
    print(f"[*] Activo: {symbol} | Exchange: {exchange} | Temporalidad: {interval}m")
    print(f"==================================================================")

    gaps = detect_gaps(
        symbol=symbol,
        exchange=exchange,
        category=category,
        interval=interval,
    )

    if not gaps:
        print("\n[★] ¡Excelente! No se detectaron cortes ni huecos temporales en los datos.")
        return 0

    print(f"\n[!] Se detectaron {len(gaps)} cortes temporales a rellenar:")
    for idx, (g_start, g_end, dur) in enumerate(gaps, 1):
        print(f"    {idx}. Del {g_start.strftime('%Y-%m-%d %H:%M')} al {g_end.strftime('%Y-%m-%d %H:%M')} (Duración: {dur})")

    t_total_start = time.time()
    total_all_inserted = 0

    for idx, (g_start, g_end, _) in enumerate(gaps, 1):
        print(f"\n--- Procesando Corte #{idx} de {len(gaps)} ---")
        inserted = fill_gap(
            gap_start=g_start,
            gap_end=g_end,
            symbol=symbol,
            exchange=exchange,
            category=category,
            interval=interval,
        )
        total_all_inserted += inserted

    total_time = time.time() - t_total_start

    # Verification audit
    print("\n------------------------------------------------------------------")
    print("[*] Ejecutando verificación final post-relleno...")
    remaining_gaps = detect_gaps(
        symbol=symbol,
        exchange=exchange,
        category=category,
        interval=interval,
    )

    if not remaining_gaps:
        print("[★] VERIFICACIÓN EXITOSA: 0 CORTES RESTANTES. CONTINUIDAD 100% PERFECTA.")
    else:
        print(f"[!] Quedan {len(remaining_gaps)} cortes pendientes (posible falta de liquidez en exchange).")

    print(f"[★] Total general: {total_all_inserted:,} velas añadidas en {total_time:.1f}s.")
    print("==================================================================\n")

    return total_all_inserted
