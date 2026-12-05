from datetime import date, datetime
import logging

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.db.connection import engine
from app.models.dividend import Dividend
from app.models.instrument import Instrument
from app.schemas.dividend import (
    DividendCalendarResponse,
    DividendHistoryItem,
    DividendHistoryResponse,
    DividendItemResponse,
    SearchedAssetSummary,
)
from app.services.dividends.regime_service import (
    get_bingx_contract_regimes,
    get_exchange_delist_status_maps,
    get_live_exchange_prices,
)
from app.services.market_feed_service import get_detailed_us_stock_market_status
from app.services.dividends.mapper import (
    KNOWN_ETF_NAMES,
    extract_bingx_stock_ticker,
    get_bingx_stock_map,
    get_bybit_stock_map,
    normalize_bybit_stock_ticker,
)
from app.services.dividends.enricher import (
    dividend_model_to_response,
    enrich_dividend_item,
)
from app.services.dividends.projector import generate_projected_events
from app.services.dividends.synchronizer import (
    _SYNCED_RANGES_CACHE,
    fetch_and_save_symbol_history,
    sync_date_range,
)

logger = logging.getLogger(__name__)


def get_calendar_events(
    start_date: date,
    end_date: date,
    only_bybit: bool = False,
    exchange: str | None = None,
    asset_type: str | None = None,
    search: str | None = None,
    auto_sync: bool = True,
) -> DividendCalendarResponse:
    """
    Retrieve dividend events for the date range, grouping by date for calendar rendering.
    Integrates real-time announcements, historical seasonal projections, and multi-exchange coverage.
    """
    cache_key = f"{start_date}_{end_date}"
    recently_synced = False
    if cache_key in _SYNCED_RANGES_CACHE:
        diff_sec = (datetime.utcnow() - _SYNCED_RANGES_CACHE[cache_key]).total_seconds()
        if diff_sec < 7200:  # 2 hours cache for empty/synced ranges
            recently_synced = True

    with Session(engine) as session:
        # Check if we have events stored in this range
        count_stmt = select(Dividend.id).where(
            Dividend.ex_dividend_date.between(start_date, end_date)
        )
        existing_count = len(session.execute(count_stmt).scalars().all())

    # Auto-sync on first visit if no events in range and not recently checked
    if existing_count == 0 and auto_sync and not recently_synced:
        try:
            sync_date_range(start_date, end_date)
        except Exception as err:
            logger.warning("Auto sync failed for %s to %s: %s", start_date, end_date, err)

    with Session(engine) as session:
        stmt = select(Dividend).where(
            Dividend.ex_dividend_date.between(start_date, end_date)
        )

        # Exchange filter logic: exchange parameter takes precedence over only_bybit
        # When user explicitly searches for a symbol, we do not constrain by exchange
        # so they can discover the asset even if it is exclusive to another exchange
        if not search:
            if exchange:
                ex_clean = exchange.lower().strip()
                if "," in ex_clean:
                    ex_list = [e.strip() for e in ex_clean.split(",") if e.strip()]
                    conds = []
                    if "bybit" in ex_list:
                        conds.append(Dividend.bybit_symbol.is_not(None))
                    if "bingx" in ex_list:
                        conds.append(Dividend.bingx_symbol.is_not(None))
                    if "quantfury" in ex_list:
                        conds.append(Dividend.quantfury_symbol.is_not(None))
                    if conds:
                        stmt = stmt.where(or_(*conds))
                elif ex_clean == "bybit":
                    stmt = stmt.where(Dividend.bybit_symbol.is_not(None))
                elif ex_clean == "bingx":
                    stmt = stmt.where(Dividend.bingx_symbol.is_not(None))
                elif ex_clean == "quantfury":
                    stmt = stmt.where(Dividend.quantfury_symbol.is_not(None))
                elif ex_clean == "both":
                    stmt = stmt.where(Dividend.bybit_symbol.is_not(None), Dividend.bingx_symbol.is_not(None))
                elif ex_clean == "all":
                    stmt = stmt.where(
                        or_(
                            Dividend.bybit_symbol.is_not(None),
                            Dividend.bingx_symbol.is_not(None),
                            Dividend.quantfury_symbol.is_not(None),
                        )
                    )
            elif only_bybit:
                stmt = stmt.where(Dividend.bybit_symbol.is_not(None))
            else:
                stmt = stmt.where(
                    or_(
                        Dividend.bybit_symbol.is_not(None),
                        Dividend.bingx_symbol.is_not(None),
                        Dividend.quantfury_symbol.is_not(None),
                    )
                )

        if asset_type and asset_type != "all":
            stmt = stmt.where(Dividend.asset_type == asset_type.lower())

        if search:
            q = f"%{search.strip().upper()}%"
            stmt = stmt.where(
                or_(
                    Dividend.symbol.ilike(q),
                    Dividend.company_name.ilike(q),
                    Dividend.bybit_symbol.ilike(q),
                    Dividend.bingx_symbol.ilike(q),
                    Dividend.quantfury_symbol.ilike(q),
                )
            )

        stmt = stmt.order_by(Dividend.ex_dividend_date.asc(), Dividend.symbol.asc())
        results = session.execute(stmt).scalars().all()

        search_summary: SearchedAssetSummary | None = None
        if search and search.strip():
            raw_search = search.strip().upper()
            clean_search = raw_search.replace("USDT", "")
            if clean_search.startswith("NCSK"):
                clean_search = extract_bingx_stock_ticker(clean_search)
            clean_search = normalize_bybit_stock_ticker(clean_search)

            # Query historical records for this asset
            hist_stmt = (
                select(Dividend)
                .where(
                    or_(
                        Dividend.symbol == clean_search,
                        Dividend.bybit_symbol == raw_search,
                        Dividend.bingx_symbol == raw_search,
                        Dividend.symbol.ilike(f"{clean_search}%"),
                    )
                )
                .order_by(Dividend.ex_dividend_date.desc())
            )
            hist_records = session.execute(hist_stmt).scalars().all()

            # If no records in DB, check if it's a known Bybit/BingX TradFi ticker and try syncing on-the-fly
            if not hist_records:
                bybit_map = get_bybit_stock_map(session)
                bingx_map = get_bingx_stock_map()
                if clean_search in bybit_map or clean_search in bingx_map:
                    try:
                        fetch_and_save_symbol_history(clean_search)
                        hist_records = session.execute(hist_stmt).scalars().all()
                    except Exception as e:
                        logger.warning("On-the-fly history sync failed for %s: %s", clean_search, e)

            if hist_records:
                latest = hist_records[0]
                total_payments = len(hist_records)

                bybit_sym = next((r.bybit_symbol for r in hist_records if r.bybit_symbol), None)
                bingx_sym = next((r.bingx_symbol for r in hist_records if r.bingx_symbol), None)

                has_in_month = any(
                    start_date <= r.ex_dividend_date <= end_date for r in hist_records
                )

                if clean_search == "INTC":
                    note = (
                        "Intel Corporation suspendió indefinidamente el pago de dividendos a partir de agosto de 2024 "
                        "como parte de su plan de reducción de costes y reestructuración."
                    )
                elif clean_search == "SCHD":
                    if has_in_month:
                        note = f"Dividendo del 3T anunciado con fecha Ex-Date {latest.ex_dividend_date} (${float(latest.amount):.3f})."
                    else:
                        note = (
                            f"Último dividendo registrado: {latest.ex_dividend_date} (${float(latest.amount):.3f}). "
                            "Charles Schwab suele anunciar la distribución trimestral hacia finales de septiembre."
                        )
                elif not has_in_month:
                    if latest.ex_dividend_date < start_date:
                        note = (
                            f"Último dividendo registrado: {latest.ex_dividend_date} (${float(latest.amount):.3f}). "
                            "No tiene fecha de corte (Ex-Date) anunciada para este mes."
                        )
                    else:
                        note = f"Próximo dividendo programado: {latest.ex_dividend_date} (${float(latest.amount):.3f})."
                else:
                    note = f"Dividendo registrado este mes: Ex-Date {latest.ex_dividend_date} (${float(latest.amount):.3f})."

                quantfury_sym = latest.quantfury_symbol
                avail_parts = []
                if bybit_sym:
                    avail_parts.append(f"Bybit ({bybit_sym})")
                if bingx_sym:
                    avail_parts.append(f"BingX ({bingx_sym})")
                if quantfury_sym:
                    avail_parts.append(f"Quantfury ({quantfury_sym})")
                if avail_parts:
                    note += f" • Mercados: {', '.join(avail_parts)}"

                comp_name = latest.company_name or next((r.company_name for r in hist_records if r.company_name), None) or KNOWN_ETF_NAMES.get(latest.symbol)

                search_summary = SearchedAssetSummary(
                    symbol=latest.symbol,
                    company_name=comp_name,
                    bybit_symbol=bybit_sym,
                    bingx_symbol=bingx_sym,
                    quantfury_symbol=latest.quantfury_symbol,
                    total_recorded_payments=total_payments,
                    latest_dividend_date=latest.ex_dividend_date,
                    latest_dividend_amount=float(latest.amount),
                    dividend_yield_pct=float(latest.dividend_yield_pct) if latest.dividend_yield_pct else None,
                    frequency=latest.frequency,
                    status_note=note,
                    has_events_in_month=has_in_month,
                )

        events_list: list[DividendItemResponse] = []
        by_date_map: dict[str, list[DividendItemResponse]] = {}
        bybit_events_count = 0
        bingx_events_count = 0
        quantfury_events_count = 0

        # Retrieve cached bulk prices from Bybit and BingX with closed-market tracking
        bybit_prices, bingx_prices, closed_bybit, closed_bingx = get_live_exchange_prices()

        # Check US stock market status (Wall Street) and BingX contract regimes
        is_us_open, status_text, countdown_text, hours_text = get_detailed_us_stock_market_status()
        bingx_regime_map = get_bingx_contract_regimes()

        # Retrieve BingX contract statuses from Instrument table + Bybit/Quantfury delist maps
        bx_instruments = (
            session.query(Instrument.api_symbol, Instrument.status)
            .filter(Instrument.exchange == "bingx")
            .all()
        )
        bingx_status_map = {inst.api_symbol: inst.status for inst in bx_instruments if inst.api_symbol}
        bybit_status_map, quantfury_status_map = get_exchange_delist_status_maps()

        for row in results:
            item = dividend_model_to_response(
                row,
                bybit_prices,
                bingx_prices,
                bingx_status_map,
                closed_bybit,
                closed_bingx,
                bingx_regime_map,
                is_us_open,
                bybit_status_map=bybit_status_map,
                quantfury_status_map=quantfury_status_map,
            )
            events_list.append(item)
            if item.bybit_symbol:
                bybit_events_count += 1
            if item.bingx_symbol:
                bingx_events_count += 1
            if item.quantfury_symbol:
                quantfury_events_count += 1

            date_key = row.ex_dividend_date.isoformat()
            if date_key not in by_date_map:
                by_date_map[date_key] = []
            by_date_map[date_key].append(item)

        # Confirmed symbols set
        confirmed_symbols = {item.symbol for item in events_list}

        # Generate projected events for recurring dividend payers (ETFs, etc.)
        projected_events = generate_projected_events(
            session=session,
            start_date=start_date,
            end_date=end_date,
            confirmed_symbols=confirmed_symbols,
            exchange=exchange,
            asset_type=asset_type,
            search=search,
        )

        for p_item in projected_events:
            enrich_dividend_item(
                p_item,
                bybit_prices,
                bingx_prices,
                bingx_status_map,
                closed_bybit,
                closed_bingx,
                bingx_regime_map,
                is_us_open,
                bybit_status_map=bybit_status_map,
                quantfury_status_map=quantfury_status_map,
            )
            events_list.append(p_item)
            if p_item.bybit_symbol:
                bybit_events_count += 1
            if p_item.bingx_symbol:
                bingx_events_count += 1
            if p_item.quantfury_symbol:
                quantfury_events_count += 1

            date_key = p_item.ex_dividend_date.isoformat()
            if date_key not in by_date_map:
                by_date_map[date_key] = []
            by_date_map[date_key].append(p_item)

        # Sort events list by date and symbol
        events_list.sort(key=lambda x: (x.ex_dividend_date, x.symbol))

        # Check if searched asset has a projected event in this month
        if search_summary and not search_summary.has_events_in_month:
            for p_item in projected_events:
                if p_item.symbol == search_summary.symbol:
                    search_summary.has_events_in_month = True
                    search_summary.status_note = (
                        f"Dividendo proyectado para este mes: Ex-Date estimado {p_item.ex_dividend_date} "
                        f"(~${p_item.amount:.3f}). Pendiente de confirmación oficial ante la SEC / Nasdaq."
                    )
                    avail = []
                    if p_item.bybit_symbol:
                        avail.append(f"Bybit ({p_item.bybit_symbol})")
                    if p_item.bingx_symbol:
                        avail.append(f"BingX ({p_item.bingx_symbol})")
                    if p_item.quantfury_symbol:
                        avail.append(f"Quantfury ({p_item.quantfury_symbol})")
                    if avail:
                        search_summary.status_note += f" • Mercados: {', '.join(avail)}"
                    break

        projected_count = sum(1 for e in events_list if e.is_projected)
        bingx_active_count = sum(1 for e in events_list if e.bingx_symbol and e.bingx_status == "Trading")
        bingx_paused_count = sum(
            1 for e in events_list if e.bingx_symbol and e.bingx_status in ("Closed", "Suspended")
        )
        bingx_delisted_count = sum(1 for e in events_list if e.bingx_symbol and e.bingx_status == "Delisted")

        return DividendCalendarResponse(
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            total_events=len(events_list),
            bybit_events_count=bybit_events_count,
            bingx_events_count=bingx_events_count,
            bingx_active_count=bingx_active_count,
            bingx_paused_count=bingx_paused_count,
            bingx_delisted_count=bingx_delisted_count,
            quantfury_events_count=quantfury_events_count,
            projected_events_count=projected_count,
            is_stock_market_open=is_us_open,
            stock_market_status=status_text,
            stock_market_countdown=countdown_text,
            stock_market_hours=hours_text,
            events=events_list,
            by_date=by_date_map,
            search_asset_summary=search_summary,
        )


