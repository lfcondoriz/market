from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from app.transformations.utils import to_datetime, to_decimal


def transform_binance_instrument(
    raw: dict[str, Any],
    funding_interval_minutes: int = 480,
) -> dict[str, Any] | None:
    """
    Transform raw Binance symbol specification into canonical Instrument dictionary.
    Filters for PERPETUAL contracts only.
    """
    contract_type = raw.get("contractType")
    if contract_type != "PERPETUAL":
        return None

    symbol = raw.get("symbol", "").upper().strip()
    status_raw = raw.get("status", "")
    status = "Trading" if status_raw == "TRADING" else "Settled"

    base_coin = raw.get("baseAsset", "").upper().strip()
    quote_coin = raw.get("quoteAsset", "").upper().strip()

    # Filters extraction (PRICE_FILTER, LOT_SIZE)
    filters = {f.get("filterType"): f for f in raw.get("filters", [])}
    price_filter = filters.get("PRICE_FILTER", {})
    lot_filter = filters.get("LOT_SIZE", {})

    min_price = price_filter.get("minPrice")
    max_price = price_filter.get("maxPrice")
    tick_size = price_filter.get("tickSize")

    min_order_qty = lot_filter.get("minQty")
    max_order_qty = lot_filter.get("maxQty")
    qty_step = lot_filter.get("stepSize")

    return {
        "exchange": "binance",
        "category": "linear",
        "symbol": symbol,
        "contract_type": "linear",
        "status": status,
        "base_coin": base_coin,
        "quote_coin": quote_coin,
        "symbol_type": "crypto",
        "funding_interval": funding_interval_minutes,
        "min_price": str(min_price) if min_price else None,
        "max_price": str(max_price) if max_price else None,
        "tick_size": str(tick_size) if tick_size else None,
        "min_order_qty": str(min_order_qty) if min_order_qty else None,
        "max_order_qty": str(max_order_qty) if max_order_qty else None,
        "qty_step": str(qty_step) if qty_step else None,
        "raw_payload": raw,
    }


def transform_binance_funding_record(
    raw: dict[str, Any],
    category: str = "linear",
) -> dict[str, Any]:
    """
    Transform a single raw Binance fundingRate entry into a canonical FundingRate dictionary.
    """
    symbol = raw.get("symbol", "").upper().strip()
    if not symbol:
        raise ValueError("Missing symbol in Binance funding rate record")

    funding_rate = to_decimal(raw.get("fundingRate"))
    if funding_rate is None:
        raise ValueError(f"Missing fundingRate in Binance record for symbol={symbol}")

    funding_time_ms = raw.get("fundingTime")
    if not funding_time_ms:
        raise ValueError(f"Missing fundingTime in Binance record for symbol={symbol}")

    funding_rate_timestamp = to_datetime(funding_time_ms)
    if not funding_rate_timestamp:
        raise ValueError(f"Could not parse fundingTime={funding_time_ms} into datetime")

    return {
        "exchange": "binance",
        "category": category,
        "symbol": symbol,
        "funding_rate": funding_rate,
        "funding_rate_timestamp": funding_rate_timestamp,
        "settlement_timestamp": funding_rate_timestamp,
        "raw_payload": raw,
    }


def transform_binance_kline(
    raw_bar: list[Any],
    symbol: str,
    interval: str = "1h",
    category: str = "linear",
) -> dict[str, Any]:
    """
    Transform raw Binance kline bar [open_time, open, high, low, close, volume, close_time, quote_volume, ...]
    into a canonical Kline dictionary.
    """
    open_time_ms = int(raw_bar[0])
    open_time_sec = open_time_ms // 1000
    dt_iso = datetime.fromtimestamp(open_time_sec, tz=timezone.utc)

    return {
        "exchange": "binance",
        "symbol": symbol.upper().strip(),
        "category": category,
        "interval": interval,
        "start_time": open_time_sec,
        "timestamp_iso": dt_iso,
        "open_price": Decimal(str(raw_bar[1])),
        "high_price": Decimal(str(raw_bar[2])),
        "low_price": Decimal(str(raw_bar[3])),
        "close_price": Decimal(str(raw_bar[4])),
        "volume": Decimal(str(raw_bar[5])),
        "turnover": Decimal(str(raw_bar[7])),
    }
