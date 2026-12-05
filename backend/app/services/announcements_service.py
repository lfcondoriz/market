"""
Exchange Delisting Announcement Monitor & Parser.

Fetches official advance delisting notices from:
- BingX Open API (`/openApi/content/v1/announcement?contentType=Delisting`)
- Bybit v5 API (`/v5/announcements/index?type=delistings`)

Parses exact close-only and scheduled delisting UTC timestamps, updates
the `instruments` table with advance warning metadata, and serves structured
alerts for the UI (TopBar banner, Dividends, Watchlist, Comparator).
"""

import logging
import re
from datetime import datetime, timedelta, timezone
from typing import Any

from curl_cffi import requests as cf_requests
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db.connection import engine

logger = logging.getLogger(__name__)

BINGX_ANNOUNCEMENTS_URL = "https://open-api.bingx.com/openApi/content/v1/announcement"
BYBIT_ANNOUNCEMENTS_URL = "https://api.bybit.com/v5/announcements/index"

_DELISTINGS_CACHE: dict[str, Any] = {
    "fetched_at": None,
    "items": [],
}


def _strip_html(raw_html: str) -> str:
    txt = re.sub(r"<[^>]+>", " ", raw_html or "")
    return re.sub(r"\s+", " ", txt).strip()


def _parse_utc_datetime(raw: str | None) -> datetime | None:
    if not raw:
        return None
    s = re.sub(r"\s+", " ", raw.strip()).replace(" at ", " ").replace(",", "")
    # Normalize "9:00AM" -> "09:00AM" / "9:00 AM"
    s = re.sub(r"\b(\d):(\d{2}\s*[AP]M)\b", r"0\1:\2", s, flags=re.I)
    s = re.sub(r"(\d{2}:\d{2})\s*([AP]M)\b", lambda m: f"{m.group(1)}{m.group(2).upper()}", s, flags=re.I)
    for fmt in (
        "%d %B %Y %H:%M",
        "%d %b %Y %H:%M",
        "%b %d %Y %I:%M%p",
        "%B %d %Y %I:%M%p",
        "%b %d %Y %H:%M",
        "%B %d %Y %H:%M",
        "%Y-%m-%d %H:%M:%S",
        "%Y-%m-%d %H:%M",
    ):
        try:
            return datetime.strptime(s, fmt).replace(tzinfo=timezone.utc)
        except ValueError:
            pass
    return None


def _parse_bybit_datetime_from_text(text_val: str) -> datetime | None:
    if not text_val:
        return None
    # e.g. "Nov 27, 2026, 9:00AM UTC", "Dec 2, 2026, 09:00 UTC", "27 November 2026 09:00 (UTC)"
    patterns = (
        r"([A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}(?:,|\s+at)?\s+\d{1,2}:\d{2}\s*(?:AM|PM)?)\s*\(?UTC\)?",
        r"(\d{1,2}\s+[A-Za-z]+\s+\d{4}\s+\d{2}:\d{2})\s*\(?UTC\)?",
        r"(\d{4}-\d{2}-\d{2}(?:\s+at)?\s+\d{2}:\d{2}(?::\d{2})?)\s*\(?UTC\)?",
    )
    for pat in patterns:
        m = re.search(pat, text_val, re.I)
        if m:
            dt = _parse_utc_datetime(m.group(1))
            if dt:
                return dt
    # Fallback date-only e.g. "on Nov 30, 2026" -> default 08:00 UTC
    dm = re.search(r"\bon\s+([A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4})\b", text_val, re.I)
    if dm:
        cleaned = re.sub(r"\s+", " ", dm.group(1).replace(",", "").strip())
        for fmt in ("%b %d %Y", "%B %d %Y"):
            try:
                return datetime.strptime(cleaned, fmt).replace(hour=8, minute=0, tzinfo=timezone.utc)
            except ValueError:
                pass
    return None


