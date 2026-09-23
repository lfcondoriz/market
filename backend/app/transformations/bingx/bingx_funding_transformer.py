from typing import Any
from app.transformations.bingx.bingx_instruments_transformer import to_canonical_bingx_symbol
from app.transformations.utils import to_datetime, to_decimal


def transform_bingx_funding_record(
    data: dict[str, Any],
    category: str = "linear",
    canonical_symbol: str | None = None,
) -> dict[str, Any]:
    raw_symbol = data.get("symbol")
    funding_rate = to_decimal(data.get("fundingRate"))
    # In BingX, fundingTime is in milliseconds
    funding_time = data.get("fundingTime") or data.get("fundingRateTimestamp")
    funding_rate_timestamp = to_datetime(funding_time)

    if raw_symbol is None and canonical_symbol is None:
        raise ValueError("Missing symbol in BingX funding rate payload")

    target_symbol = canonical_symbol or (to_canonical_bingx_symbol(raw_symbol) if raw_symbol else None)

    if not target_symbol:
        raise ValueError("Could not determine canonical symbol for BingX funding rate")

    if funding_rate is None:
        raise ValueError(f"Missing fundingRate for symbol={target_symbol}")

    if funding_rate_timestamp is None:
        raise ValueError(f"Missing fundingTime for symbol={target_symbol}")

    return {
        "exchange": "bingx",
        "category": category,
        "symbol": target_symbol,
        "funding_rate": funding_rate,
        "funding_rate_timestamp": funding_rate_timestamp,
        "settlement_timestamp": funding_rate_timestamp,
        "raw_payload": data,
    }


def transform_bingx_funding_list(
    records: list[dict[str, Any]],
    category: str = "linear",
    canonical_symbol: str | None = None,
) -> list[dict[str, Any]]:
    return [
        transform_bingx_funding_record(record, category, canonical_symbol=canonical_symbol)
        for record in records
    ]
