"""
Exchange Regime and Live Price Service for Dividends.

Handles bulk live tickers from Bybit and BingX, in-memory caching,
database fallback prices, and auto-detection of 24/7 vs market-hours schedules.
"""

import json
import logging
import urllib.request
from datetime import datetime

logger = logging.getLogger(__name__)

_EXCHANGE_PRICES_CACHE: tuple[
    dict[str, tuple[float, float | None, float | None]],
    dict[str, tuple[float, float | None, float | None]],
    set[str],
    set[str],
] = ({}, {}, set(), set())
_EXCHANGE_PRICES_LAST_FETCH: datetime | None = None


def get_live_exchange_prices() -> tuple[
    dict[str, tuple[float, float | None, float | None]],
    dict[str, tuple[float, float | None, float | None]],
    set[str],
    set[str],
]:
    """
    Fetches bulk ticker quotes from Bybit and BingX public endpoints.
    Falls back to precomputed/persisted closing prices in funding_metrics_summary table
    so that when markets close (night, weekends), assets (TradFi ETFs/stocks) still have
    their latest closing prices, 24h PnL %, and turnover.
    Returns (bybit_map, bingx_map, closed_bybit_symbols, closed_bingx_symbols).
    Caches for 45 seconds to prevent rate-limiting and guarantee instant calendar rendering.
    """
    global _EXCHANGE_PRICES_CACHE, _EXCHANGE_PRICES_LAST_FETCH
    now = datetime.utcnow()
    if _EXCHANGE_PRICES_LAST_FETCH and (now - _EXCHANGE_PRICES_LAST_FETCH).total_seconds() < 45:
        return _EXCHANGE_PRICES_CACHE

    bybit_map: dict[str, tuple[float, float | None, float | None]] = {}
    bingx_map: dict[str, tuple[float, float | None, float | None]] = {}
    closed_bybit: set[str] = set()
    closed_bingx: set[str] = set()

    # 1. Fallback: Load persistent closing prices from funding_metrics_summary in DB
    try:
        from sqlalchemy import text
        from sqlalchemy.orm import Session
        from app.db.connection import engine
        from app.services.dividends.mapper import extract_bingx_stock_ticker

        with Session(engine) as s:
            rows = s.execute(text("""
                SELECT f.exchange, f.symbol, i.api_symbol, i.base_coin, f.last_price, f.price_24h_pct, f.turnover_24h
                FROM funding_metrics_summary f
                LEFT JOIN instruments i ON i.exchange = f.exchange AND i.symbol = f.symbol
                WHERE f.last_price IS NOT NULL
            """)).all()

            for ex, sym, api_sym, base_coin, lp, pnl, turn in rows:
                if lp is None:
                    continue
                val = (float(lp), float(pnl) if pnl is not None else None, float(turn) if turn is not None else None)
                sym_u = sym.upper()

                if ex == "bybit":
                    bybit_map[sym_u] = val
                    closed_bybit.add(sym_u)
                    if base_coin:
                        b_u = base_coin.upper()
                        bybit_map[b_u] = val
                        closed_bybit.add(b_u)
                    if sym_u.endswith("USDT"):
                        clean = sym_u[:-4]
                        bybit_map[clean] = val
                        closed_bybit.add(clean)

                elif ex == "bingx":
                    bingx_map[sym_u] = val
                    closed_bingx.add(sym_u)
                    if base_coin:
                        b_clean = base_coin.upper()
                        bingx_map[b_clean] = val
                        closed_bingx.add(b_clean)
                        if b_clean.endswith("US") and len(b_clean) > 2:
                            bingx_map[b_clean[:-2]] = val
                            closed_bingx.add(b_clean[:-2])
                    if api_sym:
                        api_u = api_sym.upper()
                        bingx_map[api_u] = val
                        closed_bingx.add(api_u)
                        extracted = extract_bingx_stock_ticker(api_u)
                        if extracted:
                            bingx_map[extracted] = val
                            closed_bingx.add(extracted)
                    if sym_u.endswith("USDT"):
                        clean = sym_u[:-4]
                        bingx_map[clean] = val
                        closed_bingx.add(clean)
    except Exception as db_err:
        logger.debug("Could not load persistent fallback prices from DB: %s", db_err)

    # 2. Fetch Bybit linear tickers (live overwrite)
    try:
        url_bybit = "https://api.bybit.com/v5/market/tickers?category=linear"
        req_b = urllib.request.Request(url_bybit, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req_b, timeout=4) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            for item in data.get("result", {}).get("list", []):
                sym = item.get("symbol")
                lp = item.get("lastPrice")
                if sym and lp:
                    try:
                        pnl = float(item.get("price24hPcnt", 0)) * 100 if item.get("price24hPcnt") else None
                        to_val = item.get("turnover24h")
                        turnover = float(to_val) if to_val else None
                        su = sym.upper()
                        val = (float(lp), pnl, turnover)
                        bybit_map[su] = val
                        closed_bybit.discard(su)
                        if su.endswith("USDT"):
                            clean = su[:-4]
                            bybit_map[clean] = val
                            closed_bybit.discard(clean)
                    except ValueError:
                        pass
    except Exception as err:
        logger.warning("Error fetching Bybit bulk ticker prices: %s", err)

    # 3. Fetch BingX swap tickers (live overwrite)
    try:
        url_bingx = "https://open-api.bingx.com/openApi/swap/v2/quote/ticker"
        req_bx = urllib.request.Request(url_bingx, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req_bx, timeout=4) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            for item in data.get("data", []):
                sym = item.get("symbol")
                lp = item.get("lastPrice")
                if sym and lp:
                    try:
                        pnl = float(item.get("priceChangePercent", 0)) if item.get("priceChangePercent") else None
                        qv_val = item.get("quoteVolume")
                        turnover = float(qv_val) if qv_val else None
                        val = (float(lp), pnl, turnover)
                        bingx_map[sym] = val
                        closed_bingx.discard(sym)
                        from app.transformations.bingx.bingx_instruments_transformer import to_canonical_bingx_symbol
                        can = to_canonical_bingx_symbol(sym)
                        if can:
                            bingx_map[can] = val
                            closed_bingx.discard(can)
                            if can.endswith("USDT"):
                                clean = can[:-4]
                                bingx_map[clean] = val
                                closed_bingx.discard(clean)
                    except ValueError:
                        pass
    except Exception as err:
        logger.warning("Error fetching BingX bulk ticker prices: %s", err)

    if bybit_map or bingx_map:
        _EXCHANGE_PRICES_CACHE = (bybit_map, bingx_map, closed_bybit, closed_bingx)
        _EXCHANGE_PRICES_LAST_FETCH = now

    return _EXCHANGE_PRICES_CACHE


