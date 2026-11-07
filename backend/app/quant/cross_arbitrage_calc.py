"""
cross_arbitrage_calc.py - Quantitative Cross-Exchange Delta-Neutral Arbitrage Engine.
Pure mathematical model with zero database or network dependencies.

Calculates:
- Dual-leg funding spreads normalized to 8h, 24h, and APR %
- Bid/Ask spreads and Basis dislocations for Market (Taker) vs Limit (Maker) modes
- Round-trip commissions across both exchanges with user discounts/VIP tiers
- Capital allocation (50/50 split), notional leverage scaling (1x - 10x)
- Net ROI per period (8h, 24h, 72h)
- Exact Breakeven hours
- Estimated Liquidation Prices and Safety Margin Buffer %
"""

from dataclasses import dataclass
from typing import Literal

ExecutionMode = Literal["market", "limit"]


# Default base fee rates (VIP 0)
EXCHANGE_BASE_FEES = {
    "bybit": {"maker": 0.00020, "taker": 0.00055},
    "bingx": {"maker": 0.00020, "taker": 0.00050},
    "hyperliquid": {"maker": 0.00010, "taker": 0.00035},
    "binance": {"maker": 0.00020, "taker": 0.00050},
    "quantfury": {"maker": 0.00000, "taker": 0.00000},
}


@dataclass(frozen=True)
class CrossArbitrageMetrics:
    long_exchange: str
    short_exchange: str
    direction_label: str
    execution_mode: ExecutionMode

    # Reference & Execution Prices
    ref_price: float
    price_long_in: float
    price_long_out: float
    price_short_in: float
    price_short_out: float

    # Basis & Spread Metrics
    basis_in_usd: float
    basis_in_pct: float
    basis_out_usd: float
    basis_out_pct: float
    spread_total_usd: float
    spread_total_pct: float

    # Funding Rates & Yields (Annualized / Normalized)
    funding_rate_long_raw: float
    funding_rate_short_raw: float
    funding_spread_8h_pct: float
    funding_spread_24h_pct: float
    funding_spread_apr_pct: float

    # Commission / Fee Structure (Round-trip across both legs)
    fee_rate_long: float
    fee_rate_short: float
    fee_long_roundtrip_usd: float
    fee_short_roundtrip_usd: float
    fee_total_usd: float
    fee_total_pct: float

    # Unit Net Returns (per 1 coin/share)
    funding_8h_usd: float
    funding_24h_usd: float
    funding_72h_usd: float
    net_8h_usd: float
    net_8h_pct: float
    net_24h_usd: float
    net_24h_pct: float
    net_72h_usd: float
    net_72h_pct: float

    # Breakeven
    breakeven_hours: float
    breakeven_cycles_8h: float
    is_profitable_8h: bool
    is_profitable_24h: bool

    # Capital, Margins & Leverage Scaling
    capital_usd: float
    leverage: int
    margin_long_usd: float
    margin_short_usd: float
    notional_per_leg_usd: float
    total_notional_usd: float
    units: float
    total_net_8h_usd: float
    total_net_24h_usd: float
    total_net_72h_usd: float

    # Risk & Liquidation Estimates
    liq_price_short: float | None
    liq_price_long: float | None
    safety_buffer_pct: float


def get_effective_fee_rate(
    exchange: str,
    mode: ExecutionMode,
    referral_discount_pct: float = 0.0,
) -> float:
    """Returns effective fee rate for an exchange according to mode and discount."""
    ex_key = exchange.lower()
    base = EXCHANGE_BASE_FEES.get(ex_key, {"maker": 0.0002, "taker": 0.0005})
    rate = base["maker"] if mode == "limit" else base["taker"]
    if ex_key == "quantfury":
        return 0.0
    discount_mult = max(0.0, 1.0 - (referral_discount_pct / 100.0))
    return rate * discount_mult


