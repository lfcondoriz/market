from app.models.dividend import Dividend
from app.schemas.dividend import DividendItemResponse


def enrich_dividend_item(
    item: DividendItemResponse,
    bybit_prices: dict[str, tuple[float, float | None, float | None]],
    bingx_prices: dict[str, tuple[float, float | None, float | None]],
    bingx_status_map: dict[str, str],
    closed_bybit: set[str] | None = None,
    closed_bingx: set[str] | None = None,
    bingx_regime_map: dict[str, dict[str, object]] | None = None,
    is_us_market_open: bool = False,
) -> DividendItemResponse:
    """
    Enriches a DividendItemResponse with live/cached pricing metrics, exchange status,
    and individual trading schedule regime (24/7 vs closes at 18:00 hs ART).
    """
    if item.bybit_symbol:
        b_key = item.bybit_symbol.upper()
        b_info = bybit_prices.get(b_key) or bybit_prices.get(item.symbol) or bybit_prices.get(f"{item.symbol}USDT")
        if b_info:
            item.bybit_price = b_info[0]
            item.bybit_pnl_pct = b_info[1]
            item.bybit_volume_24h = b_info[2]
            if closed_bybit and (b_key in closed_bybit or item.symbol in closed_bybit or f"{item.symbol}USDT" in closed_bybit):
                item.bybit_is_closed = True

    if item.bingx_symbol:
        bx_key = item.bingx_symbol.upper()
        bx_info = (
            bingx_prices.get(item.bingx_symbol)
            or bingx_prices.get(bx_key)
            or (bingx_prices.get(item.symbol) if item.symbol else None)
            or (bingx_prices.get(f"{item.symbol}USDT") if item.symbol else None)
        )
        if bx_info:
            item.bingx_price = bx_info[0]
            item.bingx_pnl_pct = bx_info[1]
            item.bingx_volume_24h = bx_info[2]
            if closed_bingx and (bx_key in closed_bingx or item.bingx_symbol in closed_bingx or item.symbol in closed_bingx or f"{item.symbol}USDT" in closed_bingx):
                item.bingx_is_closed = True

        item.bingx_status = bingx_status_map.get(item.bingx_symbol)

    # Trading Schedule Regime & Live Open State determination
    if item.bybit_symbol:
        # Bybit stock perps operate 24/7 continuously
        item.trading_regime = "24_7"
        item.trading_regime_label = "Opera 24/7"
        item.is_currently_open = True
    elif item.bingx_symbol and bingx_regime_map:
        bx_key = item.bingx_symbol.upper()
        reg_info = (
            bingx_regime_map.get(bx_key)
            or bingx_regime_map.get(item.symbol.upper())
            or bingx_regime_map.get(f"{item.symbol.upper()}USDT")
        )
        if reg_info:
            item.trading_regime = str(reg_info.get("trading_regime") or "market_hours")
            item.trading_regime_label = str(reg_info.get("trading_regime_label") or "Cierra 18h")
            item.is_currently_open = bool(reg_info.get("is_currently_open"))
            st = str(reg_info.get("bingx_status") or item.bingx_status or "Trading")
            item.bingx_status = st
            item.has_regime_changed = bool(reg_info.get("has_regime_changed"))
            item.regime_change_note = str(reg_info["regime_change_note"]) if reg_info.get("regime_change_note") else None
            if st == "Closed":
                item.bingx_is_closed = True
        else:
            item.trading_regime = "market_hours"
            item.trading_regime_label = "Cierra 18h"
            item.is_currently_open = is_us_market_open
    else:
        item.trading_regime = "market_hours"
        item.trading_regime_label = "Cierra 18:00 hs"
        item.is_currently_open = is_us_market_open

    item.is_market_closed = not item.is_currently_open
    return item


def dividend_model_to_response(
    row: Dividend,
    bybit_prices: dict[str, tuple[float, float | None, float | None]],
    bingx_prices: dict[str, tuple[float, float | None, float | None]],
    bingx_status_map: dict[str, str],
    closed_bybit: set[str] | None = None,
    closed_bingx: set[str] | None = None,
    bingx_regime_map: dict[str, dict[str, object]] | None = None,
    is_us_market_open: bool = False,
) -> DividendItemResponse:
    """
    Converts a database Dividend model instance into an enriched DividendItemResponse.
    """
    item = DividendItemResponse(
        id=row.id,
        symbol=row.symbol,
        company_name=row.company_name,
        bybit_symbol=row.bybit_symbol,
        bingx_symbol=row.bingx_symbol,
        quantfury_symbol=row.quantfury_symbol,
        asset_type=row.asset_type or "stock",
        dividend_type=row.dividend_type or "Cash",
        amount=float(row.amount),
        currency=row.currency or "USD",
        ex_dividend_date=row.ex_dividend_date,
        record_date=row.record_date,
        payment_date=row.payment_date,
        announcement_date=row.announcement_date,
        indicated_annual_dividend=float(row.indicated_annual_dividend) if row.indicated_annual_dividend else None,
        dividend_yield_pct=float(row.dividend_yield_pct) if row.dividend_yield_pct else None,
        frequency=row.frequency,
    )
    return enrich_dividend_item(
        item,
        bybit_prices,
        bingx_prices,
        bingx_status_map,
        closed_bybit,
        closed_bingx,
        bingx_regime_map,
        is_us_market_open,
    )