def parse_bingx_delisting_article(item: dict[str, Any]) -> dict[str, Any]:
    """Parse a single BingX Delisting announcement entry into structured metadata."""
    title = str(item.get("title") or "").strip()
    url = str(item.get("url") or "").strip()
    release_raw = item.get("releaseTime")
    body_text = _strip_html(str(item.get("content") or ""))

    product_type = "other"
    if "perpetual futures" in title.lower() or "perpetual futures" in body_text.lower():
        product_type = "perpetual_futures"
    elif "spot trading" in title.lower() or "spot trading pairs" in body_text.lower():
        product_type = "spot"

    # Extract symbols
    pairs: list[str] = []
    # Check Affected Pairs block first
    aff_m = re.search(r"Affected Pairs:\s*(?:Perpetual Futures:\s*)?([A-Za-z0-9_,\s/\-]+?)(?:Please note:|$)", body_text, re.I)
    if aff_m:
        pairs.extend(re.findall(r"\b[A-Z0-9]{1,20}USDT\b", aff_m.group(1).upper()))
        for spot_m in re.findall(r"\b([A-Z0-9]{1,20})/USDT\b", aff_m.group(1).upper()):
            sym = f"{spot_m}USDT"
            if sym not in pairs:
                pairs.append(sym)
    # Fallback / merge from title
    for t_sym in re.findall(r"\b[A-Z0-9]{1,20}USDT\b", title.upper()):
        if t_sym not in pairs:
            pairs.append(t_sym)

    # Extract close_only_at ("Starting from 28 November 2026 02:00 (UTC)")
    close_only_dt: datetime | None = None
    co_m = re.search(
        r"Starting from\s+(?:the\s+)?(\d{1,2}\s+[A-Za-z]+\s+\d{4}\s+\d{2}:\d{2}|\d{4}-\d{2}-\d{2}(?:\s+at)?\s+\d{2}:\d{2}(?::\d{2})?)\s*\(UTC\)",
        body_text,
        re.I,
    )
    if co_m:
        close_only_dt = _parse_utc_datetime(co_m.group(1))

    # Extract scheduled_delist_at ("delisted at 28 November 2026 11:00 (UTC)" / "delisted from 28 November 2026 11:00 (UTC)" / "on 2026-12-02 at 03:00:00 (UTC)")
    delist_dt: datetime | None = None
    for pat in (
        r"will be delisted\s+(?:at|on|from)\s+(\d{1,2}\s+[A-Za-z]+\s+\d{4}\s+\d{2}:\d{2}|\d{4}-\d{2}-\d{2}(?:\s+at)?\s+\d{2}:\d{2}(?::\d{2})?)\s*\(UTC\)",
        r"delisted\s+(?:from|at|on)\s+(\d{1,2}\s+[A-Za-z]+\s+\d{4}\s+\d{2}:\d{2}|\d{4}-\d{2}-\d{2}(?:\s+at)?\s+\d{2}:\d{2}(?::\d{2})?)\s*\(UTC\)",
    ):
        dm = re.search(pat, body_text, re.I)
        if dm:
            delist_dt = _parse_utc_datetime(dm.group(1))
            if delist_dt:
                break

    release_dt: datetime | None = None
    if release_raw:
        try:
            release_dt = datetime.fromisoformat(str(release_raw)).astimezone(timezone.utc)
        except Exception:
            pass

    return {
        "exchange": "bingx",
        "product_type": product_type,
        "title": title,
        "url": url,
        "symbols": pairs,
        "release_at": release_dt.isoformat() if release_dt else None,
        "close_only_at": close_only_dt.isoformat() if close_only_dt else None,
        "scheduled_delist_at": delist_dt.isoformat() if delist_dt else None,
        "_close_only_dt": close_only_dt,
        "_delist_dt": delist_dt,
        "_release_dt": release_dt,
    }


def _fetch_bingx_delistings() -> list[dict[str, Any]]:
    articles: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    for page in (1, 2):
        try:
            r = cf_requests.get(
                BINGX_ANNOUNCEMENTS_URL,
                params={"contentType": "Delisting", "language": "en-us", "page": page},
                timeout=10,
            )
            if r.status_code != 200:
                continue
            rows = r.json().get("data") or []
            for item in rows:
                u = item.get("url") or item.get("title")
                if u and u in seen_urls:
                    continue
                if u:
                    seen_urls.add(u)
                parsed = parse_bingx_delisting_article(item)
                if parsed["symbols"]:
                    articles.append(parsed)
        except Exception as err:
            logger.warning("Error fetching BingX delisting announcements page %d: %s", page, err)
    return articles


