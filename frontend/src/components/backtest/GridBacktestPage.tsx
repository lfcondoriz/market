import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  createChart,
  CandlestickSeries,
  LineSeries,
  createSeriesMarkers,
  ColorType,
  CrosshairMode,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
} from 'lightweight-charts';
import {
  Play,
  RotateCcw,
  TrendingUp,
  DollarSign,
  Activity,
  Layers,
  Percent,
  AlertTriangle,
  Download,
  Clock,
  Bot,
  Sliders,
  BarChart3,
  ListOrdered,
  Tag,
} from 'lucide-react';
import './GridBacktest.css';
import { useMarket } from '../../context/MarketContext';
import { runGridBacktest, fetchKlines } from '../../services/api';
import { formatPrice } from '../../utils/formatters';
import { TradingViewControls } from '../chart/TradingViewControls';
import type {
  GridBacktestRequest,
  GridBacktestResponse,
  KlinePoint,
} from '../../types';

type ViewMode = 'chart' | 'equity' | 'trades';
type TradeLabelMode = 'count' | 'prices' | 'none';

interface SavedGridConfig {
  symbol: string;
  exchange: string;
  interval: string;
  visualTimeframe?: string;
  tradeLabelMode?: TradeLabelMode;
  minPrice: number;
  maxPrice: number;
  gridLevels: number;
  gridType: 'arithmetic' | 'geometric';
  usdBalance: number;
  makerFee: number;
  takerFee: number;
  startDate: string;
  endDate: string;
  activePreset: number | null;
  viewMode: ViewMode;
}