def calculate_cross_arbitrage(
    long_exchange: str,
    short_exchange: str,
    long_bid: float,
    long_ask: float,
    short_bid: float,
    short_ask: float,
    funding_rate_long_raw: float,
    funding_rate_short_raw: float,
    interval_long_hours: int = 8,
    interval_short_hours: int = 8,
    execution_mode: ExecutionMode = "market",
    capital_usd: float = 10000.0,
    leverage: int = 1,
    referral_discount_pct: float = 0.0,
) -> CrossArbitrageMetrics:
    """
    Computes delta-neutral carry metrics crossing any two exchanges.

    Execution Modes:
    - 'market' (Taker):
        Long enters at Ask, exits at Bid.
        Short enters at Bid, exits at Ask.
        Incurs full bid-ask spread and taker fees on both legs.
    - 'limit' (Maker):
        Long enters at Bid (passive limit), exits at Ask.
        Short enters at Ask (passive limit), exits at Bid.
        Captures spread (maker prices) and incurs lower maker fees.
    """
    # 1. Determine execution prices based on mode
    if execution_mode == "market":
        # Aggressive entry: Long buys at Ask, Short sells at Bid
        price_long_in = long_ask
        price_short_in = short_bid
        # Aggressive exit: Long sells at Bid, Short covers at Ask
        price_long_out = long_bid
        price_short_out = short_ask
    else:
        # Passive limit entry: Long posts Bid, Short posts Ask
        price_long_in = long_bid
        price_short_in = short_ask
        # Passive limit exit: Long posts Ask, Short covers at Bid
        price_long_out = long_ask
        price_short_out = short_bid

    # Reference price (mid price or entry price)
    ref_price = (price_long_in + price_short_in) / 2.0 if (price_long_in + price_short_in) > 0 else max(price_long_in, price_short_in)
    if ref_price <= 0:
        ref_price = 1.0

    # 2. Basis & Spread Calculations
    # Basis in: selling short price minus buying long price
    basis_in_usd = price_short_in - price_long_in
    basis_in_pct = (basis_in_usd / ref_price * 100.0) if ref_price > 0 else 0.0

    # Basis out: selling long price minus covering short price
    basis_out_usd = price_long_out - price_short_out
    basis_out_pct = (basis_out_usd / ref_price * 100.0) if ref_price > 0 else 0.0

    spread_total_usd = basis_in_usd + basis_out_usd
    spread_total_pct = (spread_total_usd / ref_price * 100.0) if ref_price > 0 else 0.0

    # 3. Normalized Funding Rates & Spreads
    # Normalized 8h rate per leg
    norm_8h_mult_long = 8.0 / max(1, interval_long_hours)
    norm_8h_mult_short = 8.0 / max(1, interval_short_hours)

    funding_8h_long_pct = funding_rate_long_raw * norm_8h_mult_long * 100.0
    funding_8h_short_pct = funding_rate_short_raw * norm_8h_mult_short * 100.0

    # In Long leg: we PAY positive funding, RECEIVE negative funding -> Net received = -funding_long
    # In Short leg: we RECEIVE positive funding, PAY negative funding -> Net received = +funding_short
    # Net Spread 8h = Funding_received_short - Funding_paid_long
    funding_spread_8h_pct = funding_8h_short_pct - funding_8h_long_pct
    funding_spread_24h_pct = funding_spread_8h_pct * 3.0
    funding_spread_apr_pct = funding_spread_24h_pct * 365.0

    # Funding income in USD per 1 unit
    funding_8h_usd = ref_price * (funding_spread_8h_pct / 100.0)
    funding_24h_usd = funding_8h_usd * 3.0
    funding_72h_usd = funding_8h_usd * 9.0

    # 4. Round-Trip Commissions across both exchanges
    fee_rate_long = get_effective_fee_rate(long_exchange, execution_mode, referral_discount_pct)
    fee_rate_short = get_effective_fee_rate(short_exchange, execution_mode, referral_discount_pct)

    fee_long_roundtrip_usd = (price_long_in + price_long_out) * fee_rate_long
    fee_short_roundtrip_usd = (price_short_in + price_short_out) * fee_rate_short
    fee_total_usd = fee_long_roundtrip_usd + fee_short_roundtrip_usd
    fee_total_pct = (fee_total_usd / ref_price * 100.0) if ref_price > 0 else 0.0

    # 5. Net Returns per Unit (per 1 coin/contract)
    # Net = Funding + Spread (Price Basis effect) - Commissions
    net_8h_usd = funding_8h_usd + spread_total_usd - fee_total_usd
    net_8h_pct = (net_8h_usd / ref_price * 100.0) if ref_price > 0 else 0.0

    net_24h_usd = funding_24h_usd + spread_total_usd - fee_total_usd
    net_24h_pct = (net_24h_usd / ref_price * 100.0) if ref_price > 0 else 0.0

    net_72h_usd = funding_72h_usd + spread_total_usd - fee_total_usd
    net_72h_pct = (net_72h_usd / ref_price * 100.0) if ref_price > 0 else 0.0

    # 6. Exact Breakeven Time in Hours
    # Cost to cover = Commissions minus favorable price basis (if any)
    cost_to_cover_usd = fee_total_usd - spread_total_usd
    funding_per_hour_usd = funding_24h_usd / 24.0

    if cost_to_cover_usd <= 0:
        breakeven_hours = 0.0  # Already profitable on entry thanks to favorable price basis
        breakeven_cycles_8h = 0.0
    elif funding_per_hour_usd > 0:
        breakeven_hours = round(cost_to_cover_usd / funding_per_hour_usd, 1)
        breakeven_cycles_8h = round(breakeven_hours / 8.0, 1)
    else:
        breakeven_hours = 9999.0
        breakeven_cycles_8h = 999.0

    # 7. Capital Allocation & Leverage Scaling
    # Capital is split 50% in Exchange Long and 50% in Exchange Short
    margin_long_usd = capital_usd / 2.0
    margin_short_usd = capital_usd / 2.0
    notional_per_leg_usd = margin_long_usd * max(1, leverage)
    total_notional_usd = notional_per_leg_usd * 2.0

    units = (notional_per_leg_usd / ref_price) if ref_price > 0 else 0.0
    total_net_8h_usd = round(units * net_8h_usd, 2)
    total_net_24h_usd = round(units * net_24h_usd, 2)
    total_net_72h_usd = round(units * net_72h_usd, 2)

    # 8. Estimated Liquidation & Margin Safety Buffer
    # Maintenance margin assumption: 0.5% (crypto standard for 1x-10x)
    mm_rate = 0.005
    if leverage > 1:
        # Short position liquidation: price increases by ~(1/leverage - mm_rate)
        max_rise_pct = max(0.0, (1.0 / leverage) - mm_rate)
        liq_price_short = round(price_short_in * (1.0 + max_rise_pct), 4)

        # Long position liquidation: price drops by ~(1/leverage - mm_rate)
        max_drop_pct = max(0.0, (1.0 / leverage) - mm_rate)
        liq_price_long = round(price_long_in * (1.0 - max_drop_pct), 4)

        safety_buffer_pct = round(max_rise_pct * 100.0, 2)
    else:
        # At 1x leverage, Short cannot be liquidated unless price doubles (100% rise),
        # Long has no liquidation risk (unleveraged spot/perp).
        liq_price_short = round(price_short_in * 2.0, 4)
        liq_price_long = 0.0
        safety_buffer_pct = 100.0

    direction_label = f"Long {long_exchange.capitalize()} / Short {short_exchange.capitalize()}"

    return CrossArbitrageMetrics(
        long_exchange=long_exchange.lower(),
        short_exchange=short_exchange.lower(),
        direction_label=direction_label,
        execution_mode=execution_mode,
        ref_price=round(ref_price, 4),
        price_long_in=round(price_long_in, 4),
        price_long_out=round(price_long_out, 4),
        price_short_in=round(price_short_in, 4),
        price_short_out=round(price_short_out, 4),
        basis_in_usd=round(basis_in_usd, 4),
        basis_in_pct=round(basis_in_pct, 4),
        basis_out_usd=round(basis_out_usd, 4),
        basis_out_pct=round(basis_out_pct, 4),
        spread_total_usd=round(spread_total_usd, 4),
        spread_total_pct=round(spread_total_pct, 4),
        funding_rate_long_raw=funding_rate_long_raw,
        funding_rate_short_raw=funding_rate_short_raw,
        funding_spread_8h_pct=round(funding_spread_8h_pct, 4),
        funding_spread_24h_pct=round(funding_spread_24h_pct, 4),
        funding_spread_apr_pct=round(funding_spread_apr_pct, 2),
        fee_rate_long=round(fee_rate_long, 6),
        fee_rate_short=round(fee_rate_short, 6),
        fee_long_roundtrip_usd=round(fee_long_roundtrip_usd, 4),
        fee_short_roundtrip_usd=round(fee_short_roundtrip_usd, 4),
        fee_total_usd=round(fee_total_usd, 4),
        fee_total_pct=round(fee_total_pct, 4),
        funding_8h_usd=round(funding_8h_usd, 4),
        funding_24h_usd=round(funding_24h_usd, 4),
        funding_72h_usd=round(funding_72h_usd, 4),
        net_8h_usd=round(net_8h_usd, 4),
        net_8h_pct=round(net_8h_pct, 4),
        net_24h_usd=round(net_24h_usd, 4),
        net_24h_pct=round(net_24h_pct, 4),
        net_72h_usd=round(net_72h_usd, 4),
        net_72h_pct=round(net_72h_pct, 4),
        breakeven_hours=breakeven_hours,
        breakeven_cycles_8h=breakeven_cycles_8h,
        is_profitable_8h=(net_8h_usd > 0),
        is_profitable_24h=(net_24h_usd > 0),
        capital_usd=capital_usd,
        leverage=leverage,
        margin_long_usd=round(margin_long_usd, 2),
        margin_short_usd=round(margin_short_usd, 2),
        notional_per_leg_usd=round(notional_per_leg_usd, 2),
        total_notional_usd=round(total_notional_usd, 2),
        units=round(units, 4),
        total_net_8h_usd=total_net_8h_usd,
        total_net_24h_usd=total_net_24h_usd,
        total_net_72h_usd=total_net_72h_usd,
        liq_price_short=liq_price_short,
        liq_price_long=liq_price_long,
        safety_buffer_pct=safety_buffer_pct,
    )
