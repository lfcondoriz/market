from typing import Any
from app.transformations.utils import to_datetime, to_decimal


def transform_bingx_funding_record(
    data: dict[str, Any],
    category: str = "linear",
) -> dict[str, Any]:
    symbol = data.get("symbol")
    funding_rate = to_decimal(data.get("fundingRate"))
    # In BingX, fundingTime is in milliseconds
    funding_time = data.get("fundingTime") or data.get("fundingRateTimestamp")
    funding_rate_timestamp = to_datetime(funding_time)

    if symbol is None:
        raise ValueError("Missing symbol in BingX funding rate payload")

    if funding_rate is None:
        raise ValueError(f"Missing fundingRate for symbol={symbol}")

    if funding_rate_timestamp is None:
        raise ValueError(f"Missing fundingTime for symbol={symbol}")

    return {
        "exchange": "bingx",
        "category": category,
        "symbol": symbol,
        "funding_rate": funding_rate,
        "funding_rate_timestamp": funding_rate_timestamp,
        "settlement_timestamp": funding_rate_timestamp,
        "raw_payload": data,
    }


def transform_bingx_funding_list(
    records: list[dict[str, Any]],
    category: str = "linear",
) -> list[dict[str, Any]]:
    return [
        transform_bingx_funding_record(record, category)
        for record in records
    ]