def parse_bybit_delisting_article(item: dict[str, Any]) -> dict[str, Any]:
    """Parse a single Bybit Delisting announcement entry into structured metadata."""
    title = str(item.get("title") or "").strip()
    desc = str(item.get("description") or "").strip()
    url = str(item.get("url") or "").strip()
    combined = f"{title} {desc}".strip()

    syms = list(
        dict.fromkeys(
            re.findall(r"\b([A-Z0-9]{2,20}USDT|[A-Z0-9]{2,20}USD)\b", combined.upper())
            + [
                f"{m}USDT"
                for m in re.findall(r"\b([A-Z0-9]{2,20})/USDT\b", combined.upper())
            ]
        )
    )

    low = combined.lower()
    if "inverse" in low:
        prod = "inverse"
    elif "spot" in low or "token(s)" in low or "alpha to delist" in low:
        prod = "spot"
    elif "perpetual" in low:
        prod = "perpetual_futures"
    else:
        prod = "other"

    ts_ms = item.get("dateTimestamp") or item.get("publishTime")
    rel_dt = datetime.fromtimestamp(ts_ms / 1000, tz=timezone.utc) if ts_ms else None

    delist_dt = _parse_bybit_datetime_from_text(desc) or _parse_bybit_datetime_from_text(title)
    close_only_dt: datetime | None = None
    co_m = re.search(
        r"(?:close[- ]only|suspend|halt)[^.]{0,80}?([A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}(?:,|\s+at)?\s+\d{1,2}:\d{2}\s*(?:AM|PM)?\s*\(?UTC\)?)",
        combined,
        re.I,
    )
    if co_m:
        close_only_dt = _parse_bybit_datetime_from_text(co_m.group(1))

    return {
        "exchange": "bybit",
        "product_type": prod,
        "title": title,
        "url": url,
        "symbols": syms,
        "release_at": rel_dt.isoformat() if rel_dt else None,
        "close_only_at": close_only_dt.isoformat() if close_only_dt else None,
        "scheduled_delist_at": delist_dt.isoformat() if delist_dt else None,
        "_close_only_dt": close_only_dt,
        "_delist_dt": delist_dt,
        "_release_dt": rel_dt,
    }


def _fetch_bybit_delistings() -> list[dict[str, Any]]:
    articles: list[dict[str, Any]] = []
    try:
        r = cf_requests.get(
            BYBIT_ANNOUNCEMENTS_URL,
            params={"locale": "en-US", "type": "delistings", "limit": 15},
            timeout=10,
        )
        if r.status_code != 200:
            return []
        rows = (r.json().get("result") or {}).get("list") or []
        for item in rows:
            parsed = parse_bybit_delisting_article(item)
            if parsed["symbols"]:
                articles.append(parsed)
    except Exception as err:
        logger.warning("Error fetching Bybit delisting announcements: %s", err)
    return articles


def _format_countdown_es(target_dt: datetime, now: datetime) -> str:
    diff = int((target_dt - now).total_seconds())
    if diff <= 0:
        return "0m"
    days = diff // 86400
    hours = (diff % 86400) // 3600
    mins = (diff % 3600) // 60
    if days > 0:
        return f"{days}d {hours}h"
    if hours > 0:
        return f"{hours}h {mins}m"
    return f"{mins}m"


def sync_delisting_announcements() -> dict[str, Any]:
    """
    Fetch official delisting announcements from BingX and Bybit,
    update scheduled_delist_at / close_only_at / delist_notice_url on matching DB instruments,
    and refresh the in-memory cache.
    """
    global _DELISTINGS_CACHE
    now = datetime.now(timezone.utc)

    raw_articles = _fetch_bingx_delistings() + _fetch_bybit_delistings()

    updated_instruments = 0
    if raw_articles:
        try:
            with Session(engine) as session:
                for art in raw_articles:
                    ex = art["exchange"]
                    cat = "spot" if art["product_type"] == "spot" else ("inverse" if art["product_type"] == "inverse" else "linear")
                    delist_dt = art["_delist_dt"]
                    close_only_dt = art["_close_only_dt"]
                    url = art["url"][:300] if art["url"] else None
                    syms = art["symbols"]
                    if not syms or not (delist_dt or close_only_dt):
                        continue
                    res = session.execute(
                        text(
                            "UPDATE instruments "
                            "SET scheduled_delist_at = COALESCE(:delist_dt, scheduled_delist_at), "
                            "    close_only_at = COALESCE(:close_only_dt, close_only_at), "
                            "    delist_notice_url = COALESCE(:url, delist_notice_url) "
                            "WHERE exchange = :ex AND category = :cat "
                            "AND (symbol = ANY(:syms) OR api_symbol = ANY(:syms));"
                        ),
                        {
                            "delist_dt": delist_dt,
                            "close_only_dt": close_only_dt,
                            "url": url,
                            "ex": ex,
                            "cat": cat,
                            "syms": syms,
                        },
                    )
                    updated_instruments += res.rowcount or 0
                session.commit()
        except Exception as db_err:
            logger.warning("Failed updating instruments with delisting notices: %s", db_err)

    _DELISTINGS_CACHE = {
        "fetched_at": now,
        "items": raw_articles,
    }
    logger.info(
        "Synced %d delisting announcements (%d instrument rows updated).",
        len(raw_articles),
        updated_instruments,
    )
    return {"announcements_count": len(raw_articles), "instruments_updated": updated_instruments}


