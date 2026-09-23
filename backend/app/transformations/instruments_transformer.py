from typing import Any

from app.transformations.utils import to_datetime, to_decimal


def transform_instrument_record(
    data: dict[str, Any],
    category: str,
    exchange: str = "bybit",
) -> dict[str, Any]:
    leverage = data.get("leverageFilter") or {}
    price = data.get("priceFilter") or {}
    lot = data.get("lotSizeFilter") or {}

    contract_type = data.get("contractType")
    if not contract_type:
        contract_type = "Spot" if category.lower() == "spot" else "LinearPerpetual"

    price_scale_raw = data.get("priceScale")
    price_scale = (
        int(price_scale_raw)
        if price_scale_raw is not None and str(price_scale_raw).isdigit()
        else None
    )

    symbol_id_raw = data.get("symbolId")
    symbol_id = (
        int(symbol_id_raw)
        if symbol_id_raw is not None and str(symbol_id_raw).isdigit()
        else None
    )

    return {
        "exchange": exchange,
        "category": category,
        "symbol": data["symbol"],
        "contract_type": contract_type,
        "status": data.get("status", "Trading"),
        "base_coin": data.get("baseCoin", ""),
        "quote_coin": data.get("quoteCoin", ""),
        "launch_time": to_datetime(data.get("launchTime")),
        "delivery_time": to_datetime(data.get("deliveryTime")),
        "delivery_fee_rate": to_decimal(data.get("deliveryFeeRate")),
        "price_scale": price_scale,
        "min_leverage": to_decimal(leverage.get("minLeverage")),
        "max_leverage": to_decimal(leverage.get("maxLeverage")),
        "leverage_step": to_decimal(leverage.get("leverageStep")),
        "min_price": to_decimal(price.get("minPrice")),
        "max_price": to_decimal(price.get("maxPrice")),
        "tick_size": to_decimal(price.get("tickSize")),
        "max_order_qty": to_decimal(lot.get("maxOrderQty")),
        "min_order_qty": to_decimal(lot.get("minOrderQty")),
        "qty_step": to_decimal(lot.get("qtyStep") or lot.get("basePrecision")),
        "post_only_max_order_qty": to_decimal(
            lot.get("postOnlyMaxOrderQty")
        ),
        "max_mkt_order_qty": to_decimal(lot.get("maxMktOrderQty") or lot.get("maxMarketOrderQty")),
        "min_notional_value": to_decimal(lot.get("minNotionalValue") or lot.get("minOrderAmt")),
        "unified_margin_trade": data.get("unifiedMarginTrade"),
        "funding_interval": data.get("fundingInterval"),
        "settle_coin": data.get("settleCoin"),
        "copy_trading": data.get("copyTrading"),
        "upper_funding_rate": to_decimal(data.get("upperFundingRate")),
        "lower_funding_rate": to_decimal(data.get("lowerFundingRate")),
        "is_pre_listing": bool(data.get("isPreListing") is True),
        "pre_listing_info": data.get("preListingInfo"),
        "risk_parameters": data.get("riskParameters"),
        "display_name": data.get("displayName"),
        "symbol_type": data.get("symbolType"),
        "forbid_upl_withdrawal": data.get("forbidUplWithdrawal"),
        "symbol_id": symbol_id,
        "raw_payload": data,
    }


def transform_instrument_list(
    records: list[dict[str, Any]],
    category: str,
    exchange: str = "bybit",
) -> list[dict[str, Any]]:
    return [
        transform_instrument_record(record, category, exchange=exchange)
        for record in records
    ]