def get_symbol_history(symbol: str) -> DividendHistoryResponse:
    """
    Get all historical dividend payments for a single symbol with aggregated yield and frequency.
    """
    clean_sym = symbol.upper().replace("USDT", "").strip()
    if clean_sym.startswith("NCSK"):
        clean_sym = extract_bingx_stock_ticker(symbol.upper())

    with Session(engine) as session:
        # Check if requested symbol belongs to a Bybit instrument
        inst_stmt = select(Instrument).where(
            or_(Instrument.symbol == symbol.upper(), Instrument.base_coin == clean_sym)
        )
        inst = session.execute(inst_stmt).scalars().first()

        # If it is a known Bybit instrument that is NOT a stock or ETF (e.g. BZUSDT - Brent Oil), return empty history
        if inst and (inst.symbol_type or "").lower() not in ("stock", "etf"):
            return DividendHistoryResponse(
                symbol=clean_sym,
                bybit_symbol=inst.symbol,
                bingx_symbol=None,
                company_name=inst.symbol,
                current_yield_pct=None,
                annualized_amount=None,
                frequency="N/A",
                total_recorded_payments=0,
                history=[],
            )

        if inst:
            clean_sym = normalize_bybit_stock_ticker(inst.base_coin)

        # Check current DB records
        target_bybit = inst.symbol if inst else symbol.upper()
        stmt = (
            select(Dividend)
            .where(
                or_(
                    Dividend.bybit_symbol == target_bybit,
                    Dividend.symbol == clean_sym,
                    Dividend.bingx_symbol == symbol.upper(),
                )
            )
            .order_by(Dividend.ex_dividend_date.desc())
        )
        existing = session.execute(stmt).scalars().all()

        if len(existing) < 2 and (not inst or (inst.symbol_type or "").lower() in ("stock", "etf")):
            # Attempt to enrich from Nasdaq / Yahoo
            fetch_and_save_symbol_history(clean_sym, asset_type=inst.symbol_type if inst else "stock")
            existing = session.execute(stmt).scalars().all()

        history_items: list[DividendHistoryItem] = []
        company_name = None
        bybit_symbol = None
        bingx_symbol = None
        quantfury_symbol = None
        annual_div = None
        yield_pct = None

        for row in existing:
            if not company_name and row.company_name:
                company_name = row.company_name
            if not bybit_symbol and row.bybit_symbol:
                bybit_symbol = row.bybit_symbol
            if not bingx_symbol and row.bingx_symbol:
                bingx_symbol = row.bingx_symbol
            if not quantfury_symbol and row.quantfury_symbol:
                quantfury_symbol = row.quantfury_symbol
            if not annual_div and row.indicated_annual_dividend:
                annual_div = float(row.indicated_annual_dividend)
            if not yield_pct and row.dividend_yield_pct:
                yield_pct = float(row.dividend_yield_pct)

            history_items.append(
                DividendHistoryItem(
                    ex_dividend_date=row.ex_dividend_date,
                    record_date=row.record_date,
                    payment_date=row.payment_date,
                    announcement_date=row.announcement_date,
                    amount=float(row.amount),
                    dividend_type=row.dividend_type or "Cash",
                    currency=row.currency or "USD",
                    yield_pct=float(row.dividend_yield_pct) if row.dividend_yield_pct else None,
                )
            )

        # If company_name not in rows, check known names
        if not company_name:
            company_name = KNOWN_ETF_NAMES.get(clean_sym)

        # If bingx_symbol not in rows yet, check bingx_map
        if not bingx_symbol:
            b_map = get_bingx_stock_map()
            bingx_symbol = b_map.get(clean_sym)

        # If quantfury_symbol not in rows yet, check quantfury_map
        if not quantfury_symbol:
            from app.services.dividends.mapper import get_quantfury_stock_map
            q_map = get_quantfury_stock_map()
            quantfury_symbol = q_map.get(clean_sym)

        # Estimate payment frequency (Quarterly if ~4 payments/year, Monthly if ~12, Annual if 1)
        freq = "Quarterly"
        if len(history_items) >= 4:
            dates = [h.ex_dividend_date for h in history_items[:6]]
            diffs = [(dates[i] - dates[i + 1]).days for i in range(len(dates) - 1)]
            avg_diff = sum(diffs) / len(diffs) if diffs else 90
            if avg_diff < 45:
                freq = "Monthly"
            elif avg_diff > 300:
                freq = "Annual"
            elif 70 <= avg_diff <= 115:
                freq = "Quarterly"
            elif 150 <= avg_diff <= 210:
                freq = "Semi-Annual"

        # Calculate annualized amount if not present
        if not annual_div and history_items:
            recent_amt = history_items[0].amount
            multiplier = 12 if freq == "Monthly" else 4 if freq == "Quarterly" else 2 if freq == "Semi-Annual" else 1
            annual_div = round(recent_amt * multiplier, 4)

        return DividendHistoryResponse(
            symbol=clean_sym,
            bybit_symbol=bybit_symbol,
            bingx_symbol=bingx_symbol,
            quantfury_symbol=quantfury_symbol,
            company_name=company_name,
            current_yield_pct=yield_pct,
            annualized_amount=annual_div,
            frequency=freq,
            total_recorded_payments=len(history_items),
            history=history_items,
        )
