"""
arbitrage_calc.py - Pure Quantitative Delta-Neutral Arbitrage Engine
Zero database or network dependencies.
Exact mathematical modeling of spreads, exchange fees, funding yields, and capital allocation.
"""

from dataclasses import dataclass
from typing import Literal

StrategyDirection = Literal["SHORT_PERP_LONG_QF", "LONG_PERP_SHORT_QF"]


@dataclass(frozen=True)
class ArbitrageMetrics:
    strategy_direction: StrategyDirection
    direction_label: str
    ref_price: float
    spread_in_usd: float
    spread_out_usd: float
    spread_total_usd: float
    spread_total_pct: float
    effective_fee_per_side: float
    round_trip_fee_pct: float
    fee_total_usd: float
    funding_1c_usd: float
    funding_3c_usd: float
    net_1c_usd: float
    net_1c_pct: float
    net_3c_usd: float
    net_3c_pct: float
    breakeven_cycles: float
    units: float
    total_funding_1c_usd: float
    total_net_1c_usd: float
    total_net_3c_usd: float
    is_profitable_1c: bool
    is_profitable_3c: bool


def calculate_delta_neutral_arbitrage(
    perp_bid: float,
    perp_ask: float,
    qf_bid: float,
    qf_ask: float,
    funding_rate_raw: float,
    base_taker_fee: float = 0.00055,
    referral_discount_pct: float = 0.0,
    capital_usd: float = 10000.0,
    funding_interval_hours: int = 8,
) -> ArbitrageMetrics:
    """
    Computes exact execution metrics for a Delta-Neutral carry position crossing
    Perpetual Futures on an exchange (taker fees) with Spot on Quantfury (zero commissions).
    Handles dynamic funding intervals (e.g. 1h for Hyperliquid, 4h, 8h).
    """
    # 1. Strategy direction determined by funding rate sign:
    # If funding >= 0: Longs pay Shorts -> Short Perp + Long Spot QF
    # If funding < 0:  Shorts pay Longs -> Long Perp + Short Spot QF
    if funding_rate_raw >= 0:
        strat_dir: StrategyDirection = "SHORT_PERP_LONG_QF"
        label = "Short Perp / Long QF"
        ref_price = perp_bid
        # Entry: Sell Perp at Bid, Buy QF at Ask
        spread_in = perp_bid - qf_ask
        # Exit: Buy Perp at Ask, Sell QF at Bid
        spread_out = qf_bid - perp_ask
    else:
        strat_dir = "LONG_PERP_SHORT_QF"
        label = "Long Perp / Short QF"
        ref_price = perp_ask
        # Entry: Buy Perp at Ask, Sell (Short) QF at Bid
        spread_in = qf_bid - perp_ask
        # Exit: Sell Perp at Bid, Buy (Cover) QF at Ask
        spread_out = perp_bid - qf_ask

    spread_total_usd = spread_in + spread_out
    spread_total_pct = (spread_total_usd / ref_price * 100.0) if ref_price > 0 else 0.0

    # 2. Commissions (Quantfury spot is 0% commission, exchange taker is charged on open & close)
    effective_fee_per_side = base_taker_fee * (1.0 - (referral_discount_pct / 100.0))
    round_trip_fee_pct = 2.0 * effective_fee_per_side * 100.0
    fee_total_usd = -2.0 * effective_fee_per_side * ref_price

    # 3. Funding Income (Always positive income because we trade in the earning direction)
    # Scaled to 24-hour carry period according to settlement frequency (24 for 1h, 3 for 8h, 6 for 4h)
    cycles_in_24h = max(1.0, 24.0 / max(1, funding_interval_hours))
    funding_1c_usd = ref_price * abs(funding_rate_raw)
    funding_3c_usd = cycles_in_24h * funding_1c_usd

    # 4. Net Returns per Unit
    net_1c_usd = funding_1c_usd + spread_total_usd + fee_total_usd
    net_1c_pct = (net_1c_usd / ref_price * 100.0) if ref_price > 0 else 0.0

    net_3c_usd = funding_3c_usd + spread_total_usd + fee_total_usd
    net_3c_pct = (net_3c_usd / ref_price * 100.0) if ref_price > 0 else 0.0

    # 5. Breakeven cycles
    if funding_1c_usd > 0:
        cost_to_cover = -(spread_total_usd + fee_total_usd)
        if cost_to_cover > 0:
            breakeven_cycles = round(cost_to_cover / funding_1c_usd, 1)
        else:
            breakeven_cycles = 1.0  # Already in profit even with 1 cycle
    else:
        breakeven_cycles = 999.0

    # 6. Capital Scaling
    units = (capital_usd / ref_price) if ref_price > 0 else 0.0
    total_funding_1c = round(units * funding_1c_usd, 2)
    total_net_1c = round(units * net_1c_usd, 2)
    total_net_3c = round(units * net_3c_usd, 2)

    return ArbitrageMetrics(
        strategy_direction=strat_dir,
        direction_label=label,
        ref_price=round(ref_price, 4),
        spread_in_usd=round(spread_in, 4),
        spread_out_usd=round(spread_out, 4),
        spread_total_usd=round(spread_total_usd, 4),
        spread_total_pct=round(spread_total_pct, 4),
        effective_fee_per_side=effective_fee_per_side,
        round_trip_fee_pct=round(round_trip_fee_pct, 4),
        fee_total_usd=round(fee_total_usd, 4),
        funding_1c_usd=round(funding_1c_usd, 4),
        funding_3c_usd=round(funding_3c_usd, 4),
        net_1c_usd=round(net_1c_usd, 4),
        net_1c_pct=round(net_1c_pct, 4),
        net_3c_usd=round(net_3c_usd, 4),
        net_3c_pct=round(net_3c_pct, 4),
        breakeven_cycles=breakeven_cycles,
        units=round(units, 4),
        total_funding_1c_usd=total_funding_1c,
        total_net_1c_usd=total_net_1c,
        total_net_3c_usd=total_net_3c,
        is_profitable_1c=(net_1c_usd > 0),
        is_profitable_3c=(net_3c_usd > 0),
    )
