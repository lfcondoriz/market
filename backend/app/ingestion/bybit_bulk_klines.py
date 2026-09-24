import gzip
import io
import logging
import re
import time
import urllib.request
from typing import Any
from urllib.error import HTTPError

from sqlalchemy import text
from app.db.connection import engine

logger = logging.getLogger(__name__)

BASE_PUBLIC_URL = "https://public.bybit.com/kline_for_metatrader4"


def get_available_bulk_years(symbol: str) -> list[str]:
    """
    Fetch the list of available years for a symbol from Bybit public archive.
    """
    url = f"{BASE_PUBLIC_URL}/{symbol}/"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            html = resp.read().decode("utf-8")
            years = re.findall(r'href="(\d{4})/"', html)
            return sorted(list(set(years)))
    except Exception as exc:
        logger.warning("Could not fetch available bulk years for %s: %s", symbol, exc)
        return []


def get_available_monthly_files(symbol: str, year: str) -> list[str]:
    """
    Fetch available monthly 1-minute kline files for a given symbol and year.
    """
    url = f"{BASE_PUBLIC_URL}/{symbol}/{year}/"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            html = resp.read().decode("utf-8")
            # Files match: BTCUSDT_1_YYYY-MM-DD_YYYY-MM-DD.csv.gz
            pattern = rf'href="({symbol}_1_\d{{4}}-\d{{2}}-\d{{2}}_\d{{4}}-\d{{2}}-\d{{2}}\.csv\.gz)"'
            files = re.findall(pattern, html)
            return sorted(list(set(files)))
    except Exception as exc:
        logger.warning("Could not fetch monthly files for %s (%s): %s", symbol, year, exc)
        return []


def ingest_monthly_csv_gz(
    file_url: str,
    symbol: str,
    category: str = "linear",
    exchange: str = "bybit",
) -> int:
    """
    Stream download and bulk-load a monthly 1-minute CSV.GZ archive into TimescaleDB.
    """
    req = urllib.request.Request(file_url, headers={"User-Agent": "Mozilla/5.0"})
    buffer = io.StringIO()
    count = 0

    with urllib.request.urlopen(req, timeout=30) as resp:
        with gzip.GzipFile(fileobj=resp) as gz:
            for line in gz:
                parts = line.decode("utf-8").strip().split(",")
                if len(parts) < 6:
                    continue
                # Bybit MT4 format: 'YYYY.MM.DD HH:MM' -> 'YYYY-MM-DD HH:MM:00+00'
                dt = parts[0].replace(".", "-") + ":00+00"
                o, h, l, c, v = parts[1:6]
                buffer.write(f"{exchange},{category},{symbol},1,{dt},{o},{h},{l},{c},{v}\n")
                count += 1

    if count == 0:
        return 0

    buffer.seek(0)

    # Bulk insert into klines via temporary staging table with ON CONFLICT DO NOTHING
    with engine.connect() as conn:
        raw_conn = conn.connection
        with raw_conn.cursor() as cur:
            cur.execute("""
                CREATE TEMP TABLE temp_klines (
                    exchange VARCHAR(20),
                    category VARCHAR(20),
                    symbol VARCHAR(50),
                    interval VARCHAR(10),
                    open_time TIMESTAMPTZ,
                    open_price NUMERIC,
                    high_price NUMERIC,
                    low_price NUMERIC,
                    close_price NUMERIC,
                    volume NUMERIC
                ) ON COMMIT DROP;
            """)
            with cur.copy("COPY temp_klines FROM STDIN WITH (FORMAT CSV)") as copy_stream:
                copy_stream.write(buffer.getvalue())

            cur.execute("""
                INSERT INTO klines (
                    exchange, category, symbol, interval,
                    open_time, open_price, high_price, low_price, close_price, volume
                )
                SELECT 
                    exchange, category, symbol, interval,
                    open_time, open_price, high_price, low_price, close_price, volume
                FROM temp_klines
                ON CONFLICT (exchange, category, symbol, interval, open_time) DO NOTHING;
            """)
        raw_conn.commit()

    return count


def ingest_bybit_bulk_history(
    symbol: str = "BTCUSDT",
    category: str = "linear",
    exchange: str = "bybit",
    start_year: int | None = None,
    end_year: int | None = None,
) -> int:
    """
    High-performance batch ingestion of multi-year 1-minute historical candles from Bybit public archives.
    """
    available_years = get_available_bulk_years(symbol)
    if not available_years:
        print(f"[!] No se encontraron archivos masivos públicos para {symbol} en Bybit.")
        return 0

    target_years = [
        y for y in available_years
        if (start_year is None or int(y) >= start_year) and
           (end_year is None or int(y) <= end_year)
    ]

    print(f"[*] Iniciando ingesta masiva (Cold Data) para {symbol} (Años: {', '.join(target_years)})...")
    total_inserted = 0
    t_start = time.time()

    for year in target_years:
        files = get_available_monthly_files(symbol, year)
        print(f"\n[+] Año {year}: {len(files)} archivos mensuales disponibles.")

        for f_name in files:
            t0 = time.time()
            f_url = f"{BASE_PUBLIC_URL}/{symbol}/{year}/{f_name}"
            # Extract month string e.g. '2023-01' from file name
            month_match = re.search(r"(\d{4}-\d{2})", f_name)
            month_str = month_match.group(1) if month_match else f_name

            try:
                inserted = ingest_monthly_csv_gz(
                    file_url=f_url,
                    symbol=symbol,
                    category=category,
                    exchange=exchange,
                )
                total_inserted += inserted
                elapsed = time.time() - t0
                print(
                    f"  [✓] {symbol} ({month_str}): {inserted:,} velas 1m cargadas en {elapsed:.2f}s "
                    f"(Total acumulado: {total_inserted:,})"
                )
            except Exception as exc:
                print(f"  [!] Error procesando {f_name}: {exc}")

    total_time = time.time() - t_start
    print(
        f"\n[★] Ingesta masiva finalizada para {symbol}: {total_inserted:,} velas cargadas en {total_time:.1f}s."
    )
    return total_inserted
