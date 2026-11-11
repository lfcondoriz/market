from datetime import datetime, timezone
from decimal import Decimal


def to_datetime(value: str | int | None) -> datetime | None:
    if not value or value == "0":
        return None

    # Truncate fractional milliseconds to integer seconds to avoid microsecond jitter
    ts_seconds = int(value) // 1000
    return datetime.fromtimestamp(
        ts_seconds,
        tz=timezone.utc,
    )


def to_decimal(value: str | int | float | None) -> Decimal | None:
    if value in (None, ""):
        return None

    return Decimal(str(value))
