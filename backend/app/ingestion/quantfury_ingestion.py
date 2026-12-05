import logging
from typing import Any

from curl_cffi import requests as cf_requests

from app.repositories.instruments_repository import (
    mark_missing_instruments_delisted,
    upsert_instruments,
)
from app.services.dividends.quantfury import QUANTFURY_BASE_URL, QUANTFURY_HEADERS

logger = logging.getLogger(__name__)


def ingest_quantfury_instruments() -> int:
    """
    Fetch Quantfury equity/ETF catalog (`/v13/instruments`), persist active `share`
    rows into `instruments` (exchange='quantfury', category='share'), and soft-delete
    any previously listed tickers that disappear (`status='Delisted'`, `delisted_at`).
    """
    url = f"{QUANTFURY_BASE_URL}/instruments"
    resp = cf_requests.get(
        url,
        headers=QUANTFURY_HEADERS,
        impersonate="chrome120",
        timeout=20,
    )
    resp.raise_for_status()
    payload = resp.json()
    if not payload.get("isSuccess", True):
        raise RuntimeError(f"Quantfury /instruments failed: {payload.get('error')}")

    data = payload.get("data") or {}
    updated_items = data.get("updated") or []

    records_by_symbol: dict[str, dict[str, Any]] = {}

    for it in updated_items:
        if it.get("s") != "share":
            continue
        sn = str(it.get("sn") or "").strip()
        if not sn:
            continue
        snd = str(it.get("snd") or sn).strip()
        ticker = snd.split(".")[0].upper().strip() or sn.split(".")[0].upper().strip()
        if sn == "SNE":
            ticker = "SONY"

        name = str(it.get("n") or it.get("hn") or ticker).strip()
        ex_name = str(it.get("en") or it.get("em") or "Quantfury").strip()
        country = str(it.get("eci") or "").upper().strip()
        currency = str(it.get("ic") or "USD").strip()
        is_etf = it.get("t") == 6 or "ETF" in name.upper()
        symbol_key = sn.upper()

        records_by_symbol[symbol_key] = {
            "exchange": "quantfury",
            "category": "share",
            "symbol": symbol_key[:50],
            "api_symbol": sn[:100],
            "display_name": name[:100],
            "contract_type": f"{ex_name} ({country})"[:50] if country else ex_name[:50],
            "status": "Trading",
            "base_coin": ticker[:30],
            "quote_coin": currency[:30],
            "symbol_type": "etf" if is_etf else "stock",
            "is_pre_listing": False,
            "delisted_at": None,
        }

    records = list(records_by_symbol.values())
    if not records:
        logger.warning("Quantfury instrument ingestion returned 0 share instruments; skipping upsert/delist.")
        return 0

    processed = upsert_instruments(records)
    delisted_count = mark_missing_instruments_delisted("quantfury", "share", list(records_by_symbol.keys()))
    logger.info(
        "Quantfury instrument ingestion finished: processed=%d delisted=%d",
        processed,
        delisted_count,
    )
    return processed