export const GridBacktestPage: React.FC = () => {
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

  // Dates: Default to last 30 days or saved dates
  const [startDate, setStartDate] = useState<string>(() => {
    if (savedConfig.startDate) return savedConfig.startDate;
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().split('T')[0];
  });
  const [endDate, setEndDate] = useState<string>(() => {
    if (savedConfig.endDate) return savedConfig.endDate;
    return new Date().toISOString().split('T')[0];
  });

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
  const [viewMode, setViewMode] = useState<ViewMode>(savedConfig.viewMode || 'chart');
  const [tradeLabelMode, setTradeLabelMode] = useState<TradeLabelMode>(
    savedConfig.tradeLabelMode || 'count'
  );
  const [visualTimeframe, setVisualTimeframe] = useState<string>(
    savedConfig.visualTimeframe || savedConfig.interval || '60'
  );
  const [displayCandles, setDisplayCandles] = useState<KlinePoint[]>([]);
  const [displayLoading, setDisplayLoading] = useState<boolean>(false);
  const candlesCacheRef = useRef<Map<string, KlinePoint[]>>(new Map());

  const [chartInstance, setChartInstance] = useState<IChartApi | null>(null);
  const [equityChartInstance, setEquityChartInstance] = useState<IChartApi | null>(null);

  // Chart References
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartApiRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const markersPluginRef = useRef<any>(null);

  // Equity Chart References
  const equityContainerRef = useRef<HTMLDivElement>(null);
  const equityChartApiRef = useRef<IChartApi | null>(null);

  const [activePreset, setActivePreset] = useState<number | null>(
    savedConfig.activePreset !== undefined ? savedConfig.activePreset : 30
  );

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
        startDate,
        endDate,
        activePreset,
        viewMode,
      };
      localStorage.setItem('market_grid_backtest_config', JSON.stringify(configToSave));
    } catch (e) {}
  }, [symbol, exchange, interval, visualTimeframe, tradeLabelMode, minPrice, maxPrice, gridLevels, gridType, usdBalance, makerFee, takerFee, startDate, endDate, activePreset, viewMode]);

  // Quick Date Presets (7D, 30D, 90D, 180D, 365D - relative to current date)
  const applyDatePreset = (days: number) => {
    setActivePreset(days);
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - days);
    setStartDate(start.toISOString().split('T')[0]);
    setEndDate(end.toISOString().split('T')[0]);
  };

  // Auto calculate grid bounds around recent/current price
  const autoCalculateBounds = () => {
    const current = result?.summary?.end_price || minPrice;
    if (current > 0) {
      setMinPrice(Math.round(current * 0.85));
      setMaxPrice(Math.round(current * 1.15));
    }
  };

  // Execute Backtest
  const handleRunBacktest = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      candlesCacheRef.current.clear();

      const req: GridBacktestRequest = {
        symbol: symbol.toUpperCase(),
        exchange: exchange.toLowerCase(),
        category: 'linear',
        interval,
        start_date: startDate ? `${startDate}T00:00:00Z` : null,
        end_date: endDate ? `${endDate}T23:59:59Z` : null,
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
  }, [symbol, exchange, interval, startDate, endDate, minPrice, maxPrice, gridLevels, gridType, usdBalance, makerFee, takerFee]);

  // Initial Run on Mount if empty
  useEffect(() => {
    if (!result && !loading) {
      handleRunBacktest();
    }
  }, []);

  // -------------------------------------------------------------
  // Load / Update Candlesticks for the Chart Visual Timeframe
  // -------------------------------------------------------------
  useEffect(() => {
    if (!result) {
      setDisplayCandles([]);
      return;
    }

    // 1. Check in-memory cache for instant switching
    const cached = candlesCacheRef.current.get(visualTimeframe);
    if (cached && cached.length > 0) {
      setDisplayCandles(cached);
      return;
    }

    // 2. If visualTimeframe matches backtest interval and candles exist and aren't capped at 10,000
    if (
      visualTimeframe === result.interval &&
      result.candles &&
      result.candles.length > 0 &&
      result.candles.length < 10000
    ) {
      candlesCacheRef.current.set(visualTimeframe, result.candles);
      setDisplayCandles(result.candles);
      return;
    }

    // 3. Otherwise fetch from high-performance klines endpoint
    let isCancelled = false;
    setDisplayLoading(true);

    const startIso = startDate ? `${startDate}T00:00:00Z` : undefined;
    const endIso = endDate ? `${endDate}T23:59:59Z` : undefined;

    fetchKlines(
      symbol.toUpperCase(),
      visualTimeframe as any,
      'linear',
      50000,
      exchange.toLowerCase(),
      endIso,
      startIso
    )
      .then((res) => {
        if (isCancelled) return;
        if (res.data && res.data.length > 0) {
          candlesCacheRef.current.set(visualTimeframe, res.data);
          setDisplayCandles(res.data);
        } else if (result.candles && result.candles.length > 0) {
          setDisplayCandles(result.candles);
        }
      })
      .catch((err) => {
        if (isCancelled) return;
        console.warn('Error fetching visual timeframe klines:', err);
        if (result.candles && result.candles.length > 0) {
          setDisplayCandles(result.candles);
        }
      })
      .finally(() => {
        if (!isCancelled) {
          setDisplayLoading(false);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [result, visualTimeframe, symbol, exchange, startDate, endDate]);

  // -------------------------------------------------------------
  // Render Candlestick Chart with Grid Lines & Snapped Trade Markers
  // -------------------------------------------------------------
  useEffect(() => {
    if (viewMode !== 'chart' || !chartContainerRef.current || !result || displayCandles.length === 0) return;

    if (chartApiRef.current) {
      chartApiRef.current.remove();
      chartApiRef.current = null;
    }

    const container = chartContainerRef.current;
    const width = container.clientWidth || 800;
    const height = container.clientHeight || 500;

    const chart = createChart(container, {
      width,
      height,
      layout: {
        background: { type: ColorType.Solid, color: '#131722' },
        textColor: '#787b86',
        fontSize: 11,
        fontFamily: "'Inter', sans-serif",
      },
      grid: {
        vertLines: { color: 'rgba(42, 46, 57, 0.35)' },
        horzLines: { color: 'rgba(42, 46, 57, 0.35)' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
      },
      rightPriceScale: {
        borderColor: '#2a2e39',
        autoScale: true,
      },
      timeScale: {
        borderColor: '#2a2e39',
        timeVisible: true,
        secondsVisible: false,
        minBarSpacing: 0.3,
        rightOffset: 12,
        barSpacing: 8,
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#089981',
      downColor: '#f23645',
      borderVisible: false,
      wickUpColor: '#089981',
      wickDownColor: '#f23645',
    });

    candleSeries.setData(
      displayCandles.map((c) => ({
        time: c.time as any,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );

    // 1. Draw horizontal dashed price lines for each grid level
    result.grid_prices.forEach((price, idx) => {
      candleSeries.createPriceLine({
        price,
        color: 'rgba(0, 188, 212, 0.35)',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: `G${idx + 1}`,
      });
    });

    // 2. Attach trade execution markers safely snapped to visible display candles
    if (result.trades && result.trades.length > 0) {
      try {
        const candleTimes = displayCandles.map((c) => c.time);
        const candleTimeSet = new Set(candleTimes);
        const minCandleTime = candleTimes[0];
        const maxCandleTime = candleTimes[candleTimes.length - 1];

        const tfSecondsMap: Record<string, number> = {
          '1': 60,
          '3': 180,
          '5': 300,
          '15': 900,
          '30': 1800,
          '60': 3600,
          '120': 7200,
          '240': 14400,
          'D': 86400,
          'W': 604800,
        };
        const stepSeconds = tfSecondsMap[visualTimeframe] || 60;

        const snapToCandle = (tradeTime: number): number | null => {
          if (tradeTime < minCandleTime || tradeTime > maxCandleTime + stepSeconds * 2) {
            return null;
          }
          const approx = Math.floor(tradeTime / stepSeconds) * stepSeconds;
          if (candleTimeSet.has(approx)) return approx;

          let low = 0;
          let high = candleTimes.length - 1;
          let bestIdx = -1;
          while (low <= high) {
            const mid = (low + high) >> 1;
            if (candleTimes[mid] <= tradeTime) {
              bestIdx = mid;
              low = mid + 1;
            } else {
              high = mid - 1;
            }
          }
          if (bestIdx !== -1) {
            return candleTimes[bestIdx];
          }
          return null;
        };

        const tradeGroups = new Map<string, { time: number; type: 'buy' | 'sell'; trades: typeof result.trades }>();

        for (const t of result.trades) {
          const snappedTime = snapToCandle(t.time);
          if (snappedTime === null) continue;

          const key = `${snappedTime}_${t.trade_type}`;
          const existing = tradeGroups.get(key);
          if (existing) {
            existing.trades.push(t);
          } else {
            tradeGroups.set(key, { time: snappedTime, type: t.trade_type, trades: [t] });
          }
        }

        const markers = Array.from(tradeGroups.values())
          .sort((a, b) => a.time - b.time)
          .map((g) => {
            const isBuy = g.type === 'buy';
            const count = g.trades.length;
            const avgPrice = g.trades.reduce((acc, tr) => acc + tr.price, 0) / count;

            let labelText: string | undefined = undefined;
            if (tradeLabelMode === 'prices') {
              // Show count + price on all markers (singles: just the price)
              labelText = count > 1
                ? `${g.type.toUpperCase()} x${count} ~$${formatPrice(avgPrice)}`
                : `${g.type === 'buy' ? 'B' : 'S'} $${formatPrice(avgPrice)}`;
            } else if (tradeLabelMode === 'count') {
              // Show count only when there are 2+ grouped trades on this candle
              if (count > 1) labelText = `x${count}`;
            }
            // 'none' -> labelText stays undefined (clean arrows)

            return {
              time: g.time as any,
              position: isBuy ? ('belowBar' as const) : ('aboveBar' as const),
              color: isBuy ? '#089981' : '#f23645',
              shape: isBuy ? ('arrowUp' as const) : ('arrowDown' as const),
              text: labelText,
            };
          });

        // Focus on the latest ~130 bars FIRST so visibleLogicalRange is initialized
        const defaultVisibleBars = 130;
        const totalCandles = displayCandles.length;
        chart.timeScale().setVisibleLogicalRange({
          from: Math.max(0, totalCandles - defaultVisibleBars),
          to: totalCandles + 8,
        });

        // Lightweight Charts v5: createSeriesMarkers must be called and setMarkers applied
        // AFTER the series has valid visible data and time scale range
        const markersPlugin = createSeriesMarkers(candleSeries);
        markersPluginRef.current = markersPlugin;
        markersPlugin.setMarkers(markers);
      } catch (markerErr) {
        console.warn('Error applying series markers:', markerErr);
      }
    } else {
      const defaultVisibleBars = 130;
      const totalCandles = displayCandles.length;
      chart.timeScale().setVisibleLogicalRange({
        from: Math.max(0, totalCandles - defaultVisibleBars),
        to: totalCandles + 8,
      });
    }

    chartApiRef.current = chart;
    setChartInstance(chart);
    candleSeriesRef.current = candleSeries;

    const resizeObserver = new ResizeObserver((entries) => {
      if (!entries || entries.length === 0) return;
      const { width: rw, height: rh } = entries[0].contentRect;
      if (rw > 0 && rh > 0) {
        chart.applyOptions({ width: rw, height: rh });
      }
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
      chartApiRef.current = null;
      setChartInstance(null);
      candleSeriesRef.current = null;
      markersPluginRef.current = null;
    };
  }, [viewMode, result, displayCandles, tradeLabelMode, visualTimeframe]);

  // -------------------------------------------------------------
  // Render Equity Curve Chart
  // -------------------------------------------------------------
  useEffect(() => {
    if (viewMode !== 'equity' || !equityContainerRef.current || !result) return;

    if (equityChartApiRef.current) {
      equityChartApiRef.current.remove();
      equityChartApiRef.current = null;
    }

    const container = equityContainerRef.current;
    const width = container.clientWidth || 800;
    const height = container.clientHeight || 500;

    const chart = createChart(container, {
      width,
      height,
      layout: {
        background: { type: ColorType.Solid, color: '#131722' },
        textColor: '#787b86',
        fontSize: 11,
        fontFamily: "'Inter', sans-serif",
      },
      grid: {
        vertLines: { color: 'rgba(42, 46, 57, 0.35)' },
        horzLines: { color: 'rgba(42, 46, 57, 0.35)' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
      },
      rightPriceScale: {
        borderColor: '#2a2e39',
        autoScale: true,
      },
      timeScale: {
        borderColor: '#2a2e39',
        timeVisible: true,
        secondsVisible: false,
        minBarSpacing: 0.3,
        rightOffset: 8,
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
    });

    // 1. Grid Strategy Equity Curve (Cyan)
    const strategySeries = chart.addSeries(LineSeries, {
      color: '#38bdf8',
      lineWidth: 2,
      title: 'Estrategia Grilla ($)',
    });

    // 2. Buy & Hold Benchmark Curve (Orange)
    const hodlSeries = chart.addSeries(LineSeries, {
      color: '#f59e0b',
      lineWidth: 2,
      lineStyle: LineStyle.Dotted,
      title: 'HODL Benchmark ($)',
    });

    strategySeries.setData(
      result.equity_curve.map((pt) => ({
        time: pt.time as any,
        value: pt.equity_usd,
      }))
    );

    hodlSeries.setData(
      result.equity_curve.map((pt) => ({
        time: pt.time as any,
        value: pt.hodl_equity_usd,
      }))
    );

    chart.timeScale().fitContent();
    equityChartApiRef.current = chart;
    setEquityChartInstance(chart);

    const resizeObserver = new ResizeObserver((entries) => {
      if (!entries || entries.length === 0) return;
      const { width: rw, height: rh } = entries[0].contentRect;
      if (rw > 0 && rh > 0) {
        chart.applyOptions({ width: rw, height: rh });
      }
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
      equityChartApiRef.current = null;
      setEquityChartInstance(null);
    };
  }, [viewMode, result]);

  // Export Trades as CSV
  const handleExportCSV = () => {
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
      t.trade_type.toUpperCase(),
      t.grid_level,
      t.price,
      t.amount_usd,
      t.qty_coin,
      t.fee_usd,
      t.profit_usd !== null ? t.profit_usd : '',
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
  };

  const summary = result?.summary;
  const isProfit = (summary?.total_net_profit ?? 0) >= 0;

  return (
    <div className="grid-backtest-workspace">
      {/* Top Header / KPI Scorecards */}
      {summary && (
        <div className="grid-kpi-bar">
          {/* Card 1: Total Net Profit */}
          <div className="grid-kpi-card">
            <span className="grid-kpi-label">
              <DollarSign size={13} color="var(--accent-blue, #2962ff)" /> Beneficio Neto
            </span>
            <div className="grid-kpi-value-row">
              <span className={`grid-kpi-main-val ${isProfit ? 'grid-val-profit' : 'grid-val-loss'}`}>
                {isProfit ? '+' : ''}${summary.total_net_profit.toLocaleString()}
              </span>
              <span className={`grid-kpi-sub-val ${isProfit ? 'grid-val-profit' : 'grid-val-loss'}`}>
                ({isProfit ? '+' : ''}{summary.total_net_profit_pct}%)
              </span>
            </div>
          </div>

          {/* Card 2: Grid Profit vs Floating */}
          <div className="grid-kpi-card">
            <span className="grid-kpi-label">
              <Layers size={13} color="#10b981" /> Realizado / Flotante
            </span>
            <div className="grid-kpi-value-row">
              <span className="grid-kpi-main-val grid-val-profit">
                +${summary.grid_realized_profit.toLocaleString()}
              </span>
              <span className={`grid-kpi-sub-val ${summary.floating_pnl >= 0 ? 'grid-val-profit' : 'grid-val-loss'}`}>
                / {summary.floating_pnl >= 0 ? '+' : ''}${summary.floating_pnl.toLocaleString()}
              </span>
            </div>
          </div>

          {/* Card 3: APR Anualizado */}
          <div className="grid-kpi-card">
            <span className="grid-kpi-label">
              <Percent size={13} color="#f59e0b" /> APR Anualizado
            </span>
            <div className="grid-kpi-value-row">
              <span className="grid-kpi-main-val grid-val-warning">
                {summary.apr_pct.toLocaleString()}%
              </span>
              <span className="grid-kpi-sub-val">({summary.duration_days}d)</span>
            </div>
          </div>

          {/* Card 4: Alpha vs HODL */}
          <div className="grid-kpi-card">
            <span className="grid-kpi-label">
              <TrendingUp size={13} color={summary.alpha_vs_hodl_pct >= 0 ? '#10b981' : '#ef4444'} /> vs HODL
            </span>
            <div className="grid-kpi-value-row">
              <span className={`grid-kpi-main-val ${summary.alpha_vs_hodl_pct >= 0 ? 'grid-val-profit' : 'grid-val-loss'}`}>
                {summary.alpha_vs_hodl_pct >= 0 ? '+' : ''}{summary.alpha_vs_hodl_pct}%
              </span>
              <span className="grid-kpi-sub-val">
                (HODL: {summary.hodl_profit_pct}%)
              </span>
            </div>
          </div>

          {/* Card 5: Max Drawdown */}
          <div className="grid-kpi-card">
            <span className="grid-kpi-label">
              <AlertTriangle size={13} color="#ef4444" /> Max Drawdown
            </span>
            <div className="grid-kpi-value-row">
              <span className="grid-kpi-main-val grid-val-loss">
                -{summary.max_drawdown_pct}%
              </span>
            </div>
          </div>

          {/* Card 6: Trades Ejecutados */}
          <div className="grid-kpi-card">
            <span className="grid-kpi-label">
              <Activity size={13} color="#38bdf8" /> Órdenes Llenadas
            </span>
            <div className="grid-kpi-value-row">
              <span className="grid-kpi-main-val grid-val-accent">
                {summary.total_trades}
              </span>
              <span className="grid-kpi-sub-val">
                ({summary.buy_trades}B / {summary.sell_trades}S)
              </span>
            </div>
          </div>

          {/* Card 7: Comisiones */}
          <div className="grid-kpi-card">
            <span className="grid-kpi-label">
              <Clock size={13} color="var(--text-muted, #787b86)" /> Comisiones Pagadas
            </span>
            <div className="grid-kpi-value-row">
              <span className="grid-kpi-main-val" style={{ color: 'var(--text-secondary, #9aa0b0)' }}>
                ${summary.total_fees}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Main Split Layout: Left Controls + Right Workspace */}
      <div className="grid-main-split">
        {/* Left Settings Sidebar */}
        <aside className="grid-sidebar">
          <div className="grid-sidebar-title">
            <Sliders size={16} color="var(--accent-blue, #2962ff)" />
            <span>Configuración de Grilla</span>
          </div>

          {/* Asset & Exchange */}
          <div className="grid-form-row">
            <div className="grid-form-group">
              <label className="grid-form-label">Activo</label>
              <input
                type="text"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                className="grid-input"
                style={{ fontWeight: 700 }}
              />
            </div>
            <div className="grid-form-group">
              <label className="grid-form-label">Exchange</label>
              <select
                value={exchange}
                onChange={(e) => setExchange(e.target.value)}
                className="grid-select"
              >
                <option value="bybit">Bybit</option>
                <option value="bingx">BingX</option>
              </select>
            </div>
          </div>

          {/* Timeframe & Grid Type */}
          <div className="grid-form-row">
            <div className="grid-form-group">
              <label className="grid-form-label">
                <span>Temporalidad</span>
                <span style={{ fontSize: '9.5px', color: '#38bdf8' }}>Cálculo Backtest</span>
              </label>
              <select
                value={interval}
                onChange={(e) => {
                  setInterval(e.target.value);
                  setVisualTimeframe(e.target.value);
                }}
                className="grid-select"
              >
                <option value="1">1 Minuto (Alta Precisión)</option>
                <option value="5">5 Minutos</option>
                <option value="15">15 Minutos</option>
                <option value="60">1 Hora</option>
                <option value="D">1 Día</option>
              </select>
            </div>
            <div className="grid-form-group">
              <label className="grid-form-label">Tipo de Grilla</label>
              <select
                value={gridType}
                onChange={(e) => setGridType(e.target.value as any)}
                className="grid-select"
              >
                <option value="arithmetic">Aritmética (USD)</option>
                <option value="geometric">Geométrica (%)</option>
              </select>
            </div>
          </div>

          {interval === '1' && (
            <div
              style={{
                marginTop: '-4px',
                marginBottom: '10px',
                padding: '6px 8px',
                backgroundColor: 'rgba(16, 185, 129, 0.08)',
                border: '1px solid rgba(16, 185, 129, 0.25)',
                borderRadius: '4px',
                fontSize: '11px',
                color: '#10b981',
                lineHeight: '1.4',
              }}
            >
              ✓ <strong style={{ color: '#ecfdf5' }}>Grano 1m:</strong> Base de datos 100% continua (3.4M de velas desde 2020 hasta hoy, 0 cortes).
            </div>
          )}

          {/* Date Range Presets */}
          <div className="grid-form-group">
            <label className="grid-form-label">Rango Rápido</label>
            <div className="grid-preset-btn-row">
              <button
                type="button"
                onClick={() => applyDatePreset(7)}
                className={`grid-preset-btn ${activePreset === 7 ? 'active' : ''}`}
              >
                7D
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset(30)}
                className={`grid-preset-btn ${activePreset === 30 ? 'active' : ''}`}
              >
                30D
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset(90)}
                className={`grid-preset-btn ${activePreset === 90 ? 'active' : ''}`}
              >
                90D
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset(180)}
                className={`grid-preset-btn ${activePreset === 180 ? 'active' : ''}`}
              >
                180D
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset(365)}
                className={`grid-preset-btn highlight ${activePreset === 365 ? 'active' : ''}`}
              >
                1A
              </button>
            </div>
          </div>

          {/* Date Pickers */}
          <div className="grid-form-row">
            <div className="grid-form-group">
              <label className="grid-form-label">Fecha Inicio</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setActivePreset(null);
                }}
                className="grid-input"
              />
            </div>
            <div className="grid-form-group">
              <label className="grid-form-label">Fecha Fin</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setActivePreset(null);
                }}
                className="grid-input"
              />
            </div>
          </div>

          {/* Price Range: Min & Max */}
          <div className="grid-form-group">
            <div className="grid-form-label">
              <span>Rango de Precios ($)</span>
              <button
                type="button"
                onClick={autoCalculateBounds}
                style={{ background: 'none', border: 'none', color: '#38bdf8', fontSize: '10.5px', cursor: 'pointer', padding: 0 }}
              >
                Auto ±15%
              </button>
            </div>
            <div className="grid-form-row">
              <div className="grid-form-group">
                <span style={{ fontSize: '10px', color: 'var(--text-muted, #787b86)' }}>Mínimo ($)</span>
                <input
                  type="number"
                  value={minPrice}
                  onChange={(e) => setMinPrice(Number(e.target.value))}
                  className="grid-input"
                />
              </div>
              <div className="grid-form-group">
                <span style={{ fontSize: '10px', color: 'var(--text-muted, #787b86)' }}>Máximo ($)</span>
                <input
                  type="number"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(Number(e.target.value))}
                  className="grid-input"
                />
              </div>
            </div>
          </div>

          {/* Grid Levels */}
          <div className="grid-form-group">
            <div className="grid-form-label">
              <span>Niveles de Grilla</span>
              <span style={{ color: '#ffffff', fontWeight: 700 }}>{gridLevels}</span>
            </div>
            <input
              type="range"
              min={5}
              max={100}
              value={gridLevels}
              onChange={(e) => setGridLevels(Number(e.target.value))}
              className="grid-range-slider"
            />
            <div className="grid-slider-meta">
              <span>5</span>
              <span>Paso: ~${((maxPrice - minPrice) / (gridLevels > 1 ? gridLevels - 1 : 1)).toFixed(1)}</span>
              <span>100</span>
            </div>
          </div>

          {/* Capital Balance */}
          <div className="grid-form-group">
            <label className="grid-form-label">Capital Inicial (USD)</label>
            <input
              type="number"
              step="100"
              value={usdBalance}
              onChange={(e) => setUsdBalance(Number(e.target.value))}
              className="grid-input"
            />
          </div>

          {/* Fees */}
          <div className="grid-form-row">
            <div className="grid-form-group">
              <label className="grid-form-label">Maker Fee (%)</label>
              <input
                type="number"
                step="0.01"
                value={makerFee}
                onChange={(e) => setMakerFee(Number(e.target.value))}
                className="grid-input"
              />
            </div>
            <div className="grid-form-group">
              <label className="grid-form-label">Taker Fee (%)</label>
              <input
                type="number"
                step="0.01"
                value={takerFee}
                onChange={(e) => setTakerFee(Number(e.target.value))}
                className="grid-input"
              />
            </div>
          </div>

          {/* Run Button */}
          <button
            type="button"
            onClick={handleRunBacktest}
            disabled={loading}
            className="grid-run-btn"
          >
            {loading ? (
              <>
                <RotateCcw size={14} className="animate-spin" />
                <span>Simulando...</span>
              </>
            ) : (
              <>
                <Play size={14} fill="currentColor" />
                <span>Ejecutar Backtest</span>
              </>
            )}
          </button>

          {error && (
            <div className="grid-error-banner">
              {error}
            </div>
          )}
        </aside>

        {/* Right Workspace: Tab Selector + Visualizations */}
        <main className="grid-content-area">
          {/* View Mode Bar */}
          <div className="grid-view-nav">
            <div className="grid-view-tabs">
              <button
                type="button"
                onClick={() => setViewMode('chart')}
                className={`grid-view-tab ${viewMode === 'chart' ? 'active' : ''}`}
              >
                <BarChart3 size={14} />
                <span>Velas & Grilla</span>
              </button>

              <button
                type="button"
                onClick={() => setViewMode('equity')}
                className={`grid-view-tab ${viewMode === 'equity' ? 'active' : ''}`}
              >
                <TrendingUp size={14} />
                <span>Curva de Capital (vs HODL)</span>
              </button>

              <button
                type="button"
                onClick={() => setViewMode('trades')}
                className={`grid-view-tab ${viewMode === 'trades' ? 'active' : ''}`}
              >
                <ListOrdered size={14} />
                <span>Órdenes Ejecutadas ({result?.trades.length || 0})</span>
              </button>
            </div>

            {viewMode === 'chart' && result && (
              <div className="grid-chart-toolbar">
                {/* Visual Timeframe Buttons */}
                <div className="grid-chart-tf-group">
                  <span className="grid-chart-tf-label">Velas:</span>
                  {[
                    { label: '1m', value: '1' },
                    { label: '3m', value: '3' },
                    { label: '5m', value: '5' },
                    { label: '15m', value: '15' },
                    { label: '30m', value: '30' },
                    { label: '1h', value: '60' },
                    { label: '2h', value: '120' },
                    { label: '4h', value: '240' },
                    { label: '1D', value: 'D' },
                  ].map((tf) => (
                    <button
                      key={tf.value}
                      type="button"
                      className={`grid-chart-tf-btn ${visualTimeframe === tf.value ? 'active' : ''}`}
                      onClick={() => setVisualTimeframe(tf.value)}
                      disabled={displayLoading}
                      title={`Ver gráfico con velas de ${tf.label}`}
                    >
                      {tf.label}
                    </button>
                  ))}
                </div>

                {displayLoading && (
                  <span className="grid-chart-loading-indicator">
                    <RotateCcw size={12} className="animate-spin" />
                    <span>Cargando velas...</span>
                  </span>
                )}

                {/* Internal Calculation Badge */}
                <div
                  className="grid-chart-sim-badge"
                  title="Resolución temporal atómica utilizada en el motor de cálculo del backtest"
                >
                  <Clock size={11} />
                  <span>
                    Simulación: {interval === '1' ? '1m' : interval === '5' ? '5m' : interval === '15' ? '15m' : interval === '60' ? '1h' : interval}
                  </span>
                </div>

                {result.trades.length > 0 && (
                  <div className="grid-chart-label-mode-group" title="Modo de etiquetas en las flechas de operaciones">
                    <span className="grid-chart-tf-label">
                      <Tag size={11} />
                    </span>
                    {([
                      { value: 'count', label: 'xN', title: 'Solo Conteo: muestra la cantidad de órdenes agrupadas por vela (ej. x3)' },
                      { value: 'prices', label: '$', title: 'Con Precios: muestra cantidad y precio promedio (ej. BUY x3 ~$81,300)' },
                      { value: 'none', label: '—', title: 'Solo Flechas: vista minimalista sin texto' },
                    ] as const).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className={`grid-chart-tf-btn ${tradeLabelMode === opt.value ? 'active' : ''}`}
                        onClick={() => setTradeLabelMode(opt.value)}
                        title={opt.title}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {viewMode === 'trades' && result && (
              <button
                type="button"
                onClick={handleExportCSV}
                className="grid-export-csv-btn"
              >
                <Download size={12} />
                <span>Exportar CSV</span>
              </button>
            )}
          </div>

          {/* Tab 1: Candlestick Chart with Grid Lines and Trade Markers */}
          <div
            className="grid-chart-container"
            style={{ display: viewMode === 'chart' ? 'block' : 'none' }}
          >
            <div ref={chartContainerRef} className="grid-chart-canvas" />
            <TradingViewControls chart={chartInstance} position="bottom-center" />
          </div>

          {/* Tab 2: Equity Curve Chart */}
          <div
            className="grid-chart-container"
            style={{ display: viewMode === 'equity' ? 'block' : 'none' }}
          >
            <div ref={equityContainerRef} className="grid-chart-canvas" />
            <TradingViewControls chart={equityChartInstance} position="bottom-center" />
          </div>

          {/* Tab 3: Audit Trades Table */}
          {viewMode === 'trades' && (
            <div className="grid-trades-container">
              {result && result.trades.length > 0 ? (
                <table className="grid-trades-table">
                  <thead>
                    <tr>
                      <th>Fecha y Hora (UTC)</th>
                      <th>Operación</th>
                      <th>Nivel</th>
                      <th style={{ textAlign: 'right' }}>Precio</th>
                      <th style={{ textAlign: 'right' }}>Cantidad</th>
                      <th style={{ textAlign: 'right' }}>Monto ($)</th>
                      <th style={{ textAlign: 'right' }}>Comisión</th>
                      <th style={{ textAlign: 'right' }}>Beneficio Ciclo</th>
                      <th style={{ textAlign: 'right' }}>Beneficio Acumulado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.trades.map((t, idx) => (
                      <tr key={idx}>
                        <td style={{ color: 'var(--text-muted, #787b86)' }}>
                          {t.timestamp_iso.replace('T', ' ').replace('Z', '')}
                        </td>
                        <td>
                          <span className={t.trade_type === 'buy' ? 'grid-badge-buy' : 'grid-badge-sell'}>
                            {t.trade_type.toUpperCase()}
                          </span>
                        </td>
                        <td style={{ color: 'var(--text-muted, #787b86)' }}>G{t.grid_level}</td>
                        <td style={{ textAlign: 'right', color: '#ffffff', fontWeight: 600 }}>
                          ${formatPrice(t.price)}
                        </td>
                        <td style={{ textAlign: 'right', color: 'var(--text-muted, #787b86)' }}>
                          {t.qty_coin}
                        </td>
                        <td style={{ textAlign: 'right' }}>${t.amount_usd.toLocaleString()}</td>
                        <td style={{ textAlign: 'right', color: 'var(--text-muted, #787b86)' }}>
                          ${t.fee_usd}
                        </td>
                        <td
                          style={{
                            textAlign: 'right',
                            fontWeight: 700,
                            color:
                              t.profit_usd == null
                                ? 'var(--text-muted, #787b86)'
                                : t.profit_usd >= 0
                                ? '#10b981'
                                : '#ef4444',
                          }}
                        >
                          {t.profit_usd != null ? `${t.profit_usd >= 0 ? '+' : ''}$${t.profit_usd}` : '-'}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: '#38bdf8' }}>
                          +${t.cumulative_profit_usd.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="grid-empty-state">
                  <Bot size={36} style={{ opacity: 0.5 }} />
                  <span>No hay operaciones registradas en el período seleccionado.</span>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

export default GridBacktestPage;
