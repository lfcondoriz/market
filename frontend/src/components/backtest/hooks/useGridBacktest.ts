import { useState, useEffect, useCallback, useMemo } from 'react';
import { useMarket } from '../../../context/MarketContext';
import { runGridBacktest } from '../../../services/api';
import type { GridBacktestRequest, GridBacktestResponse } from '../../../types';
import type { SavedGridConfig, ViewMode, TradeLabelMode } from '../types';
import { formatDatetimeLocal, toIsoString } from '../types';

export function useGridBacktest() {
  const { activeSymbol, activeExchange } = useMarket();

  // Restore saved config from localStorage
  const savedConfig = useMemo<Partial<SavedGridConfig>>(() => {
    try {
      const raw = localStorage.getItem('market_grid_backtest_config');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }, []);

  // Parameter State with localStorage fallback
  const [symbol, setSymbol] = useState<string>(savedConfig.symbol || activeSymbol || 'BTCUSDT');
  const [exchange, setExchange] = useState<string>(savedConfig.exchange || activeExchange || 'bybit');
  const [interval, setInterval] = useState<string>(savedConfig.interval || '5');
  const [minPrice, setMinPrice] = useState<number>(savedConfig.minPrice ?? 60000);
  const [maxPrice, setMaxPrice] = useState<number>(savedConfig.maxPrice ?? 95000);
  const [gridLevels, setGridLevels] = useState<number>(savedConfig.gridLevels ?? 20);
  const [gridType, setGridType] = useState<'arithmetic' | 'geometric'>(savedConfig.gridType || 'arithmetic');
  const [usdBalance, setUsdBalance] = useState<number>(savedConfig.usdBalance ?? 1000);
  const [makerFee, setMakerFee] = useState<number>(savedConfig.makerFee ?? 0.02);
  const [takerFee, setTakerFee] = useState<number>(savedConfig.takerFee ?? 0.055);

  // Bot Activation & Evaluation Horizon
  const [startDateTime, setStartDateTime] = useState<string>(() => {
    if (savedConfig.startDateTime) return savedConfig.startDateTime;
    if (savedConfig.startDate) return `${savedConfig.startDate}T00:00`;
    const d = new Date(Date.now() - 30 * 86400 * 1000);
    return formatDatetimeLocal(d);
  });
  const [evaluateUntilNow, setEvaluateUntilNow] = useState<boolean>(() => {
    return savedConfig.evaluateUntilNow ?? true;
  });
  const [endDateTime, setEndDateTime] = useState<string>(() => {
    if (savedConfig.endDateTime) return savedConfig.endDateTime;
    if (savedConfig.endDate) return `${savedConfig.endDate}T23:59`;
    return formatDatetimeLocal(new Date());
  });

  // UI View States
  const [viewMode, setViewMode] = useState<ViewMode>(savedConfig.viewMode || 'chart');
  const [tradeLabelMode, setTradeLabelMode] = useState<TradeLabelMode>(
    savedConfig.tradeLabelMode || 'count'
  );
  const [visualTimeframe, setVisualTimeframe] = useState<string>(
    savedConfig.visualTimeframe || savedConfig.interval || '60'
  );
  const [activePreset, setActivePreset] = useState<number | null>(
    savedConfig.activePreset !== undefined ? savedConfig.activePreset : 30
  );

  // Backtest Execution State (Persisted across refreshes)
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<GridBacktestResponse | null>(() => {
    try {
      const raw = localStorage.getItem('market_grid_backtest_result');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [error, setError] = useState<string | null>(null);

  // Automatically persist config whenever any parameter changes
  useEffect(() => {
    try {
      const configToSave: SavedGridConfig = {
        symbol,
        exchange,
        interval,
        visualTimeframe,
        tradeLabelMode,
        minPrice,
        maxPrice,
        gridLevels,
        gridType,
        usdBalance,
        makerFee,
        takerFee,
        startDateTime,
        endDateTime,
        evaluateUntilNow,
        activePreset,
        viewMode,
      };
      localStorage.setItem('market_grid_backtest_config', JSON.stringify(configToSave));
    } catch (e) {}
  }, [
    symbol,
    exchange,
    interval,
    visualTimeframe,
    tradeLabelMode,
    minPrice,
    maxPrice,
    gridLevels,
    gridType,
    usdBalance,
    makerFee,
    takerFee,
    startDateTime,
    endDateTime,
    evaluateUntilNow,
    activePreset,
    viewMode,
  ]);

  // Quick Activation Presets (7D, 30D, 90D, 180D, 365D - relative to current moment)
  const applyDatePreset = useCallback((days: number) => {
    setActivePreset(days);
    setEvaluateUntilNow(true);
    const start = new Date(Date.now() - days * 86400 * 1000);
    setStartDateTime(formatDatetimeLocal(start));
  }, []);

  // Auto calculate grid bounds around recent/current price
  const autoCalculateBounds = useCallback(() => {
    const current = result?.summary?.end_price || minPrice;
    if (current > 0) {
      setMinPrice(Math.round(current * 0.85));
      setMaxPrice(Math.round(current * 1.15));
    }
  }, [result?.summary?.end_price, minPrice]);

  // Execute Backtest
  const handleRunBacktest = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const startIso = toIsoString(startDateTime);
      const endIso = evaluateUntilNow ? null : toIsoString(endDateTime);

      const req: GridBacktestRequest = {
        symbol: symbol.toUpperCase(),
        exchange: exchange.toLowerCase(),
        category: 'linear',
        interval,
        start_date: startIso,
        end_date: endIso,
        min_price: Number(minPrice),
        max_price: Number(maxPrice),
        grid_levels: Number(gridLevels),
        grid_type: gridType,
        usd_balance: Number(usdBalance),
        maker_fee: Number(makerFee) / 100,
        taker_fee: Number(takerFee) / 100,
      };

      const res = await runGridBacktest(req);
      setResult(res);
      try {
        localStorage.setItem('market_grid_backtest_result', JSON.stringify(res));
      } catch (e) {}
    } catch (err: any) {
      console.error('Error running backtest:', err);
      setError(err.message || 'Error ejecutando backtest');
    } finally {
      setLoading(false);
    }
  }, [
    symbol,
    exchange,
    interval,
    startDateTime,
    endDateTime,
    evaluateUntilNow,
    minPrice,
    maxPrice,
    gridLevels,
    gridType,
    usdBalance,
    makerFee,
    takerFee,
  ]);

  // Initial Run on Mount if empty
  useEffect(() => {
    if (!result && !loading) {
      handleRunBacktest();
    }
  }, []);

  // Export Trades as CSV
  const handleExportCSV = useCallback(() => {
    if (!result || result.trades.length === 0) return;

    const headers = [
      'Timestamp ISO',
      'Unix Time',
      'Trade Type',
      'Grid Level',
      'Price USD',
      'Amount USD',
      'Qty Coin',
      'Fee USD',
      'Profit USD',
      'Cumulative Profit USD',
    ];

    const rows = result.trades.map((t) => [
      t.timestamp_iso,
      t.time,
      t.grid_level === 0 ? 'COMPRA INICIAL' : t.trade_type.toUpperCase(),
      t.grid_level === 0 ? 'MERCADO' : `G${t.grid_level}`,
      t.price,
      t.amount_usd,
      t.qty_coin,
      t.fee_usd,
      t.profit_usd ?? 0,
      t.cumulative_profit_usd,
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `grid_trades_${symbol}_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [result, symbol]);

  return {
    symbol,
    setSymbol,
    exchange,
    setExchange,
    interval,
    setInterval,
    minPrice,
    setMinPrice,
    maxPrice,
    setMaxPrice,
    gridLevels,
    setGridLevels,
    gridType,
    setGridType,
    usdBalance,
    setUsdBalance,
    makerFee,
    setMakerFee,
    takerFee,
    setTakerFee,
    startDateTime,
    setStartDateTime,
    evaluateUntilNow,
    setEvaluateUntilNow,
    endDateTime,
    setEndDateTime,
    activePreset,
    setActivePreset,
    applyDatePreset,
    autoCalculateBounds,
    viewMode,
    setViewMode,
    tradeLabelMode,
    setTradeLabelMode,
    visualTimeframe,
    setVisualTimeframe,
    loading,
    result,
    error,
    handleRunBacktest,
    handleExportCSV,
  };
}
