import re
from typing import Any
from app.transformations.utils import to_datetime, to_decimal

KNOWN_ETFS = {
    "ARKK", "ARTY", "BIL", "BITO", "BITX", "BOIL", "BOTZ", "BOTUS", "BUG", "CIBR", "CONL",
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


BINGX_NC_MAPPINGS: dict[str, str] = {
    # Commodities (NCCO)
    "NCCOGOLD2USD-USDT": "GOLD(XAU)USDT",
    "NCCOPALLADIUM2USD-USDT": "PALLADIUM(XPD)USDT",
    "NCCONICKEL2USD-USDT": "NICKEL(XNI)USDT",
    "NCCOZINC2USD-USDT": "ZINC(XZN)USDT",
    "NCCOHEATINGOIL2USD-USDT": "HEATING OILUSDT",
    "NCCOLEAD2USD-USDT": "LEAD(XPB)USDT",
    "NCCOALUMINIUM2USD-USDT": "ALUMINIUM(XAL)USDT",
    "NCCOXAG2USD-USDT": "SILVER(XAG)USDT",
    "NCCO1OILBRENT2USD-USDT": "OIL BRENTUSDT",
    "NCCO1OILWTI2USD-USDT": "OIL WTIUSDT",
    "NCCOXPT2USD-USDT": "PLATINUM(XPT)USDT",
    "NCCO7241NATGAS2USD-USDT": "NATURAL GAS(NG)USDT",
    "NCCO724COPPER2USD-USDT": "COPPERUSDT",
    "NCCOXAUAUD2USD-USDT": "XAUAUDUSDT",
    "NCCOXAUEUR2USD-USDT": "XAUEURUSDT",
    "NCCOXAUJPY2USD-USDT": "XAUJPYUSDT",
    "NCCOXAUCAD2USD-USDT": "XAUCADUSDT",
    "NCCOXAUCHF2USD-USDT": "XAUCHFUSDT",
    "NCCOXAUGBP2USD-USDT": "XAUGBPUSDT",
    "NCCOXAGJPYUSD-USDT": "XAGJPYUSDT",
    "NCCOXAGEUR2USD-USDT": "XAGEURUSDT",
    "NCCOXAUINR2USD-USDT": "XAUINRUSDT",
    "NCCOXAUSGD2USD-USDT": "XAUSGDUSDT",
    "NCCOXAUNZD2USD-USDT": "XAUNZDUSDT",
    "NCCOXAU2TRY-USDT": "XAUTRYUSDT",
    "NCCOXAUXAG2USD-USDT": "XAUXAGUSDT",

    # Indices (NCSI)
    "NCSINASDAQ1002USD-USDT": "NASDAQ100USDT",
    "NCSISP5002USD-USDT": "SP500USDT",
    "NCSINIKKEI2252USD-USDT": "NIKKEI 225USDT",
    "NCSIRUSSELL20002USD-USDT": "RUSSELL2000USDT",
    "NCSIDOWJONES2USD-USDT": "DOWJONESUSDT",
    "NCSIFLKR2USD-USDT": "FLKRUSDT",
    "NCSIEWY2USD-USDT": "EWYUSDT",
    "NCSIEWJ2USD-USDT": "EWJUSDT",
    "NCSIDXY2USD-USDT": "US DOLLAR INDEX (DXY)USDT",
    "NCSIKOSPI2USD-USDT": "KR200USDT",
    "NCSINIFTYBK2USD-USDT": "NIFTY BANKUSDT",
    "NCSINIFTY52USD-USDT": "NIFTY 50USDT",
    "NCSIGER2USD-USDT": "GER40USDT",
    "NCSIKOSPI12USD-USDT": "KOSPIUSDT",
    "NCSIH1002USD-USDT": "H100USDT",
    "NCSIB2002USD-USDT": "B200USDT",

    # Forex (NCFX)
    "NCFXEUR2JPY-USDT": "EURJPYUSDT",
    "NCFXEUR2USD-USDT": "EURUSDUSDT",
    "NCFXUSD2JPY-USDT": "USDJPYUSDT",
    "NCFXNZD2USD-USDT": "NZDUSDUSDT",
    "NCFXEUR2CAD-USDT": "EURCADUSDT",
    "NCFXGBP2JPY-USDT": "GBPJPYUSDT",
    "NCFXGBP2USD-USDT": "GBPUSDUSDT",
    "NCFXUSD2CHF-USDT": "USDCHFUSDT",
    "NCFXUSD2CAD-USDT": "USDCADUSDT",
    "NCFXAUD2USD-USDT": "AUDUSDUSDT",
    "NCFXEUR2GBP-USDT": "EURGBPUSDT",
    "NCFXEUR2CHF-USDT": "EURCHFUSDT",
    "NCFXAUD2JPY-USDT": "AUDJPYUSDT",
    "NCFXGBP2CHF-USDT": "GBPCHFUSDT",
    "NCFXUSDBRL2USD-USDT": "USDBRLUSDT",
    "NCFXGBPSGD2USD-USDT": "GBPSGDUSDT",
    "NCFXEURSGD2USD-USDT": "EURSGDUSDT",
    "NCFXUSDSGD2USD-USDT": "USDSGDUSDT",
    "NCFXUSD2NOK-USDT": "USDNOKUSDT",
    "NCFXUSD2ZAR-USDT": "USDZARUSDT",
    "NCFXUSD2SEK-USDT": "USDSEKUSDT",
    "NCFXUSD2TRY-USDT": "USDTRYUSDT",
    "NCFXCAD2JPY-USDT": "CADJPYUSDT",
    "NCFXUSD2MXN-USDT": "USDMXNUSDT",
    "NCFXNZD2JPY-USDT": "NZDJPYUSDT",
    "NCFXUSD2DKK-USDT": "USDDKKUSDT",
    "NCFXUSD2ILS-USDT": "USDILSUSDT",
    "NCFXNZD2CAD-USDT": "NZDCADUSDT",
    "NCFXGBP2AUD-USDT": "GBPAUDUSDT",
    "NCFXUSD2KRW-USDT": "USDKRWUSDT",
    "NCFXUSD2TWD-USDT": "USDTWDUSDT",
    "NCFXUSD2IDR-USDT": "USDIDRUSDT",
    "NCFXUSD2ARS-USDT": "USDARSUSDT",
    "NCFXGBP2NZD-USDT": "GBPNZDUSDT",
    "NCFXGBP2CAD-USDT": "GBPCADUSDT",
    "NCFXCAD2CHF-USDT": "CADCHFUSDT",
    "NCFXUSD2PLN-USDT": "USDPLNUSDT",
    "NCFXUSD2INR-USDT": "USDINRUSDT",
    "NCFXUSD2RUB-USDT": "USDRUBUSDT",
    "NCFXCHF2JPY-USDT": "CHFJPYUSDT",
    "NCFXUSD2THB-USDT": "USDTHBUSDT",
    "NCFXEUR2NZD-USDT": "EURNZDUSDT",

    # Raw legacy tickers stored in DB fallback
    "GOLD2USDUSDT": "GOLD(XAU)USDT",
    "PALLADIUM2USDUSDT": "PALLADIUM(XPD)USDT",
    "NICKEL2USDUSDT": "NICKEL(XNI)USDT",
    "ZINC2USDUSDT": "ZINC(XZN)USDT",
    "HEATINGOIL2USDUSDT": "HEATING OILUSDT",
    "LEAD2USDUSDT": "LEAD(XPB)USDT",
    "ALUMINIUM2USDUSDT": "ALUMINIUM(XAL)USDT",
    "XAG2USDUSDT": "SILVER(XAG)USDT",
    "1OILBRENT2USDUSDT": "OIL BRENTUSDT",
    "1OILWTI2USDUSDT": "OIL WTIUSDT",
    "XPT2USDUSDT": "PLATINUM(XPT)USDT",
    "7241NATGAS2USDUSDT": "NATURAL GAS(NG)USDT",
    "724COPPER2USDUSDT": "COPPERUSDT",
    "XAUAUD2USDUSDT": "XAUAUDUSDT",
    "XAUEUR2USDUSDT": "XAUEURUSDT",
    "XAUJPY2USDUSDT": "XAUJPYUSDT",
    "XAUCAD2USDUSDT": "XAUCADUSDT",
    "XAUCHF2USDUSDT": "XAUCHFUSDT",
    "XAUGBP2USDUSDT": "XAUGBPUSDT",
    "XAGJPYUSDUSDT": "XAGJPYUSDT",
    "XAGEUR2USDUSDT": "XAGEURUSDT",
    "XAUINR2USDUSDT": "XAUINRUSDT",
    "XAUSGD2USDUSDT": "XAUSGDUSDT",
    "XAUNZD2USDUSDT": "XAUNZDUSDT",
    "XAU2TRYUSDT": "XAUTRYUSDT",
    "XAUXAG2USDUSDT": "XAUXAGUSDT",
}


def to_canonical_bingx_symbol(raw_symbol: str, display_name: str | None = None) -> str:
    """
    Transforms any raw BingX contract name (e.g. 'NCCOGOLD2USD-USDT', 'NCSKNVDA2USD-USDT', 'BTC-USDT')
    to universal canonical format 'GOLD(XAU)USDT', 'NVDAUSDT', 'BTCUSDT'.
    """
    s = raw_symbol.strip().upper()
    if not s:
        return ""

    # 1. Exact static lookup for known NC contracts (Commodities, Indices, Forex, and legacy DB names)
    if s in BINGX_NC_MAPPINGS:
        return BINGX_NC_MAPPINGS[s]

    # 2. Check if already in canonical format (e.g. GOLD(XAU)USDT, SILVER(XAG)USDT)
    if s in BINGX_NC_MAPPINGS.values():
        return s

    # 3. If display_name is provided, use it for canonical normalization
    if display_name and "-" in display_name:
        if s.startswith("NCSK"):
            ticker = display_name.split("-")[0].upper().strip()
            return f"{ticker}USDT"
        elif s.startswith(("NCCO", "NCSI", "NCFX")):
            base = display_name.split("-")[0].upper().replace("-", "").strip()
            return f"{base}USDT"

    # 4. Stock / ETF contracts (NCSK) regex pattern
    if s.startswith("NCSK"):
        m = re.match(r"^NCSK(.+?)2[A-Z]{3}-USDT$", s)
        if m:
            return f"{m.group(1)}USDT"
        clean = re.sub(r"^NCSK", "", s)
        clean = re.sub(r"2[A-Z]{3}-USDT$", "", clean)
        clean = re.sub(r"-?USDT$", "", clean)
        return f"{clean}USDT"

    # 5. Fallback for crypto or standard tickers
    return s.replace("-", "")



def transform_bingx_instrument_record(
    data: dict[str, Any],
    category: str = "linear",
    interval_map: dict[str, int] | None = None,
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

    interval_mins = 480
    if interval_map and raw_symbol in interval_map:
        interval_mins = interval_map[raw_symbol]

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
        "funding_interval": interval_mins,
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
    interval_map: dict[str, int] | None = None,
) -> list[dict[str, Any]]:
    return [
        transform_bingx_instrument_record(record, category, interval_map=interval_map)
        for record in records
        if record.get("symbol")
    ]