def get_delisting_announcements(force_refresh: bool = False) -> dict[str, Any]:
    """
    Return upcoming and recent delisting announcements enriched with live countdowns,
    phase ('close_only', 'upcoming', 'delisted'), and impacted upcoming dividends.
    Caches for 10 minutes unless force_refresh=True.
    """
    now = datetime.now(timezone.utc)
    fetched_at = _DELISTINGS_CACHE.get("fetched_at")
    if force_refresh or not fetched_at or (now - fetched_at).total_seconds() > 600:
        sync_delisting_announcements()

    raw_items = _DELISTINGS_CACHE.get("items") or []

    # Check upcoming dividends in next 14 days, watchlists & QF/Bybit catalog removals
    upcoming_div_map: dict[str, list[dict[str, Any]]] = {}
    watchlist_syms: set[str] = set()
    catalog_delistings: list[dict[str, Any]] = []
    try:
        today_d = now.date()
        end_d = today_d + timedelta(days=14)
        cutoff_dt = now - timedelta(days=7)
        with Session(engine) as session:
            div_rows = session.execute(
                text(
                    "SELECT symbol, ex_dividend_date, amount, bingx_symbol, bybit_symbol, quantfury_symbol "
                    "FROM dividends "
                    "WHERE ex_dividend_date BETWEEN :d1 AND :d2 "
                    "AND (bingx_symbol IS NOT NULL OR bybit_symbol IS NOT NULL OR quantfury_symbol IS NOT NULL)"
                ),
                {"d1": today_d, "d2": end_d},
            ).all()
            for sym, exd, amt, bx_s, byb_s, qf_s in div_rows:
                entry = {"symbol": sym, "ex_date": exd.isoformat(), "amount": float(amt)}
                if bx_s:
                    upcoming_div_map.setdefault(bx_s.upper(), []).append(entry)
                if byb_s:
                    upcoming_div_map.setdefault(byb_s.upper(), []).append(entry)
                if qf_s:
                    qf_u = qf_s.upper()
                    upcoming_div_map.setdefault(qf_u, []).append(entry)
                    upcoming_div_map.setdefault(qf_u.split(".")[0], []).append(entry)
                upcoming_div_map.setdefault(sym.upper(), []).append(entry)
                upcoming_div_map.setdefault(f"{sym.upper()}USDT", []).append(entry)
                upcoming_div_map.setdefault(f"{sym.upper()}USUSDT", []).append(entry)

            wl_rows = session.execute(text("SELECT DISTINCT symbol FROM watchlist_items")).scalars().all()
            watchlist_syms = {str(s).upper() for s in wl_rows if s}

            # Detect Quantfury catalog removals & silent Bybit equity delistings persisted in DB
            del_rows = session.execute(
                text(
                    "SELECT exchange, symbol, base_coin, delisted_at "
                    "FROM instruments "
                    "WHERE status = 'Delisted' "
                    "AND delisted_at >= :cutoff "
                    "AND (exchange = 'quantfury' OR (exchange = 'bybit' AND symbol_type IN ('stock', 'etf')))"
                ),
                {"cutoff": cutoff_dt},
            ).all()
            grouped_cat: dict[tuple[str, str], list[tuple[str, str | None, datetime]]] = {}
            for ex_d, sym_d, base_d, del_at_d in del_rows:
                day_k = del_at_d.date().isoformat() if del_at_d else today_d.isoformat()
                grouped_cat.setdefault((ex_d, day_k), []).append((sym_d, base_d, del_at_d))

            for (ex_d, day_k), entries in grouped_cat.items():
                syms_d = [e[0] for e in entries]
                latest_dt = max((e[2] for e in entries if e[2]), default=now)
                label_ex = "Quantfury" if ex_d == "quantfury" else "Bybit"
                url_d = "https://trading.quantfury.com" if ex_d == "quantfury" else "https://announcements.bybit.com/en-US/?category=delistings"
                catalog_delistings.append({
                    "exchange": ex_d,
                    "product_type": "share" if ex_d == "quantfury" else "perpetual_futures",
                    "title": f"{label_ex} retiró {len(syms_d)} activo(s) del catálogo ({day_k})",
                    "url": url_d,
                    "symbols": syms_d,
                    "_base_coins": [e[1] for e in entries if e[1]],
                    "release_at": latest_dt.isoformat(),
                    "close_only_at": None,
                    "scheduled_delist_at": latest_dt.isoformat(),
                    "_close_only_dt": None,
                    "_delist_dt": latest_dt,
                    "_release_dt": latest_dt,
                })
    except Exception as err:
        logger.debug("Could not cross-check dividends/watchlists in announcements: %s", err)

    enriched: list[dict[str, Any]] = []
    upcoming_count = 0
    close_only_count = 0

    existing_keys = {
        (art["exchange"], s.upper())
        for art in raw_items
        for s in art.get("symbols", [])
    }
    combined_items = list(raw_items)
    for c_art in catalog_delistings:
        unseen = [s for s in c_art["symbols"] if (c_art["exchange"], s.upper()) not in existing_keys]
        if unseen:
            c_art["symbols"] = unseen
            combined_items.append(c_art)

    for art in combined_items:
        delist_dt: datetime | None = art.get("_delist_dt")
        close_only_dt: datetime | None = art.get("_close_only_dt")
        rel_dt: datetime | None = art.get("_release_dt")

        # Keep recent notices (released within last 7 days or scheduled in future)
        if rel_dt and (now - rel_dt).total_seconds() > 86400 * 7 and (not delist_dt or delist_dt < now):
            continue

        if delist_dt and now >= delist_dt:
            phase = "delisted"
            countdown = "Ya deslistado"
        elif close_only_dt and now >= close_only_dt:
            phase = "close_only"
            close_only_count += 1
            upcoming_count += 1
            countdown = f"Desliste en {_format_countdown_es(delist_dt, now)}" if delist_dt else "Solo cierre activo"
        elif delist_dt and now < delist_dt:
            phase = "upcoming"
            upcoming_count += 1
            if close_only_dt and now < close_only_dt:
                countdown = f"Solo-cierre en {_format_countdown_es(close_only_dt, now)} • Desliste en {_format_countdown_es(delist_dt, now)}"
            else:
                countdown = f"Desliste en {_format_countdown_es(delist_dt, now)}"
        else:
            phase = "notice"
            countdown = ""

        # Cross-match impacted dividends and watchlists
        impacted_divs: list[dict[str, Any]] = []
        seen_div_keys: set[str] = set()
        in_watchlist: list[str] = []
        for s in art["symbols"] + art.get("_base_coins", []):
            su = s.upper()
            if s in art["symbols"] and su in watchlist_syms and su not in in_watchlist:
                in_watchlist.append(su)
            for dv in upcoming_div_map.get(su, []):
                k = f"{dv['symbol']}_{dv['ex_date']}"
                if k not in seen_div_keys:
                    seen_div_keys.add(k)
                    impacted_divs.append(dv)

        enriched.append({
            "exchange": art["exchange"],
            "product_type": art["product_type"],
            "title": art["title"],
            "url": art["url"],
            "symbols": art["symbols"],
            "phase": phase,
            "countdown": countdown,
            "release_at": art["release_at"],
            "close_only_at": art["close_only_at"],
            "scheduled_delist_at": art["scheduled_delist_at"],
            "impacted_dividends": impacted_divs,
            "in_watchlist": in_watchlist,
        })

    # Order upcoming / close_only first (by soonest delist), then recent delisted
    phase_rank = {"close_only": 0, "upcoming": 1, "notice": 2, "delisted": 3}
    enriched.sort(
        key=lambda x: (
            phase_rank.get(x["phase"], 9),
            x["scheduled_delist_at"] or "9999",
        )
    )

    return {
        "updated_at": (_DELISTINGS_CACHE["fetched_at"] or now).isoformat(),
        "upcoming_count": upcoming_count,
        "close_only_count": close_only_count,
        "items": enriched,
    }
