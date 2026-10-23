from datetime import datetime, timezone
import numpy as np
import pytest

from app.schemas.kline import KlinePoint
from app.services.grid_backtest_service import (
    generate_grid_prices,
    calculate_grid_allocation,
    simulate_grid,
)


def create_candle(
    time_sec: int,
    c_open: float,
    c_high: float,
    c_low: float,
    c_close: float,
) -> KlinePoint:
    dt = datetime.fromtimestamp(time_sec, tz=timezone.utc)
    return KlinePoint(
        time=time_sec,
        timestamp_iso=dt,
        open=c_open,
        high=c_high,
        low=c_low,
        close=c_close,
        volume=100.0,
        turnover=None,
    )


def test_generate_grid_prices_arithmetic():
    prices = generate_grid_prices(min_price=79000, max_price=88000, grid_levels=10, grid_type="arithmetic")
    assert len(prices) == 10
    expected = np.array([79000, 80000, 81000, 82000, 83000, 84000, 85000, 86000, 87000, 88000], dtype=float)
    assert np.allclose(prices, expected)


def test_generate_grid_prices_geometric():
    prices = generate_grid_prices(min_price=10000, max_price=40000, grid_levels=3, grid_type="geometric")
    assert len(prices) == 3
    # 10000 * 2 = 20000, 20000 * 2 = 40000
    assert np.allclose(prices, [10000.0, 20000.0, 40000.0])


def test_calculate_grid_allocation_matching_binance():
    # User's exact scenario:
    # 79k to 88k, 10 levels, p0 = 81000, balance = 1000 USD
    prices = generate_grid_prices(min_price=79000, max_price=88000, grid_levels=10, grid_type="arithmetic")
    p0 = 81000.0
    usd_balance = 1000.0

    pivot, Q, initial_coin, initial_spend, initial_fee = calculate_grid_allocation(
        grid_prices=prices,
        p0=p0,
        usd_balance=usd_balance,
        taker_fee=0.0,  # Zero fees for pure math check
    )

    # In prices:
    # 0: 79000, 1: 80000, 2: 81000
    # Because p0 = 81000, k = 2, pivot = 3 (82000 is empty pivot)
    # Buy levels: 79000, 80000, 81000 (sum = 240,000)
    # Sell levels: 83k, 84k, 85k, 86k, 87k, 88k (6 levels: 6 * 81,000 = 486,000)
    # Total denominator = 240,000 + 486,000 = 726,000
    expected_Q = 1000.0 / 726000.0
    assert pytest.approx(Q, rel=1e-6) == expected_Q
    assert pivot == 3

    # Initial coin bought for 6 sell orders
    assert pytest.approx(initial_coin, rel=1e-6) == 6 * expected_Q

    # Spend + Remaining cash must equal total balance
    remaining_cash = usd_balance - initial_spend
    required_buy_cash = expected_Q * (79000 + 80000 + 81000)
    assert pytest.approx(remaining_cash, rel=1e-6) == required_buy_cash
    assert pytest.approx(initial_spend + remaining_cash, rel=1e-6) == usd_balance


def test_deterministic_grid_simulation_single_cycle():
    # Create 3 synthetic 1-minute candles
    candles = [
        # Candle 0: Starts at 81500 (inside range 81k - 82k)
        create_candle(1700000000, c_open=81500, c_high=81600, c_low=81400, c_close=81500),
        # Candle 1: Price drops to 80900 (crosses 81000 buy level)
        create_candle(1700000060, c_open=81500, c_high=81500, c_low=80900, c_close=81050),
        # Candle 2: Price rallies to 82100 (crosses 82000 sell level)
        create_candle(1700000120, c_open=81050, c_high=82100, c_low=81000, c_close=81900),
    ]

    res = simulate_grid(
        candles=candles,
        min_price=79000,
        max_price=88000,
        grid_levels=10,
        grid_type="arithmetic",
        usd_balance=1000.0,
        maker_fee=0.0002,
        taker_fee=0.00055,
    )

    trades = res["trades"]
    summary = res["summary"]

    # Verify trades
    assert len(trades) == 3
    init_buy_trade = trades[0]
    grid_buy_trade = trades[1]
    grid_sell_trade = trades[2]

    # Initial Market Buy at t0
    assert init_buy_trade.trade_type == "buy"
    assert init_buy_trade.grid_level == 0
    assert init_buy_trade.price == 81500.0

    # Grid Buy at level 81000
    assert grid_buy_trade.trade_type == "buy"
    assert grid_buy_trade.price == 81000.0

    # Grid Sell at level 82000
    assert grid_sell_trade.trade_type == "sell"
    assert grid_sell_trade.price == 82000.0

    # Net profit of cycle: Q * (82000 - 81000) - buy_fee - sell_fee
    Q = res["Q"]
    expected_gross = Q * (82000.0 - 81000.0)
    buy_fee = Q * 81000.0 * 0.0002
    sell_fee = Q * 82000.0 * 0.0002
    expected_net = expected_gross - buy_fee - sell_fee

    assert pytest.approx(grid_sell_trade.profit_usd, rel=1e-4) == expected_net

    # Accounting identity
    assert pytest.approx(summary.total_net_profit, abs=0.05) == (
        summary.grid_realized_profit + summary.floating_pnl
    )
    assert pytest.approx(summary.final_balance, abs=0.05) == (
        summary.initial_balance + summary.total_net_profit
    )


def test_extreme_price_run_out_of_bounds():
    # Test that when price crashes far below min_price, no exception occurs and pivot stays at 0
    crash_candles = [
        create_candle(1700000000, c_open=81000, c_high=81000, c_low=81000, c_close=81000),
        create_candle(1700000060, c_open=81000, c_high=81000, c_low=50000, c_close=50000),
    ]
    res_crash = simulate_grid(
        candles=crash_candles,
        min_price=79000,
        max_price=88000,
        grid_levels=10,
        usd_balance=1000.0,
    )
    # Pivot reaches 0, all buy orders filled
    assert res_crash["summary"].buy_trades >= 3

    # Test that when price rallies far above max_price, pivot stays at max
    pump_candles = [
        create_candle(1700000000, c_open=81000, c_high=81000, c_low=81000, c_close=81000),
        create_candle(1700000060, c_open=81000, c_high=150000, c_low=81000, c_close=150000),
    ]
    res_pump = simulate_grid(
        candles=pump_candles,
        min_price=79000,
        max_price=88000,
        grid_levels=10,
        usd_balance=1000.0,
    )
    assert res_pump["summary"].sell_trades >= 6
