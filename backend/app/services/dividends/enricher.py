from app.models.dividend import Dividend
from app.schemas.dividend import DividendItemResponse


def enrich_dividend_item(
    item: DividendItemResponse,
    bybit_prices: dict[str, tuple[float, float | None, float | None]],
    bingx_prices: dict[str, tuple[float, float | None, float | None]],
    bingx_status_map: dict[str, str],
) -> DividendItemResponse:
    """
    Enriches a DividendItemResponse with live/cached pricing metrics and exchange status.
    """
    if item.bybit_symbol:
        b_info = bybit_prices.get(item.bybit_symbol.upper())
        if b_info:
            item.bybit_price = b_info[0]
            item.bybit_pnl_pct = b_info[1]
            item.bybit_volume_24h = b_info[2]

    if item.bingx_symbol:
        bx_info = (
            bingx_prices.get(item.bingx_symbol)
            or (bingx_prices.get(item.symbol) if item.symbol else None)
            or (bingx_prices.get(f"{item.symbol}USDT") if item.symbol else None)
        )
        if bx_info:
            item.bingx_price = bx_info[0]
            item.bingx_pnl_pct = bx_info[1]
            item.bingx_volume_24h = bx_info[2]

        item.bingx_status = bingx_status_map.get(item.bingx_symbol)

    return item


def dividend_model_to_response(
    row: Dividend,
    bybit_prices: dict[str, tuple[float, float | None, float | None]],
    bingx_prices: dict[str, tuple[float, float | None, float | None]],
    bingx_status_map: dict[str, str],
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
    return enrich_dividend_item(item, bybit_prices, bingx_prices, bingx_status_map)
