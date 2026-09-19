from typing import Any
from app.transformations.utils import to_datetime, to_decimal


def transform_bingx_instrument_record(
    data: dict[str, Any],
    category: str = "linear",
) -> dict[str, Any]:
    symbol = data.get("symbol", "")
    precision = data.get("pricePrecision")
    tick_size = None
    if precision is not None:
        try:
            tick_size = to_decimal(10 ** (-int(precision)))
        except Exception:
            pass

    symbol_id = None
    cid = str(data.get("contractId", ""))
    if cid.isdigit():
        symbol_id = int(cid)

    return {
        "exchange": "bingx",
        "category": category,
        "symbol": symbol,
        "contract_type": "LinearPerpetual",
        "status": "Trading" if data.get("status") == 1 else "Closed",
        "base_coin": data.get("asset") or symbol.split("-")[0],
        "quote_coin": data.get("currency") or "USDT",
        "launch_time": to_datetime(data.get("launchTime")),
        "delivery_time": None,
        "delivery_fee_rate": to_decimal(data.get("feeRate")),
        "price_scale": int(precision) if precision is not None else None,
        "min_leverage": None,
        "max_leverage": None,
        "leverage_step": None,
        "min_price": None,
        "max_price": None,
        "tick_size": tick_size,
        "max_order_qty": None,
        "min_order_qty": to_decimal(data.get("tradeMinQuantity")),
        "qty_step": to_decimal(data.get("size")),
        "post_only_max_order_qty": None,
        "max_mkt_order_qty": None,
        "min_notional_value": to_decimal(data.get("tradeMinUSDT")),
        "unified_margin_trade": True,
        "funding_interval": 480,
        "settle_coin": data.get("currency") or "USDT",
        "copy_trading": "1",
        "upper_funding_rate": to_decimal("0.0030"),
        "lower_funding_rate": to_decimal("-0.0030"),
        "is_pre_listing": False,
        "pre_listing_info": None,
        "risk_parameters": None,
        "display_name": data.get("displayName") or symbol,
        "symbol_type": "crypto",
        "forbid_upl_withdrawal": False,
        "symbol_id": symbol_id,
        "raw_payload": data,
    }


def transform_bingx_instrument_list(
    records: list[dict[str, Any]],
    category: str = "linear",
) -> list[dict[str, Any]]:
    return [
        transform_bingx_instrument_record(record, category)
        for record in records
        if record.get("symbol")
    ]
