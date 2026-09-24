import logging
import math
from datetime import datetime, timezone
from typing import Any

import numpy as np
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.connection import engine
from app.models.kline import Kline
from app.schemas.backtest import (
    GridBacktestRequest,
    GridBacktestResponse,
    GridBacktestSummary,
    GridEquityPoint,
    GridTradeItem,
)
from app.schemas.kline import KlinePoint
from app.services.kline_service import get_kline_history

logger = logging.getLogger(__name__)


def generate_grid_prices(
    min_price: float,
    max_price: float,
    grid_levels: int,
    grid_type: str = "arithmetic",
) -> np.ndarray:
    """
    Generate the discrete price levels for the grid.
    """
    if grid_levels < 2:
        grid_levels = 2
    if grid_type == "geometric":
        ratio = (max_price / min_price) ** (1.0 / (grid_levels - 1))
        return min_price * (ratio ** np.arange(grid_levels))
    # Default: arithmetic
    return np.linspace(min_price, max_price, grid_levels)


def downsample_candles_for_display(
    candles: list[KlinePoint],
    max_points: int = 2000,
) -> tuple[list[KlinePoint], dict[int, int]]:
    """
    Downsample raw candles to a display-friendly resolution (max ~2000 points)
    to ensure 60fps responsiveness on the chart canvas without visual saturation.
    Also returns a time_map mapping original candle timestamps to downsampled timestamps.
    """
    n = len(candles)
    if n <= max_points:
        return candles, {}

    step = max(1, n // max_points)
    display_candles: list[KlinePoint] = []
    time_map: dict[int, int] = {}

    for i in range(0, n, step):
        chunk = candles[i : i + step]
        if not chunk:
            continue
        c_open = chunk[0].open
        c_high = max(c.high for c in chunk)
        c_low = min(c.low for c in chunk)
        c_close = chunk[-1].close
        c_vol = sum(c.volume for c in chunk)
        c_time = chunk[0].time
        c_iso = chunk[0].timestamp_iso

        for c in chunk:
            time_map[c.time] = c_time

        display_candles.append(
            KlinePoint(
                time=c_time,
                timestamp_iso=c_iso,
                open=c_open,
                high=c_high,
                low=c_low,
                close=c_close,
                volume=c_vol,
                turnover=None,
            )
        )

    return display_candles, time_map


def execute_grid_simulation(
    request: GridBacktestRequest,
) -> GridBacktestResponse:
    """
    High-performance simulation of a Grid Trading Bot against historical candlestick data.
    """
    # 1. Fetch historical candles using our high-speed TimescaleDB service
    kline_response = get_kline_history(
        symbol=request.symbol.upper(),
        category=request.category,
        interval=request.interval,
        exchange=request.exchange.lower(),
        start_time=request.start_date,
        end_time=request.end_date,
        limit=2000000,
        ascending=True,
    )

    candles = kline_response.data
    if not candles or len(candles) < 2:
        raise ValueError(
            f"No hay suficientes velas históricas para {request.symbol} en el rango seleccionado."
        )

    # 2. Build grid levels
    grid_prices = generate_grid_prices(
        min_price=request.min_price,
        max_price=request.max_price,
        grid_levels=request.grid_levels,
        grid_type=request.grid_type,
    )

    p0 = candles[0].open
    order_size_usd = request.usd_balance / request.grid_levels

    # Determine initial split: levels below p0 are BUYs, levels above p0 are SELLs
    initial_sell_levels = [p for p in grid_prices if p > p0]
    initial_buy_levels = [p for p in grid_prices if p <= p0]

    # Initialize portfolio state
    # Spot / Linear Grid: Capital is split. Buy inventory upfront for initial sell levels.
    inventory_coin = 0.0
    total_fees = 0.0
    cash = request.usd_balance

    trades: list[GridTradeItem] = []
    cumulative_profit = 0.0
    winning_cycles = 0
    total_cycles = 0

    # Upfront purchase of inventory for the sell grid orders
    active_sells: dict[float, dict[str, float]] = {}
    for sell_level in initial_sell_levels:
        cost = order_size_usd
        fee = cost * request.taker_fee
        coin_bought = (cost - fee) / p0
        cash -= cost
        inventory_coin += coin_bought
        total_fees += fee
        active_sells[sell_level] = {
            "amount_usd": cost,
            "cost_basis": p0,
            "qty_coin": coin_bought,
        }

    # Pending buy orders:
    active_buys: dict[float, float] = {p: order_size_usd for p in initial_buy_levels}

    equity_curve: list[GridEquityPoint] = []
    max_equity = request.usd_balance
    max_drawdown_pct = 0.0

    # Downsampling interval for equity curve to keep payload responsive (max ~500 points)
    equity_step = max(1, len(candles) // 500)

    for i, candle in enumerate(candles):
        c_time = candle.time
        c_dt = candle.timestamp_iso
        high = candle.high
        low = candle.low
        close = candle.close

        # Check BUY orders (triggered when low touches or penetrates buy price)
        # Sort buys descending so highest buy fills first
        for buy_p in sorted(list(active_buys.keys()), reverse=True):
            if low <= buy_p:
                amt = active_buys.pop(buy_p)
                fee = amt * request.maker_fee
                total_fees += fee
                cash -= amt
                qty = (amt - fee) / buy_p
                inventory_coin += qty

                trades.append(
                    GridTradeItem(
                        time=c_time,
                        timestamp_iso=c_dt,
                        trade_type="buy",
                        grid_level=int(np.searchsorted(grid_prices, buy_p)) + 1,
                        price=round(buy_p, 4),
                        amount_usd=round(amt, 2),
                        qty_coin=round(qty, 6),
                        fee_usd=round(fee, 4),
                        profit_usd=None,
                        cumulative_profit_usd=round(cumulative_profit, 2),
                    )
                )

                # Find the next grid level above to place a paired sell order
                higher_levels = [p for p in grid_prices if p > buy_p]
                if higher_levels:
                    next_sell_p = higher_levels[0]
                    if next_sell_p in active_sells:
                        prev = active_sells[next_sell_p]
                        active_sells[next_sell_p] = {
                            "amount_usd": prev["amount_usd"] + amt,
                            "cost_basis": (prev["cost_basis"] * prev["qty_coin"] + buy_p * qty) / (prev["qty_coin"] + qty),
                            "qty_coin": prev["qty_coin"] + qty,
                        }
                    else:
                        active_sells[next_sell_p] = {
                            "amount_usd": amt,
                            "cost_basis": buy_p,
                            "qty_coin": qty,
                        }

        # Check SELL orders (triggered when high touches or penetrates sell price)
        # Sort sells ascending so lowest sell fills first
        for sell_p in sorted(list(active_sells.keys())):
            if high >= sell_p:
                sell_info = active_sells.pop(sell_p)
                cost_basis = sell_info["cost_basis"]
                amt_cost = sell_info["amount_usd"]
                qty = sell_info["qty_coin"]
                revenue = qty * sell_p
                fee = revenue * request.maker_fee
                total_fees += fee
                net_revenue = revenue - fee

                cash += net_revenue
                inventory_coin -= qty

                cycle_profit = net_revenue - amt_cost
                cumulative_profit += cycle_profit
                total_cycles += 1
                if cycle_profit > 0:
                    winning_cycles += 1

                trades.append(
                    GridTradeItem(
                        time=c_time,
                        timestamp_iso=c_dt,
                        trade_type="sell",
                        grid_level=int(np.searchsorted(grid_prices, sell_p)) + 1,
                        price=round(sell_p, 4),
                        amount_usd=round(net_revenue, 2),
                        qty_coin=round(qty, 6),
                        fee_usd=round(fee, 4),
                        profit_usd=round(cycle_profit, 4),
                        cumulative_profit_usd=round(cumulative_profit, 2),
                    )
                )

                # Place paired buy order at the level below
                lower_levels = [p for p in grid_prices if p < sell_p]
                if lower_levels:
                    next_buy_p = lower_levels[-1]
                    active_buys[next_buy_p] = order_size_usd

        # Record equity periodically
        current_equity = cash + (inventory_coin * close)
        if current_equity > max_equity:
            max_equity = current_equity
        dd = (max_equity - current_equity) / max_equity * 100.0 if max_equity > 0 else 0.0
        if dd > max_drawdown_pct:
            max_drawdown_pct = dd

        if i % equity_step == 0 or i == len(candles) - 1:
            hodl_equity = (request.usd_balance / p0) * close
            equity_curve.append(
                GridEquityPoint(
                    time=c_time,
                    timestamp_iso=c_dt,
                    equity_usd=round(current_equity, 2),
                    hodl_equity_usd=round(hodl_equity, 2),
                    price=round(close, 2),
                )
            )

    # 3. Final performance calculations
    final_price = candles[-1].close
    final_balance = cash + (inventory_coin * final_price)
    total_net_profit = final_balance - request.usd_balance
    total_net_profit_pct = (total_net_profit / request.usd_balance) * 100.0

    # Grid Realized Profit is cumulative cycle profits
    grid_realized_profit = cumulative_profit
    # Floating PnL is the inventory mark-to-market difference
    floating_pnl = total_net_profit - grid_realized_profit

    # HODL benchmark
    hodl_final = (request.usd_balance / p0) * final_price
    hodl_profit = hodl_final - request.usd_balance
    hodl_profit_pct = (hodl_profit / request.usd_balance) * 100.0
    alpha_vs_hodl_pct = total_net_profit_pct - hodl_profit_pct

    # Duration and APR
    start_dt = candles[0].timestamp_iso
    end_dt = candles[-1].timestamp_iso
    duration_days = max((end_dt - start_dt).total_seconds() / 86400.0, 0.01)
    apr_pct = (total_net_profit_pct / duration_days) * 365.0

    buy_trades = sum(1 for t in trades if t.trade_type == "buy")
    sell_trades = sum(1 for t in trades if t.trade_type == "sell")
    win_rate_pct = (winning_cycles / total_cycles * 100.0) if total_cycles > 0 else 0.0

    summary = GridBacktestSummary(
        initial_balance=round(request.usd_balance, 2),
        final_balance=round(final_balance, 2),
        total_net_profit=round(total_net_profit, 2),
        total_net_profit_pct=round(total_net_profit_pct, 2),
        grid_realized_profit=round(grid_realized_profit, 2),
        floating_pnl=round(floating_pnl, 2),
        hodl_profit=round(hodl_profit, 2),
        hodl_profit_pct=round(hodl_profit_pct, 2),
        alpha_vs_hodl_pct=round(alpha_vs_hodl_pct, 2),
        apr_pct=round(apr_pct, 2),
        max_drawdown_pct=round(max_drawdown_pct, 2),
        win_rate_pct=round(win_rate_pct, 2),
        total_trades=len(trades),
        buy_trades=buy_trades,
        sell_trades=sell_trades,
        total_fees=round(total_fees, 2),
        start_price=round(p0, 2),
        end_price=round(final_price, 2),
        candles_evaluated=len(candles),
        duration_days=round(duration_days, 1),
    )

    if len(candles) <= 10000:
        display_candles = candles
    else:
        display_candles = candles[-10000:]

    return GridBacktestResponse(
        symbol=request.symbol.upper(),
        exchange=request.exchange.lower(),
        interval=request.interval,
        summary=summary,
        grid_prices=[round(float(p), 2) for p in grid_prices],
        trades=trades,
        equity_curve=equity_curve,
        candles=display_candles,
    )