_BINGX_REGIMES_CACHE: dict[str, dict[str, object]] = {}
_BINGX_REGIMES_LAST_FETCH: datetime | None = None


def get_bingx_contract_regimes() -> dict[str, dict[str, object]]:
    """
    Fetches and caches BingX contracts and tickers to determine whether each contract
    operates 24/7 or follows regular market hours (cierra a las 18:00 hs ART).
    Detects dynamic changes in contract schedules and updates instruments table in PostgreSQL.
    """
    global _BINGX_REGIMES_CACHE, _BINGX_REGIMES_LAST_FETCH
    now = datetime.utcnow()
    if _BINGX_REGIMES_LAST_FETCH and (now - _BINGX_REGIMES_LAST_FETCH).total_seconds() < 60:
        return _BINGX_REGIMES_CACHE

    from app.services.market_feed_service import get_us_stock_market_status
    from app.services.dividends.mapper import extract_bingx_stock_ticker
    from app.transformations.bingx.bingx_instruments_transformer import to_canonical_bingx_symbol
    from sqlalchemy import text
    from sqlalchemy.orm import Session
    from app.db.connection import engine

    is_market_open, _ = get_us_stock_market_status()

    # 1. Load persisted regimes and delisted/scheduled-delist records from DB
    persisted_regimes: dict[str, tuple[str, str | None, datetime | None, datetime | None, datetime | None, str | None]] = {}
    delisted_records: list[tuple[str, str | None, datetime | None]] = []
    try:
        with Session(engine) as session:
            rows = session.execute(text("""
                SELECT symbol, api_symbol, status, trading_regime, previous_trading_regime,
                       regime_changed_at, delisted_at, scheduled_delist_at, close_only_at, delist_notice_url
                FROM instruments
                WHERE exchange = 'bingx'
            """)).fetchall()
            for sym, api_sym, st, reg, prev_reg, chg_at, del_at, sched_del, co_at, del_url in rows:
                if st == "Delisted":
                    delisted_records.append((sym, api_sym, del_at))
                    continue
                r_val = reg or "market_hours"
                row_tuple = (r_val, prev_reg, chg_at, sched_del, co_at, del_url)
                if sym:
                    persisted_regimes[sym.upper()] = row_tuple
                if api_sym:
                    persisted_regimes[api_sym.upper()] = row_tuple
    except Exception as exc:
        logger.debug("Could not read persisted regimes from DB: %s", exc)

    # 2. Fetch live contracts and tickers from BingX
    contracts_list: list[dict] = []
    active_tickers: set[str] = set()

    try:
        url_c = "https://open-api.bingx.com/openApi/swap/v2/quote/contracts"
        req_c = urllib.request.Request(url_c, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req_c, timeout=5) as resp:
            contracts_list = json.loads(resp.read().decode("utf-8")).get("data", [])
    except Exception as err:
        logger.warning("Error fetching BingX contracts for regime check: %s", err)

    try:
        url_t = "https://open-api.bingx.com/openApi/swap/v2/quote/ticker"
        req_t = urllib.request.Request(url_t, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req_t, timeout=5) as resp:
            tickers_list = json.loads(resp.read().decode("utf-8")).get("data", [])
            active_tickers = {t["symbol"] for t in tickers_list if t.get("lastPrice")}
    except Exception as err:
        logger.warning("Error fetching BingX tickers for regime check: %s", err)

    paused_contracts_total = sum(1 for c in contracts_list if c.get("status") == 25)
    # Mass pause (>= 80 contracts paused at once) indicates an exchange-wide market closure/holiday
    effective_market_open = is_market_open and paused_contracts_total < 80

    regimes: dict[str, dict[str, object]] = {}
    updates_to_db: list[tuple[str, str, str]] = []

    for c in contracts_list:
        api_sym = c.get("symbol", "").upper()
        if not api_sym:
            continue
        status_code = c.get("status")
        is_paused = (status_code == 25)
        can_sym = to_canonical_bingx_symbol(api_sym) or api_sym
        clean_ticker = extract_bingx_stock_ticker(api_sym) or can_sym.replace("USDT", "")

        prev_data = persisted_regimes.get(api_sym) or persisted_regimes.get(can_sym)
        old_regime = prev_data[0] if prev_data else "market_hours"
        prev_changed = prev_data[1] if prev_data else None
        changed_at = prev_data[2] if prev_data else None
        sched_delist = prev_data[3] if prev_data else None
        close_only = prev_data[4] if prev_data else None
        delist_url = prev_data[5] if prev_data else None

        # Outside regular market hours, if it has an active ticker and status==1, it operates 24/7!
        if not effective_market_open:
            if status_code == 1 and api_sym in active_tickers:
                current_regime = "24_7"
            else:
                current_regime = "market_hours"

            # Detect change from previous regime
            if prev_data and old_regime != current_regime:
                logger.info("BingX contract %s changed regime from %s to %s", api_sym, old_regime, current_regime)
                updates_to_db.append((current_regime, old_regime, api_sym))
                prev_changed = old_regime
                changed_at = now
        else:
            # During market hours, maintain the established regime from DB
            current_regime = old_regime

        # Check if currently open in this instant & distinguish normal close vs anomalous suspension
        if current_regime == "24_7":
            is_open = (status_code == 1)
            label = "Opera 24/7"
        else:
            is_open = effective_market_open and (status_code == 1)
            label = "Cierra 18:00 hs"

        if is_paused and effective_market_open:
            # Paused while Wall Street regular session is open -> pre-delisting / halt warning
            bingx_status_val = "Suspended"
        elif is_paused:
            bingx_status_val = "Closed"
        else:
            bingx_status_val = "Trading"

        has_changed_recently = False
        change_note = None
        if changed_at:
            delta = now - (changed_at.replace(tzinfo=None) if hasattr(changed_at, 'tzinfo') and changed_at.tzinfo else changed_at)
            if delta.total_seconds() < 86400 * 3:
                has_changed_recently = True
                change_note = f"¡Actualizado! BingX cambió este contrato a {'24/7' if current_regime == '24_7' else 'Cierra 18h'}"

        info: dict[str, object] = {
            "trading_regime": current_regime,
            "trading_regime_label": label,
            "is_currently_open": is_open,
            "bingx_status": bingx_status_val,
            "bingx_scheduled_delist_at": sched_delist.isoformat() if sched_delist else None,
            "bingx_close_only_at": close_only.isoformat() if close_only else None,
            "bingx_delist_notice_url": delist_url,
            "has_regime_changed": has_changed_recently,
            "regime_change_note": change_note,
        }

        regimes[api_sym] = info
        regimes[can_sym] = info
        if clean_ticker:
            regimes[clean_ticker] = info
            regimes[clean_ticker.upper()] = info

    # Populate Delisted metadata without overwriting active contracts sharing a ticker
    for sym, api_sym, del_at in delisted_records:
        d_api = (api_sym or "").upper()
        d_can = (sym or "").upper()
        d_ticker = extract_bingx_stock_ticker(d_api) if d_api else d_can.replace("USDT", "")
        delisted_info: dict[str, object] = {
            "trading_regime": "delisted",
            "trading_regime_label": "Deslistado",
            "is_currently_open": False,
            "bingx_status": "Delisted",
            "bingx_delisted_at": del_at.date().isoformat() if del_at else None,
            "has_regime_changed": False,
            "regime_change_note": None,
        }
        for key in (d_api, d_can, d_ticker):
            if key and key not in regimes:
                regimes[key] = delisted_info

    # Persist updates to DB in background
    if updates_to_db:
        try:
            with Session(engine) as session:
                for new_r, old_r, a_sym in updates_to_db:
                    session.execute(text("""
                        UPDATE instruments
                        SET trading_regime = :new_r,
                            previous_trading_regime = :old_r,
                            regime_changed_at = :chg_at
                        WHERE exchange = 'bingx' AND api_symbol = :a_sym
                    """), {"new_r": new_r, "old_r": old_r, "chg_at": now, "a_sym": a_sym})
                session.commit()
        except Exception as exc:
            logger.warning("Failed to persist regime updates to DB: %s", exc)

    if regimes:
        _BINGX_REGIMES_CACHE = regimes
        _BINGX_REGIMES_LAST_FETCH = now

    return _BINGX_REGIMES_CACHE


