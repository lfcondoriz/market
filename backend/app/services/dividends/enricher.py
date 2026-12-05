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
    bybit_status_map: dict[str, dict[str, str | None]] | None = None,
    quantfury_status_map: dict[str, dict[str, str | None]] | None = None,
) -> DividendItemResponse:
    """
    Enriches a DividendItemResponse with live/cached pricing metrics, exchange status,
    delisting notices (BingX, Bybit, Quantfury), and trading schedule regime.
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

        if bybit_status_map:
            b_st_info = (
                bybit_status_map.get(b_key)
                or bybit_status_map.get(f"{item.symbol.upper()}USDT")
                or bybit_status_map.get(item.symbol.upper())
            )
            if b_st_info:
                b_st = b_st_info.get("status")
                item.bybit_status = b_st
                item.bybit_delisted_at = b_st_info.get("delisted_at")
                item.bybit_scheduled_delist_at = b_st_info.get("scheduled_delist_at")
                item.bybit_close_only_at = b_st_info.get("close_only_at")
                item.bybit_delist_notice_url = b_st_info.get("delist_notice_url")
                if b_st == "Delisted":
                    item.bybit_is_closed = True
                    item.bybit_price = None
                    item.bybit_pnl_pct = None
                    item.bybit_volume_24h = None

    if item.quantfury_symbol and quantfury_status_map:
        q_key = item.quantfury_symbol.upper()
        q_st_info = (
            quantfury_status_map.get(q_key)
            or quantfury_status_map.get(q_key.split(".")[0])
            or quantfury_status_map.get(item.symbol.upper())
        )
        if q_st_info:
            item.quantfury_status = q_st_info.get("status")
            item.quantfury_delisted_at = q_st_info.get("delisted_at")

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

    # Inspect BingX regime/status independently so dual-listed tickers also reflect BingX status
    bx_reg_info = None
    if item.bingx_symbol and bingx_regime_map:
        bx_key = item.bingx_symbol.upper()
        bx_reg_info = (
            bingx_regime_map.get(bx_key)
            or bingx_regime_map.get(item.symbol.upper())
            or bingx_regime_map.get(f"{item.symbol.upper()}USDT")
        )
        if bx_reg_info:
            st = str(bx_reg_info.get("bingx_status") or item.bingx_status or "Trading")
            item.bingx_status = st
            if bx_reg_info.get("bingx_delisted_at"):
                item.bingx_delisted_at = str(bx_reg_info["bingx_delisted_at"])
            if bx_reg_info.get("bingx_scheduled_delist_at"):
                item.bingx_scheduled_delist_at = str(bx_reg_info["bingx_scheduled_delist_at"])
            if bx_reg_info.get("bingx_close_only_at"):
                item.bingx_close_only_at = str(bx_reg_info["bingx_close_only_at"])
            if bx_reg_info.get("bingx_delist_notice_url"):
                item.bingx_delist_notice_url = str(bx_reg_info["bingx_delist_notice_url"])
            if st in ("Closed", "Suspended", "Delisted"):
                item.bingx_is_closed = True
            if st == "Delisted":
                item.bingx_price = None
                item.bingx_pnl_pct = None
                item.bingx_volume_24h = None

    # Trading Schedule Regime & Live Open State determination
    if item.bybit_symbol and item.bybit_status != "Delisted":
        # Bybit stock perps operate 24/7 continuously
        item.trading_regime = "24_7"
        item.trading_regime_label = "Opera 24/7"
        item.is_currently_open = True
    elif bx_reg_info:
        item.trading_regime = str(bx_reg_info.get("trading_regime") or "market_hours")
        item.trading_regime_label = str(bx_reg_info.get("trading_regime_label") or "Cierra 18h")
        item.is_currently_open = bool(bx_reg_info.get("is_currently_open"))
        item.has_regime_changed = bool(bx_reg_info.get("has_regime_changed"))
        item.regime_change_note = str(bx_reg_info["regime_change_note"]) if bx_reg_info.get("regime_change_note") else None
    elif item.bybit_status == "Delisted" and not item.quantfury_symbol:
        item.trading_regime = "delisted"
        item.trading_regime_label = "Deslistado"
        item.is_currently_open = False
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
    bybit_status_map: dict[str, dict[str, str | None]] | None = None,
    quantfury_status_map: dict[str, dict[str, str | None]] | None = None,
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
        bybit_status_map=bybit_status_map,
        quantfury_status_map=quantfury_status_map,
    )
