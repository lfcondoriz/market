import logging
import math
from datetime import datetime, timezone
from typing import Any

import numpy as np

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
    - Arithmetic: Equal absolute dollar spacing.
    - Geometric: Equal percentage ratio spacing.
    """
    if grid_levels < 2:
        grid_levels = 2
    if grid_type == "geometric":
        ratio = (max_price / min_price) ** (1.0 / (grid_levels - 1))
        return min_price * (ratio ** np.arange(grid_levels))
    # Default: arithmetic
    return np.linspace(min_price, max_price, grid_levels)


def calculate_grid_allocation(
    grid_prices: np.ndarray,
    p0: float,
    usd_balance: float,
    taker_fee: float = 0.00055,
) -> tuple[int, float, float, float, float]:
    """
    Calculate initial asset allocation matching Binance/Bybit Spot Grid mechanics.

    Returns:
        pivot: Index of the initially empty pivot level.
        Q: Constant base asset quantity per grid order.
        initial_coin: Initial amount of base asset acquired at t0.
        initial_spend: Total USD spent on initial upfront coin purchase (including fee).
        initial_fee: Taker fee paid on initial upfront coin purchase.
    """
    n_levels = len(grid_prices)

    if p0 <= grid_prices[0]:
        pivot = 0
    elif p0 >= grid_prices[-1]:
        pivot = n_levels - 1
    else:
        # Find k such that grid_prices[k] <= p0 < grid_prices[k + 1]
        k = int(np.searchsorted(grid_prices, p0, side="right")) - 1
        pivot = k + 1

    # Buy levels are strictly below pivot
    sum_buys = float(np.sum(grid_prices[:pivot])) if pivot > 0 else 0.0
    # Sell levels are strictly above pivot
    n_sells = (n_levels - 1 - pivot) if pivot < n_levels - 1 else 0

    # Total investment equation:
    # usd_balance = Q * [ sum(P_buys) + n_sells * p0 * (1 + taker_fee) ]
    denom = sum_buys + (n_sells * p0 * (1.0 + taker_fee))
    if denom <= 0:
        Q = 0.0
    else:
        Q = usd_balance / denom

    initial_coin = n_sells * Q
    coin_cost = initial_coin * p0
    initial_fee = coin_cost * taker_fee
    initial_spend = coin_cost + initial_fee

    return pivot, Q, initial_coin, initial_spend, initial_fee


def simulate_grid(
    candles: list[KlinePoint],
    min_price: float,
    max_price: float,
    grid_levels: int,
    grid_type: str = "arithmetic",
    usd_balance: float = 1000.0,
    maker_fee: float = 0.0002,
    taker_fee: float = 0.00055,
) -> dict[str, Any]:
    """
    Core deterministic grid simulation implementing exact Binance/Bybit microstructure.
    """
    if not candles or len(candles) < 2:
        raise ValueError("Se requieren al menos 2 velas para ejecutar la simulación.")

    grid_prices = generate_grid_prices(
        min_price=min_price,
        max_price=max_price,
        grid_levels=grid_levels,
        grid_type=grid_type,
    )
    n_levels = len(grid_prices)

    p0 = candles[0].open
    pivot, Q, initial_coin, initial_spend, initial_fee = calculate_grid_allocation(
        grid_prices=grid_prices,
        p0=p0,
        usd_balance=usd_balance,
        taker_fee=taker_fee,
    )

    cash = usd_balance - initial_spend
    inventory_coin = initial_coin
    total_fees = initial_fee

    # Track cost basis and buy fee for each active sell order at levels above pivot
    sell_info: dict[int, dict[str, float]] = {}
    for j in range(pivot + 1, n_levels):
        sell_info[j] = {
            "cost_basis": p0,
            "buy_fee": Q * p0 * taker_fee,
        }

    trades: list[GridTradeItem] = []
    if initial_coin > 0:
        trades.append(
            GridTradeItem(
                time=candles[0].time,
                timestamp_iso=candles[0].timestamp_iso,
                trade_type="buy",
                grid_level=0,  # Level 0 designates the upfront market purchase
                price=round(p0, 4),
                amount_usd=round(initial_spend, 2),
                qty_coin=round(initial_coin, 6),
                fee_usd=round(initial_fee, 4),
                profit_usd=None,
                cumulative_profit_usd=0.0,
            )
        )
    cumulative_profit = 0.0
    winning_cycles = 0
    total_cycles = 0

    equity_curve: list[GridEquityPoint] = []
    max_equity = usd_balance
    max_drawdown_pct = 0.0

    # Downsampling step for equity curve (max ~500 points for responsiveness)
    equity_step = max(1, len(candles) // 500)

    for i, candle in enumerate(candles):
        c_time = candle.time
        c_dt = candle.timestamp_iso
        c_open = candle.open
        c_high = candle.high
        c_low = candle.low
        c_close = candle.close

        is_bullish = c_close >= c_open

        # Intra-candle execution sequence:
        # Green / Bullish: Open -> Low -> High -> Close (Buys first, then Sells)
        # Red / Bearish:   Open -> High -> Low -> Close (Sells first, then Buys)

        def process_buys() -> None:
            nonlocal pivot, cash, inventory_coin, total_fees
            while pivot > 0 and c_low <= grid_prices[pivot - 1]:
                k = pivot - 1
                buy_p = grid_prices[k]
                cost = Q * buy_p
                fee = cost * maker_fee

                cash -= (cost + fee)
                inventory_coin = max(0.0, (n_levels - 1 - k) * Q)
                total_fees += fee

                trades.append(
                    GridTradeItem(
                        time=c_time,
                        timestamp_iso=c_dt,
                        trade_type="buy",
                        grid_level=k + 1,
                        price=round(buy_p, 4),
                        amount_usd=round(cost, 2),
                        qty_coin=round(Q, 6),
                        fee_usd=round(fee, 4),
                        profit_usd=None,
                        cumulative_profit_usd=round(cumulative_profit, 2),
                    )
                )

                # The previous pivot level now becomes an active sell order
                sell_info[pivot] = {"cost_basis": buy_p, "buy_fee": fee}
                pivot -= 1

        def process_sells() -> None:
            nonlocal pivot, cash, inventory_coin, total_fees, cumulative_profit, winning_cycles, total_cycles
            while pivot < n_levels - 1 and c_high >= grid_prices[pivot + 1]:
                m = pivot + 1
                sell_p = grid_prices[m]
                revenue = Q * sell_p
                fee = revenue * maker_fee

                cash += (revenue - fee)
                inventory_coin = max(0.0, (n_levels - 1 - m) * Q)
                total_fees += fee

                # Match with origin buy / upfront purchase
                info = sell_info.pop(m, {"cost_basis": p0, "buy_fee": Q * p0 * taker_fee})
                cost_basis = info["cost_basis"]
                buy_fee = info["buy_fee"]

                gross_profit = Q * (sell_p - cost_basis)
                net_cycle_profit = gross_profit - buy_fee - fee
                cumulative_profit += net_cycle_profit
                total_cycles += 1
                if net_cycle_profit > 0:
                    winning_cycles += 1

                trades.append(
                    GridTradeItem(
                        time=c_time,
                        timestamp_iso=c_dt,
                        trade_type="sell",
                        grid_level=m + 1,
                        price=round(sell_p, 4),
                        amount_usd=round(revenue, 2),
                        qty_coin=round(Q, 6),
                        fee_usd=round(fee, 4),
                        profit_usd=round(net_cycle_profit, 4),
                        cumulative_profit_usd=round(cumulative_profit, 2),
                    )
                )

                pivot += 1

        if is_bullish:
            process_buys()
            process_sells()
        else:
            process_sells()
            process_buys()

        # Mark-to-market portfolio equity
        current_equity = cash + (inventory_coin * c_close)
        if current_equity > max_equity:
            max_equity = current_equity
        dd = (max_equity - current_equity) / max_equity * 100.0 if max_equity > 0 else 0.0
        if dd > max_drawdown_pct:
            max_drawdown_pct = dd

        if i % equity_step == 0 or i == len(candles) - 1:
            hodl_equity = (usd_balance / p0) * c_close
            equity_curve.append(
                GridEquityPoint(
                    time=c_time,
                    timestamp_iso=c_dt,
                    equity_usd=round(current_equity, 2),
                    hodl_equity_usd=round(hodl_equity, 2),
                    price=round(c_close, 2),
                )
            )

    # Final performance metrics
    final_price = candles[-1].close
    final_balance = cash + (inventory_coin * final_price)
    total_net_profit = final_balance - usd_balance
    total_net_profit_pct = (total_net_profit / usd_balance) * 100.0

    grid_realized_profit = cumulative_profit
    floating_pnl = total_net_profit - grid_realized_profit

    hodl_final = (usd_balance / p0) * final_price
    hodl_profit = hodl_final - usd_balance
    hodl_profit_pct = (hodl_profit / usd_balance) * 100.0
    alpha_vs_hodl_pct = total_net_profit_pct - hodl_profit_pct

    start_dt = candles[0].timestamp_iso
    end_dt = candles[-1].timestamp_iso
    duration_days = max((end_dt - start_dt).total_seconds() / 86400.0, 0.01)
    apr_pct = (total_net_profit_pct / duration_days) * 365.0

    buy_trades = sum(1 for t in trades if t.trade_type == "buy")
    sell_trades = sum(1 for t in trades if t.trade_type == "sell")
    win_rate_pct = (winning_cycles / total_cycles * 100.0) if total_cycles > 0 else 0.0

    summary = GridBacktestSummary(
        initial_balance=round(usd_balance, 2),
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

    return {
        "summary": summary,
        "grid_prices": [round(float(p), 2) for p in grid_prices],
        "trades": trades,
        "equity_curve": equity_curve,
        "Q": Q,
    }


def execute_grid_simulation(
    request: GridBacktestRequest,
) -> GridBacktestResponse:
    """
    High-performance simulation of a Grid Trading Bot against historical candlestick data.
    """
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

    sim_res = simulate_grid(
        candles=candles,
        min_price=request.min_price,
        max_price=request.max_price,
        grid_levels=request.grid_levels,
        grid_type=request.grid_type,
        usd_balance=request.usd_balance,
        maker_fee=request.maker_fee,
        taker_fee=request.taker_fee,
    )

    if len(candles) <= 10000:
        display_candles = candles
    else:
        display_candles = candles[-10000:]

    return GridBacktestResponse(
        symbol=request.symbol.upper(),
        exchange=request.exchange.lower(),
        interval=request.interval,
        summary=sim_res["summary"],
        grid_prices=sim_res["grid_prices"],
        trades=sim_res["trades"],
        equity_curve=sim_res["equity_curve"],
        candles=display_candles,
    )
