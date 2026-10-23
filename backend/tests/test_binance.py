from decimal import Decimal
from datetime import datetime, timezone
import pytest

from app.transformations.binance.binance_transformer import (
    transform_binance_funding_record,
    transform_binance_instrument,
    transform_binance_kline,
)


def test_transform_binance_instrument():
    raw = {
        "symbol": "BTCUSDT",
        "contractType": "PERPETUAL",
        "status": "TRADING",
        "baseAsset": "BTC",
        "quoteAsset": "USDT",
        "filters": [
            {"filterType": "PRICE_FILTER", "minPrice": "0.10", "maxPrice": "1000000", "tickSize": "0.10"},
            {"filterType": "LOT_SIZE", "minQty": "0.001", "maxQty": "1000", "stepSize": "0.001"},
        ],
    }
    transformed = transform_binance_instrument(raw, funding_interval_minutes=480)
    assert transformed is not None
    assert transformed["exchange"] == "binance"
    assert transformed["symbol"] == "BTCUSDT"
    assert transformed["status"] == "Trading"
    assert transformed["base_coin"] == "BTC"
    assert transformed["quote_coin"] == "USDT"
    assert transformed["symbol_type"] == "crypto"
    assert transformed["funding_interval"] == 480
    assert transformed["tick_size"] == "0.10"
    assert transformed["min_order_qty"] == "0.001"


def test_transform_binance_instrument_non_perpetual():
    raw = {
        "symbol": "BTCUSD_241227",
        "contractType": "CURRENT_QUARTER",
        "status": "TRADING",
    }
    assert transform_binance_instrument(raw) is None


def test_transform_binance_funding_record():
    raw = {
        "symbol": "BTCUSDT",
        "fundingRate": "0.00010000",
        "fundingTime": 1792656000000,
        "markPrice": "81649.44",
    }
    record = transform_binance_funding_record(raw, category="linear")
    assert record["exchange"] == "binance"
    assert record["symbol"] == "BTCUSDT"
    assert record["funding_rate"] == Decimal("0.00010000")
    assert record["funding_rate_timestamp"] == datetime.fromtimestamp(1792656000, tz=timezone.utc)


def test_transform_binance_kline():
    raw_bar = [
        1792656000000,  # open time
        "81200.0",      # open
        "81500.0",      # high
        "81100.0",      # low
        "81450.0",      # close
        "123.45",       # volume
        1792659599999,  # close time
        "10050000.0",   # quote asset volume (turnover)
    ]
    kline = transform_binance_kline(raw_bar, symbol="BTCUSDT", interval="1h")
    assert kline["exchange"] == "binance"
    assert kline["symbol"] == "BTCUSDT"
    assert kline["open_price"] == Decimal("81200.0")
    assert kline["close_price"] == Decimal("81450.0")
    assert kline["turnover"] == Decimal("10050000.0")
