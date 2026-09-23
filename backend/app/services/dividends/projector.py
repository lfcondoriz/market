from datetime import date, timedelta
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.dividend import Dividend
from app.schemas.dividend import DividendItemResponse
from app.services.dividends.mapper import KNOWN_ETF_NAMES


def get_first_business_day(year: int, month: int) -> date:
    """Returns the first weekday (Monday-Friday) of a given month and year."""
    d = date(year, month, 1)
    while d.weekday() >= 5:
        d += timedelta(days=1)
    return d


def generate_projected_events(
    session: Session,
    start_date: date,
    end_date: date,
    confirmed_symbols: set[str],
    exchange: str | None = None,
    asset_type: str | None = None,
    search: str | None = None,
) -> list[DividendItemResponse]:
    """
    Project forthcoming dividends for ETFs and recurring dividend payers based on multi-year cycles.
    Evaluates periodicity (monthly vs quarterly) and projects an estimated Ex-Date and distribution amount.
    """
    today = date.today()
    # Past periods must only display confirmed historical records; never project into the past!
    if end_date < today:
        return []

    year = start_date.year
    month = start_date.month

    stmt = (
        select(Dividend)
        .where(
            (Dividend.bybit_symbol.is_not(None))
            | (Dividend.bingx_symbol.is_not(None))
            | (Dividend.quantfury_symbol.is_not(None))
        )
        .order_by(Dividend.ex_dividend_date.desc())
    )
    all_records = session.execute(stmt).scalars().all()

    by_sym: dict[str, list[Dividend]] = {}
    for r in all_records:
        if r.symbol not in by_sym:
            by_sym[r.symbol] = []
        by_sym[r.symbol].append(r)

    projected_list: list[DividendItemResponse] = []

    for sym, hist in by_sym.items():
        if sym in confirmed_symbols:
            continue
        if sym in {"INTC"}:  # indefinitely suspended
            continue
        if len(hist) < 3:
            continue

        latest = hist[0]

        # Only project for currently active dividend-paying companies.
        # If the latest dividend occurred more than 210 days ago (~7 months),
        # the company has ceased or suspended dividend payments (e.g. ADBE, MELI, BA, AAL, GME, etc.).
        if (today - latest.ex_dividend_date).days > 210:
            continue

        if not search:
            if exchange:
                ex_clean = exchange.lower().strip()
                if "," in ex_clean:
                    ex_list = [e.strip() for e in ex_clean.split(",") if e.strip()]
                    has_match = False
                    if "bybit" in ex_list and latest.bybit_symbol:
                        has_match = True
                    if "bingx" in ex_list and latest.bingx_symbol:
                        has_match = True
                    if "quantfury" in ex_list and latest.quantfury_symbol:
                        has_match = True
                    if not has_match:
                        continue
                elif ex_clean == "bybit" and not latest.bybit_symbol:
                    continue
                elif ex_clean == "bingx" and not latest.bingx_symbol:
                    continue
                elif ex_clean == "quantfury" and not latest.quantfury_symbol:
                    continue
                elif ex_clean == "both" and not (latest.bybit_symbol and latest.bingx_symbol):
                    continue

        if asset_type and asset_type != "all":
            if (latest.asset_type or "stock").lower() != asset_type.lower():
                continue

        if search:
            q = search.strip().upper().replace("USDT", "")
            if not (
                q in sym
                or (latest.bybit_symbol and q in latest.bybit_symbol)
                or (latest.bingx_symbol and q in latest.bingx_symbol)
                or (latest.quantfury_symbol and q in latest.quantfury_symbol)
            ):
                continue

        recent_dates = [h.ex_dividend_date for h in hist[:6]]
        diffs = [(recent_dates[i] - recent_dates[i + 1]).days for i in range(len(recent_dates) - 1)]
        avg_diff = sum(diffs) / len(diffs) if diffs else 0

        is_expected = False
        target_date: date | None = None

        if 25 <= avg_diff <= 36:
            # Monthly payer (e.g. TLT, IEF, BITO, LQD, HYG, AGNC, USHY, etc.)
            is_expected = True
            days = [d.day for d in recent_dates]
            med_day = sorted(days)[len(days) // 2]
            if med_day <= 3:
                target_date = get_first_business_day(year, month)
            else:
                max_d = min(med_day, 28)
                target_date = date(year, month, max_d)
                if target_date.weekday() >= 5:
                    target_date += timedelta(days=(7 - target_date.weekday()))

        elif 75 <= avg_diff <= 110:
            # Quarterly payer (e.g. SCHD, SPY, QQQ, VOO, VTI, AAPL, MSFT, etc.)
            months = set(d.month for d in recent_dates)
            if month in months:
                is_expected = True
                same_month_hist = [h for h in hist if h.ex_dividend_date.month == month]
                if same_month_hist:
                    past_days = [h.ex_dividend_date.day for h in same_month_hist]
                    med_day = sorted(past_days)[len(past_days) // 2]
                    past_weekdays = [h.ex_dividend_date.weekday() for h in same_month_hist]
                    pref_weekday = max(set(past_weekdays), key=past_weekdays.count)
                    candidates = [
                        date(year, month, d)
                        for d in range(1, 29)
                        if date(year, month, d).weekday() == pref_weekday
                    ]
                    if candidates:
                        target_date = min(candidates, key=lambda d: abs(d.day - med_day))
                    else:
                        target_date = date(year, month, min(med_day, 28))
                else:
                    target_date = date(year, month, 23)

        if is_expected and target_date and start_date <= target_date <= end_date:
            # A past date in the current month has already occurred; never project into the past!
            if target_date < today:
                continue

            # Never project on or before the latest confirmed dividend date
            if target_date <= latest.ex_dividend_date:
                continue

            recent_amounts = [float(h.amount) for h in hist[:4]]
            proj_amount = round(sorted(recent_amounts)[len(recent_amounts) // 2], 3)

            pay_d = target_date + timedelta(days=5)
            if pay_d.weekday() >= 5:
                pay_d += timedelta(days=(7 - pay_d.weekday()))

            rec_d = target_date + timedelta(days=1)
            if rec_d.weekday() >= 5:
                rec_d += timedelta(days=(7 - rec_d.weekday()))

            freq_label = "Monthly" if 25 <= avg_diff <= 36 else "Quarterly"
            annual_multiplier = 12 if freq_label == "Monthly" else 4
            annual_div = round(proj_amount * annual_multiplier, 3)

            yield_pct = next((float(h.dividend_yield_pct) for h in hist if h.dividend_yield_pct), None)

            c_name = latest.company_name or next((h.company_name for h in hist if h.company_name), None) or KNOWN_ETF_NAMES.get(sym)
            virtual_id = -abs(hash(f"{sym}_{target_date.isoformat()}")) % 10000000

            projected_item = DividendItemResponse(
                id=virtual_id,
                symbol=sym,
                company_name=c_name,
                bybit_symbol=latest.bybit_symbol,
                bingx_symbol=latest.bingx_symbol,
                quantfury_symbol=latest.quantfury_symbol,
                asset_type=latest.asset_type or "etf",
                dividend_type="Estimated",
                amount=proj_amount,
                currency=latest.currency or "USD",
                ex_dividend_date=target_date,
                record_date=rec_d,
                payment_date=pay_d,
                indicated_annual_dividend=annual_div,
                dividend_yield_pct=yield_pct,
                frequency=freq_label,
                is_projected=True,
            )
            projected_list.append(projected_item)

    return projected_list
