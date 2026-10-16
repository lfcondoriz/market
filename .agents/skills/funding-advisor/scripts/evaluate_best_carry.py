#!/usr/bin/env python3
"""
evaluate_best_carry.py - Quantitative Funding Selection Engine
Analyzes live funding metrics and arbitrage opportunities to select the optimal assets
for a given time horizon (8h, 24h, 72h, 7d).
Zero external dependencies (uses standard library urllib, json, argparse).
"""

import argparse
import json
import math
import sys
import urllib.request
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

BACKEND_BASE_URL = "http://localhost:8001"


def fetch_json(url: str, timeout: int = 10) -> Optional[Dict[str, Any]]:
    try:
        req = urllib.request.Request(
            url,
            headers={"User-Agent": "AntigravityFundingAdvisor/1.0", "Accept": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status == 200:
                return json.loads(resp.read().decode("utf-8"))
    except Exception as exc:
        print(f"[!] Error fetching {url}: {exc}", file=sys.stderr)
    return None


def evaluate_screener_item(
    item: Dict[str, Any],
    horizon: str,
    min_volume: float,
    min_score: float,
) -> Optional[Dict[str, Any]]:
    """
    Evaluates a single item from /api/v1/funding-rates/summary according to horizon.
    Returns evaluated dict or None if filtered out.
    """
    sym = item.get("symbol", "")
    exchange = (item.get("exchange") or "bybit").lower()
    cat = (item.get("symbol_type") or "crypto").lower()
    turnover = float(item.get("turnover_24h") or 0.0)
    
    # 1. Liquidity filter
    if turnover > 0 and turnover < min_volume:
        return None

    # Key Quantitative Metrics
    live_rate_pct = float(item.get("live_funding_rate_pct") or item.get("latest_funding_rate_pct") or 0.0)
    median_7d = float(item.get("median_7d_pct") or 0.0)
    decay_ratio = float(item.get("decay_ratio") or 1.0) if item.get("decay_ratio") is not None else 1.0
    cqs = float(item.get("carry_quality_score") or 0.0)
    trend = item.get("funding_trend") or "STEADY"
    be_hrs = float(item.get("breakeven_hours") or 999.0)
    pos_ratio = float(item.get("pos_ratio_pct") or 50.0)
    history_days = float(item.get("history_days") or 0.0)
    stability = float(item.get("stability_score") or 0.0)
    interval_mins = int(item.get("funding_interval") or 480)
    intervals_per_day = 1440.0 / interval_mins if interval_mins > 0 else 3.0

    # We seek assets that pay us:
    # If live_rate_pct > 0, we SHORT perp to collect funding.
    # If live_rate_pct < 0, we LONG perp to collect funding.
    earning_direction = "SHORT_PERP" if live_rate_pct >= 0 else "LONG_PERP"
    abs_live_rate = abs(live_rate_pct)
    abs_median_7d = abs(median_7d)

    # Hard Filter: minimum absolute rate (ignore dust < 0.003%)
    if abs_live_rate < 0.003:
        return None

    reasons: List[str] = []
    risks: List[str] = []
    trap_warning: Optional[str] = None

    # Check for Traps (OUST cases)
    if cqs < min_score:
        trap_warning = f"CQS Score bajo ({cqs:.1f}/100). Historial inconsistente o reversión reciente."
    if trend == "REVERSAL_RISK":
        trap_warning = "Riesgo de Reversión activo. Consistencia < 75% o cambio de signo contra la mediana de 7 días."

    # Horizon-specific evaluation
    if horizon == "8h":
        # Sniping: only cares about the next single settlement
        if be_hrs > 12.0:
            return None  # Needs to break-even within ~1 cycle
        
        projected_rate = abs_live_rate
        projected_yield_pct = projected_rate - 0.055  # after round-trip trading fee approx
        score = (abs_live_rate * 50.0) + (100.0 / max(1.0, be_hrs))
        reasons.append(f"Tasa de corte próxima: {live_rate_pct:+.4f}%")
        reasons.append(f"Amortiza comisiones en {be_hrs:.1f} horas")

    elif horizon == "24h":
        # 1 day carry: 3 cycles
        if trap_warning:
            return None  # Do not carry traps for 24h
        if be_hrs > 24.0:
            return None
        if decay_ratio < 0.50:
            return None  # Rate is decaying too fast
        
        # Realistic projection: 1 cycle at live rate + remaining at median
        projected_rate_3c = abs_live_rate + (intervals_per_day - 1.0) * abs_median_7d
        projected_yield_pct = projected_rate_3c - 0.055
        
        score = (cqs * 0.40) + (projected_yield_pct * 30.0) + (max(0.0, stability) * 10.0)
        reasons.append(f"Carry Quality Score robusto: {cqs:.1f}/100")
        reasons.append(f"Tendencia {trend}: Mediana 7D de {median_7d:+.4f}%")
        if decay_ratio > 1.30:
            reasons.append("Tasa acelerando respecto a su promedio semanal")

    elif horizon == "72h":
        # 3 days carry: 9 cycles
        if trap_warning or cqs < 55.0 or pos_ratio < 80.0:
            return None
        if be_hrs > 36.0 or decay_ratio < 0.65:
            return None

        projected_rate_9c = abs_live_rate + (intervals_per_day * 3.0 - 1.0) * abs_median_7d
        projected_yield_pct = projected_rate_9c - 0.055
        score = (cqs * 0.45) + (projected_yield_pct * 15.0) + (stability * 20.0)
        reasons.append(f"Alta persistencia de cobro: {pos_ratio:.1f}% periodos favorables")
        reasons.append(f"Mediana 7D sostenida en {median_7d:+.4f}%")

    else:  # '7d' Weekly Carry
        if trap_warning or cqs < 65.0 or history_days < 30.0 or pos_ratio < 85.0:
            return None
        
        projected_rate_7d = intervals_per_day * 7.0 * abs_median_7d
        projected_yield_pct = projected_rate_7d - 0.055
        score = (cqs * 0.40) + (pos_ratio * 0.30) + (min(365.0, history_days) / 365.0 * 20.0) + (stability * 10.0)
        reasons.append(f"Historial maduro ({history_days:.0f} días) con consistencia {pos_ratio:.1f}%")
        reasons.append(f"Mediana 7D estable en {median_7d:+.4f}%")

    if decay_ratio < 0.70:
        risks.append(f"La tasa se está desinflando (Ratio 24h/7d: {decay_ratio:.2f}x)")
    if turnover > 0 and turnover < 250000:
        risks.append(f"Volumen diario moderado (${turnover:,.0f} USD)")

    return {
        "symbol": sym,
        "display_name": item.get("display_name") or sym,
        "exchange": exchange,
        "category": cat,
        "strategy_direction": earning_direction,
        "current_rate_pct": live_rate_pct,
        "median_7d_pct": median_7d,
        "cqs_score": round(cqs, 1),
        "funding_trend": trend,
        "decay_ratio": round(decay_ratio, 2),
        "breakeven_hours": round(be_hrs, 1),
        "pos_ratio_pct": round(pos_ratio, 1),
        "history_days": round(history_days, 1),
        "projected_yield_pct": round(projected_yield_pct, 4),
        "selection_score": round(score, 2),
        "reasons": reasons,
        "risks": risks,
        "trap_warning": trap_warning,
    }


def evaluate_arbitrage_item(
    item: Dict[str, Any],
    horizon: str,
    capital_usd: float,
) -> Optional[Dict[str, Any]]:
    """
    Evaluates Quantfury vs Perp delta-neutral opportunities.
    """
    sym = item.get("symbol", "")
    exchange = item.get("exchange", "bingx")
    net_1c_usd = float(item.get("total_net_1c_usd") or 0.0)
    net_3c_usd = float(item.get("total_net_3c_usd") or 0.0)
    proj_3c_usd = float(item.get("projected_net_3c_usd") or net_3c_usd)
    be_cycles = float(item.get("breakeven_cycles") or 999.0)
    funding_rate_pct = float(item.get("funding_rate_pct") or 0.0)
    trend = item.get("funding_trend") or "STEADY"
    median_7d = float(item.get("median_7d_pct") or 0.0) if item.get("median_7d_pct") is not None else None
    strat_dir = item.get("strategy_direction") or "SHORT_PERP_LONG_QF"

    # Only consider profitable operations
    if horizon == "8h":
        if net_1c_usd <= 0 or be_cycles > 1.2:
            return None
        projected_profit_usd = net_1c_usd
        score = (net_1c_usd / (capital_usd * 0.0001)) + (20.0 / be_cycles)
    else:  # 24h or longer
        if proj_3c_usd <= 0 or be_cycles > 3.0:
            return None
        projected_profit_usd = proj_3c_usd
        score = (proj_3c_usd / (capital_usd * 0.0001)) + (15.0 / be_cycles)

    reasons = [
        f"100% Delta-Neutral con Quantfury Spot (0% comisiones spot)",
        f"Break-even en {be_cycles:.1f} cortes",
        f"Ganancia neta esperada: ${projected_profit_usd:+.2f} USD con capital ${capital_usd:,.0f}",
    ]
    if median_7d is not None:
        reasons.append(f"Mediana 7D histórica: {median_7d:+.4f}%")

    risks = []
    if trend == "DECAYING":
        risks.append("La tasa en el exchange está en desinflamiento reciente")
    if be_cycles > 2.0:
        risks.append("Requiere permanecer más de 16 horas para absorber spread de entrada/salida")

    return {
        "symbol": sym,
        "asset_name": item.get("asset_name") or sym,
        "exchange": exchange,
        "perp_symbol": item.get("perp_symbol"),
        "qf_symbol": item.get("qf_symbol"),
        "strategy_direction": strat_dir,
        "funding_rate_pct": funding_rate_pct,
        "median_7d_pct": median_7d,
        "funding_trend": trend,
        "breakeven_cycles": be_cycles,
        "net_1c_usd": net_1c_usd,
        "net_3c_usd": net_3c_usd,
        "projected_profit_usd": round(projected_profit_usd, 2),
        "selection_score": round(score, 2),
        "reasons": reasons,
        "risks": risks,
    }


def main():
    parser = argparse.ArgumentParser(description="Quantitative Funding Advisor Engine")
    parser.add_argument("--horizon", choices=["8h", "24h", "72h", "7d"], default="24h", help="Investment horizon")
    parser.add_argument("--delta-neutral", action="store_true", help="Analyze Quantfury Delta-Neutral pairs")
    parser.add_argument("--exchange", choices=["all", "bybit", "bingx"], default="all", help="Exchange filter")
    parser.add_argument("--category", choices=["all", "crypto", "stock", "etf", "commodity"], default="all", help="Category filter")
    parser.add_argument("--capital", type=float, default=10000.0, help="Simulated capital allocation USD")
    parser.add_argument("--min-volume", type=float, default=100000.0, help="Minimum 24h turnover in USD")
    parser.add_argument("--top", type=int, default=5, help="Number of top picks to return")
    args = parser.parse_args()

    now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")

    if args.delta_neutral:
        # Fetch Arbitrage POC
        url = f"{BACKEND_BASE_URL}/api/v1/arbitrage/poc?category={args.category}&capital={args.capital}"
        data = fetch_json(url)
        if not data or not data.get("items"):
            print(json.dumps({"error": "Failed to fetch arbitrage data", "timestamp": now_str}))
            sys.exit(1)

        raw_items = data["items"]
        evaluated = []
        for it in raw_items:
            if args.exchange != "all" and it.get("exchange") != args.exchange:
                continue
            ev = evaluate_arbitrage_item(it, args.horizon, args.capital)
            if ev:
                evaluated.append(ev)

        evaluated.sort(key=lambda x: x["selection_score"], reverse=True)
        top_picks = evaluated[:args.top]

        output = {
            "timestamp": now_str,
            "mode": "delta_neutral_quantfury",
            "horizon": args.horizon,
            "capital_usd": args.capital,
            "evaluated_count": len(raw_items),
            "profitable_candidates_count": len(evaluated),
            "top_picks": top_picks,
            "recommendation_summary": f"Se evaluaron {len(raw_items)} pares delta-neutral. Top {len(top_picks)} seleccionados para horizonte {args.horizon}."
        }
        print(json.dumps(output, indent=2))
        return

    # Standard Screener mode
    url = f"{BACKEND_BASE_URL}/api/v1/funding-rates/summary?category=linear&exchange={args.exchange}"
    data = fetch_json(url)
    if not data or not data.get("items"):
        print(json.dumps({"error": "Failed to fetch market summary data", "timestamp": now_str}))
        sys.exit(1)

    raw_items = data["items"]
    evaluated = []
    traps_found = []

    for it in raw_items:
        # Category filter
        st = (it.get("symbol_type") or "crypto").lower()
        if args.category != "all" and st != args.category:
            continue
        
        # Check traps for reporting
        cqs = float(it.get("carry_quality_score") or 0.0)
        rate = float(it.get("live_funding_rate_pct") or 0.0)
        trend = it.get("funding_trend") or "STEADY"
        if abs(rate) > 0.05 and (cqs < 30.0 or trend == "REVERSAL_RISK"):
            traps_found.append({
                "symbol": it.get("symbol"),
                "rate": rate,
                "cqs": cqs,
                "trend": trend,
                "trap_reason": f"Tasa alta ({rate:+.4f}%) pero CQS bajo ({cqs:.1f}) y {trend}."
            })

        ev = evaluate_screener_item(it, args.horizon, args.min_volume, min_score=40.0)
        if ev:
            # Calculate dollar profit projection based on capital
            ev["projected_profit_usd"] = round(args.capital * (ev["projected_yield_pct"] / 100.0), 2)
            evaluated.append(ev)

    evaluated.sort(key=lambda x: x["selection_score"], reverse=True)
    top_picks = evaluated[:args.top]

    output = {
        "timestamp": now_str,
        "mode": "directional_carry_scanner",
        "horizon": args.horizon,
        "capital_usd": args.capital,
        "evaluated_count": len(raw_items),
        "qualifying_count": len(evaluated),
        "top_picks": top_picks,
        "traps_avoided": traps_found[:3],
        "recommendation_summary": f"Se analizaron {len(raw_items)} contratos en {args.exchange.upper()}. {len(evaluated)} pasaron todos los filtros cuantitativos para {args.horizon}."
    }
    print(json.dumps(output, indent=2))


if __name__ == "__main__":
    main()
