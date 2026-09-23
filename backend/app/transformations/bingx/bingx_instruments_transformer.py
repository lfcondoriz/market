import re
from typing import Any
from app.transformations.utils import to_datetime, to_decimal

KNOWN_ETFS = {
    "ARKK", "BIL", "BITO", "BITX", "BOIL", "BOTZ", "BOTUS", "BUG", "CIBR", "CONL",
    "COPX", "CSOPSAMSUNG2L", "CSOPSKHYNIX2L", "CSOPSAMSUNG", "CSOPSKHYNIX", "DRAM",
    "EEM", "EFA", "ETHA", "EWT", "EWZ", "EWJ", "EWY", "FNGU", "FXI", "GDX", "GDXJ",
    "GDXUS", "GLD", "GSG", "HYG", "IBIT", "IEF", "IEMG", "IGV", "INDA", "INTW",
    "IWM", "IYF", "KODEX200", "KORU", "KSTR", "KWEB", "LQD", "LYTE", "MAGS", "MSFU",
    "MSTU", "MSTX", "MSTZ", "MUU", "MVLL", "NBIL", "NCLD", "NVDL", "NUGT", "OIH",
    "QQQ", "RAM", "RAMUS", "REMX", "SCHD", "SGOV", "SIL", "SILJ", "SKDD", "SKUU",
    "SLV", "SMH", "SMHUS", "SNXX", "SOXL", "SOXQ", "SOXS", "SOXX", "SPCH", "SPXL",
    "SPY", "SPYM", "SQQQ", "SSPC", "TBT", "TLT", "TMF", "TNA", "TQQQ", "TSLL",
    "TZA", "UCO", "UDOW", "UPRO", "URA", "URNM", "USHY", "USO", "UVXY", "VFH",
    "VGK", "VGT", "VUG", "VWO", "XBI", "XLB", "XLE", "XLF", "XLI", "XLK", "XLP",
    "XLU", "XLV", "XLY", "XOP", "VOO", "VTI", "VT", "VEA", "DIA", "IVV", "IEI",
    "SHY", "AGG", "BND", "JNK", "XLRE", "XME", "IBB", "SVXY", "VIXY", "SSO"
}


def classify_bingx_symbol(symbol: str, display_name: str | None = None) -> tuple[str, str]:
    """
    Returns (symbol_type, clean_base_coin) for a BingX contract.
    symbol_type in ('ETF', 'stock', 'commodity', 'index', 'forex', 'crypto')
    """
    if symbol.startswith("NCSK"):
        ticker = ""
        if display_name and "-" in display_name:
            ticker = display_name.split("-")[0].upper().strip()
        if not ticker:
            m = re.match(r"^NCSK(.+?)2[A-Z]{3}-USDT$", symbol)
            if m:
                ticker = m.group(1).upper()
            else:
                clean = re.sub(r"^NCSK", "", symbol)
                clean = re.sub(r"2[A-Z]{3}-USDT$", "", clean)
                ticker = re.sub(r"-?USDT$", "", clean).upper()

        if ticker in KNOWN_ETFS or ticker.endswith(("2L", "2S", "3L", "3S")):
            return "ETF", ticker
        return "stock", ticker
    elif symbol.startswith("NCCO"):
        base = display_name.split("-")[0] if display_name and "-" in display_name else symbol
        return "commodity", base
    elif symbol.startswith("NCSI"):
        base = display_name.split("-")[0] if display_name and "-" in display_name else symbol
        return "index", base
    elif symbol.startswith("NCFX"):
        base = display_name.split("-")[0] if display_name and "-" in display_name else symbol
        return "forex", base
    else:
        base = symbol.split("-")[0]
        return "crypto", base


def to_canonical_bingx_symbol(raw_symbol: str, display_name: str | None = None) -> str:
    """
    Transforms any raw BingX contract name (e.g. 'NCSKNVDA2USD-USDT', 'BTC-USDT', 'NVDA-USDT')
    to universal canonical format 'NVDAUSDT', 'BTCUSDT'.
    """
    s = raw_symbol.strip().upper()
    if not s:
        return ""
    if s.startswith("NCSK"):
        if display_name and "-" in display_name:
            ticker = display_name.split("-")[0].upper().strip()
            return f"{ticker}USDT"
        m = re.match(r"^NCSK(.+?)2[A-Z]{3}-USDT$", s)
        if m:
            return f"{m.group(1)}USDT"
        clean = re.sub(r"^NCSK", "", s)
        clean = re.sub(r"2[A-Z]{3}-USDT$", "", clean)
        clean = re.sub(r"-?USDT$", "", clean)
        return f"{clean}USDT"
    elif s.startswith(("NCCO", "NCSI", "NCFX")):
        clean = re.sub(r"^NC[A-Z]{2}", "", s)
        return clean.replace("-", "")
    return s.replace("-", "")


def transform_bingx_instrument_record(
    data: dict[str, Any],
    category: str = "linear",
) -> dict[str, Any]:
    raw_symbol = data.get("symbol", "")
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

    raw_display_name = data.get("displayName") or raw_symbol
    symbol_type, clean_base = classify_bingx_symbol(raw_symbol, raw_display_name)
    base_coin = (clean_base or data.get("asset") or raw_symbol.split("-")[0]).upper().replace("-", "").strip()
    quote_coin = (data.get("currency") or "USDT").upper().strip()
    canonical_symbol = f"{base_coin}{quote_coin}"

    return {
        "exchange": "bingx",
        "category": category,
        "symbol": canonical_symbol,
        "api_symbol": raw_symbol,
        "contract_type": "LinearPerpetual",
        "status": "Trading" if data.get("status") == 1 else ("Paused" if data.get("status") == 25 else "Closed"),
        "base_coin": base_coin,
        "quote_coin": quote_coin,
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
        "settle_coin": quote_coin,
        "copy_trading": "1",
        "upper_funding_rate": to_decimal("0.0030"),
        "lower_funding_rate": to_decimal("-0.0030"),
        "is_pre_listing": False,
        "pre_listing_info": None,
        "risk_parameters": None,
        "display_name": canonical_symbol,
        "symbol_type": symbol_type,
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