def get_exchange_delist_status_maps() -> tuple[dict[str, dict[str, str | None]], dict[str, dict[str, str | None]]]:
    """
    Load persisted lifecycle/delist metadata from `instruments` for Bybit and Quantfury
    so Dividends endpoints can surface `Delisted` and `scheduled_delist_at` consistently.
    """
    from sqlalchemy import text
    from sqlalchemy.orm import Session
    from app.db.connection import engine
    from app.services.dividends.mapper import normalize_bybit_stock_ticker

    bybit_map: dict[str, dict[str, str | None]] = {}
    qf_map: dict[str, dict[str, str | None]] = {}
    try:
        with Session(engine) as session:
            rows = session.execute(text("""
                SELECT exchange, symbol, api_symbol, base_coin, status,
                       delisted_at, scheduled_delist_at, close_only_at, delist_notice_url
                FROM instruments
                WHERE exchange IN ('bybit', 'quantfury')
                  AND (status = 'Delisted' OR scheduled_delist_at IS NOT NULL OR close_only_at IS NOT NULL)
            """)).fetchall()
            for ex, sym, api_sym, base_coin, st, del_at, sched_del, co_at, del_url in rows:
                info: dict[str, str | None] = {
                    "status": st,
                    "delisted_at": del_at.date().isoformat() if del_at else None,
                    "scheduled_delist_at": sched_del.isoformat() if sched_del else None,
                    "close_only_at": co_at.isoformat() if co_at else None,
                    "delist_notice_url": del_url,
                }
                target = bybit_map if ex == "bybit" else qf_map
                keys = [sym, api_sym, base_coin]
                if ex == "bybit" and base_coin:
                    keys.append(normalize_bybit_stock_ticker(base_coin))
                for k in keys:
                    if not k:
                        continue
                    ku = k.upper()
                    # Active/scheduled overrides historical delisted if dual contract exists
                    if ku not in target or (target[ku].get("status") == "Delisted" and st != "Delisted"):
                        target[ku] = info
    except Exception as exc:
        logger.debug("Could not load Bybit/Quantfury delist status maps from DB: %s", exc)
    return bybit_map, qf_map
