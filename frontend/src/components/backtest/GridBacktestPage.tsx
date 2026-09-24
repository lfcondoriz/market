import React, { useEffect, useRef, useState, useCallback } from 'react';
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
} from 'lucide-react';
import { useMarket } from '../../context/MarketContext';
import { runGridBacktest } from '../../services/api';
import { formatPrice } from '../../utils/formatters';
import type {
  GridBacktestRequest,
  GridBacktestResponse,
} from '../../types';

type ViewMode = 'chart' | 'equity' | 'trades';

export const GridBacktestPage: React.FC = () => {
  const { activeSymbol, activeExchange } = useMarket();

  // Parameter State
  const [symbol, setSymbol] = useState(activeSymbol || 'BTCUSDT');
  const [exchange, setExchange] = useState(activeExchange || 'bybit');
  const [interval, setInterval] = useState<string>('5');
  const [minPrice, setMinPrice] = useState<number>(75000);
  const [maxPrice, setMaxPrice] = useState<number>(95000);
  const [gridLevels, setGridLevels] = useState<number>(30);
  const [gridType, setGridType] = useState<'arithmetic' | 'geometric'>('arithmetic');
  const [usdBalance, setUsdBalance] = useState<number>(1000);
  const [makerFee, setMakerFee] = useState<number>(0.02); // in % (0.02% = 0.0002)
  const [takerFee, setTakerFee] = useState<number>(0.055); // in %

  // Dates: Default to last 30 days
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().split('T')[0];
  });
  const [endDate, setEndDate] = useState<string>(() => {
    return new Date().toISOString().split('T')[0];
  });

  // Backtest Execution State
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<GridBacktestResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('chart');

  // Chart References
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartApiRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);

  // Equity Chart References
  const equityContainerRef = useRef<HTMLDivElement>(null);
  const equityChartApiRef = useRef<IChartApi | null>(null);

  // Quick Date Presets
  const applyDatePreset = (days: number) => {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - days);
    setStartDate(start.toISOString().split('T')[0]);
    setEndDate(end.toISOString().split('T')[0]);
  };

  const applyYear2020 = () => {
    setStartDate('2020-04-01');
    setEndDate('2020-12-31');
    setMinPrice(6000);
    setMaxPrice(30000);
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
  // Render Candlestick Chart with Grid Lines & Trade Markers
  // -------------------------------------------------------------
  useEffect(() => {
    if (viewMode !== 'chart' || !chartContainerRef.current || !result) return;

    if (chartApiRef.current) {
      chartApiRef.current.remove();
      chartApiRef.current = null;
    }

    const chart = createChart(chartContainerRef.current, {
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
      },
      handleScale: {
        axisPressedMouseMove: true,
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
      result.candles.map((c) => ({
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

    // 2. Attach trade execution markers on the candles
    const markers = result.trades.map((t) => ({
      time: t.time as any,
      position: t.trade_type === 'buy' ? ('belowBar' as const) : ('aboveBar' as const),
      color: t.trade_type === 'buy' ? '#089981' : '#f23645',
      shape: t.trade_type === 'buy' ? ('arrowUp' as const) : ('arrowDown' as const),
      text: `${t.trade_type.toUpperCase()} $${formatPrice(t.price)}`,
    }));

    createSeriesMarkers(candleSeries, markers);

    chart.timeScale().fitContent();
    chartApiRef.current = chart;
    candleSeriesRef.current = candleSeries;

    const resizeObserver = new ResizeObserver((entries) => {
      if (!entries || entries.length === 0) return;
      const { width, height } = entries[0].contentRect;
      chart.applyOptions({ width, height });
    });
    resizeObserver.observe(chartContainerRef.current);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
      chartApiRef.current = null;
      candleSeriesRef.current = null;
    };
  }, [viewMode, result]);

  // -------------------------------------------------------------
  // Render Equity Curve Chart
  // -------------------------------------------------------------
  useEffect(() => {
    if (viewMode !== 'equity' || !equityContainerRef.current || !result) return;

    if (equityChartApiRef.current) {
      equityChartApiRef.current.remove();
      equityChartApiRef.current = null;
    }

    const chart = createChart(equityContainerRef.current, {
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
      rightPriceScale: {
        borderColor: '#2a2e39',
        autoScale: true,
      },
      timeScale: {
        borderColor: '#2a2e39',
        timeVisible: true,
      },
    });

    // Strategy Equity Series
    const strategySeries = chart.addSeries(LineSeries, {
      color: '#00e676',
      lineWidth: 2,
      title: 'Estrategia Grilla ($)',
    });

    // HODL Benchmark Series
    const hodlSeries = chart.addSeries(LineSeries, {
      color: '#9c27b0',
      lineWidth: 2,
      lineStyle: LineStyle.Dashed,
      title: 'HODL Benchmark ($)',
    });

    strategySeries.setData(
      result.equity_curve.map((e) => ({
        time: e.time as any,
        value: e.equity_usd,
      }))
    );

    hodlSeries.setData(
      result.equity_curve.map((e) => ({
        time: e.time as any,
        value: e.hodl_equity_usd,
      }))
    );

    chart.timeScale().fitContent();
    equityChartApiRef.current = chart;

    const resizeObserver = new ResizeObserver((entries) => {
      if (!entries || entries.length === 0) return;
      const { width, height } = entries[0].contentRect;
      chart.applyOptions({ width, height });
    });
    resizeObserver.observe(equityContainerRef.current);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
      equityChartApiRef.current = null;
    };
  }, [viewMode, result]);

  // Export Trades to CSV
  const handleExportCSV = () => {
    if (!result || result.trades.length === 0) return;
    const headers = ['Timestamp', 'Type', 'GridLevel', 'Price', 'Qty', 'AmountUSD', 'FeeUSD', 'ProfitUSD', 'CumulativeProfitUSD'];
    const rows = result.trades.map((t) => [
      t.timestamp_iso,
      t.trade_type,
      t.grid_level,
      t.price,
      t.qty_coin,
      t.amount_usd,
      t.fee_usd,
      t.profit_usd ?? '',
      t.cumulative_profit_usd,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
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
    <div className="flex-1 flex flex-col h-[calc(100vh-42px)] bg-[#0d1017] text-[#d1d4dc] overflow-hidden">
      {/* Top Header / KPI Scorecards */}
      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2 px-3 py-2 bg-[#161a25] border-b border-[#2a2e39] text-xs">
          {/* Card 1: Total Net Profit */}
          <div className="bg-[#1e2230] p-2 rounded border border-[#2a2e39]/60 flex flex-col justify-between">
            <span className="text-[#787b86] flex items-center gap-1">
              <DollarSign size={12} /> Beneficio Neto
            </span>
            <div className="flex items-baseline gap-1 mt-1">
              <span className={`text-sm font-bold ${isProfit ? 'text-[#089981]' : 'text-[#f23645]'}`}>
                {isProfit ? '+' : ''}${summary.total_net_profit.toLocaleString()}
              </span>
              <span className={`text-[10px] ${isProfit ? 'text-[#089981]' : 'text-[#f23645]'}`}>
                ({isProfit ? '+' : ''}{summary.total_net_profit_pct}%)
              </span>
            </div>
          </div>

          {/* Card 2: Grid Profit vs Floating */}
          <div className="bg-[#1e2230] p-2 rounded border border-[#2a2e39]/60 flex flex-col justify-between">
            <span className="text-[#787b86] flex items-center gap-1">
              <Layers size={12} /> Grid Realizado / Flotante
            </span>
            <div className="flex items-baseline gap-1 mt-1">
              <span className="text-sm font-semibold text-[#00e676]">
                +${summary.grid_realized_profit.toLocaleString()}
              </span>
              <span className={`text-[10px] ${summary.floating_pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                / {summary.floating_pnl >= 0 ? '+' : ''}${summary.floating_pnl.toLocaleString()}
              </span>
            </div>
          </div>

          {/* Card 3: APR Anualizado */}
          <div className="bg-[#1e2230] p-2 rounded border border-[#2a2e39]/60 flex flex-col justify-between">
            <span className="text-[#787b86] flex items-center gap-1">
              <Percent size={12} /> APR Anualizado
            </span>
            <div className="mt-1">
              <span className="text-sm font-bold text-amber-400">
                {summary.apr_pct.toLocaleString()}%
              </span>
              <span className="text-[10px] text-[#787b86] ml-1">({summary.duration_days} días)</span>
            </div>
          </div>

          {/* Card 4: Alpha vs HODL */}
          <div className="bg-[#1e2230] p-2 rounded border border-[#2a2e39]/60 flex flex-col justify-between">
            <span className="text-[#787b86] flex items-center gap-1">
              <TrendingUp size={12} /> Comparativa vs HODL
            </span>
            <div className="flex items-baseline gap-1 mt-1">
              <span className={`text-sm font-semibold ${summary.alpha_vs_hodl_pct >= 0 ? 'text-[#089981]' : 'text-[#f23645]'}`}>
                {summary.alpha_vs_hodl_pct >= 0 ? '+' : ''}{summary.alpha_vs_hodl_pct}%
              </span>
              <span className="text-[10px] text-[#787b86]">
                (HODL: {summary.hodl_profit_pct}%)
              </span>
            </div>
          </div>

          {/* Card 5: Max Drawdown */}
          <div className="bg-[#1e2230] p-2 rounded border border-[#2a2e39]/60 flex flex-col justify-between">
            <span className="text-[#787b86] flex items-center gap-1">
              <AlertTriangle size={12} /> Max Drawdown
            </span>
            <div className="mt-1">
              <span className="text-sm font-bold text-rose-400">
                -{summary.max_drawdown_pct}%
              </span>
            </div>
          </div>

          {/* Card 6: Trades Ejecutados */}
          <div className="bg-[#1e2230] p-2 rounded border border-[#2a2e39]/60 flex flex-col justify-between">
            <span className="text-[#787b86] flex items-center gap-1">
              <Activity size={12} /> Órdenes Llenadas
            </span>
            <div className="flex items-baseline gap-1 mt-1">
              <span className="text-sm font-bold text-sky-400">
                {summary.total_trades}
              </span>
              <span className="text-[10px] text-[#787b86]">
                ({summary.buy_trades}B / {summary.sell_trades}S)
              </span>
            </div>
          </div>

          {/* Card 7: Comisiones */}
          <div className="bg-[#1e2230] p-2 rounded border border-[#2a2e39]/60 flex flex-col justify-between">
            <span className="text-[#787b86] flex items-center gap-1">
              <Clock size={12} /> Comisiones Pagadas
            </span>
            <div className="mt-1">
              <span className="text-sm font-medium text-[#787b86]">
                ${summary.total_fees}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Main Split Layout: Left Controls + Right Workspace */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Settings Sidebar */}
        <aside className="w-80 bg-[#161a25] border-r border-[#2a2e39] flex flex-col overflow-y-auto p-3 text-xs gap-3">
          <div className="flex items-center gap-1.5 text-sm font-bold text-white pb-2 border-b border-[#2a2e39]">
            <Sliders size={16} className="text-sky-400" />
            <span>Configuración de Grilla</span>
          </div>

          {/* Asset & Exchange */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[#787b86] block mb-1">Activo</label>
              <input
                type="text"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                className="w-full bg-[#1e2230] border border-[#2a2e39] rounded px-2 py-1.5 font-bold text-white"
              />
            </div>
            <div>
              <label className="text-[#787b86] block mb-1">Exchange</label>
              <select
                value={exchange}
                onChange={(e) => setExchange(e.target.value)}
                className="w-full bg-[#1e2230] border border-[#2a2e39] rounded px-2 py-1.5 text-white"
              >
                <option value="bybit">Bybit</option>
                <option value="bingx">BingX</option>
              </select>
            </div>
          </div>

          {/* Timeframe & Grid Type */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[#787b86] block mb-1">Temporalidad</label>
              <select
                value={interval}
                onChange={(e) => setInterval(e.target.value)}
                className="w-full bg-[#1e2230] border border-[#2a2e39] rounded px-2 py-1.5 text-white"
              >
                <option value="1">1 Minuto</option>
                <option value="5">5 Minutos</option>
                <option value="15">15 Minutos</option>
                <option value="60">1 Hora</option>
                <option value="D">1 Día</option>
              </select>
            </div>
            <div>
              <label className="text-[#787b86] block mb-1">Tipo de Grilla</label>
              <select
                value={gridType}
                onChange={(e) => setGridType(e.target.value as any)}
                className="w-full bg-[#1e2230] border border-[#2a2e39] rounded px-2 py-1.5 text-white"
              >
                <option value="arithmetic">Aritmética (USD)</option>
                <option value="geometric">Geométrica (%)</option>
              </select>
            </div>
          </div>

          {/* Date Range Presets */}
          <div>
            <label className="text-[#787b86] block mb-1">Rango Rápido</label>
            <div className="grid grid-cols-4 gap-1">
              <button onClick={() => applyDatePreset(7)} className="bg-[#1e2230] hover:bg-[#2a2e39] py-1 rounded">7D</button>
              <button onClick={() => applyDatePreset(30)} className="bg-[#1e2230] hover:bg-[#2a2e39] py-1 rounded">30D</button>
              <button onClick={() => applyDatePreset(90)} className="bg-[#1e2230] hover:bg-[#2a2e39] py-1 rounded">90D</button>
              <button onClick={applyYear2020} className="bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 py-1 rounded font-semibold">2020</button>
            </div>
          </div>

          {/* Date Pickers */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[#787b86] block mb-1">Fecha Inicio</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full bg-[#1e2230] border border-[#2a2e39] rounded px-2 py-1 text-white"
              />
            </div>
            <div>
              <label className="text-[#787b86] block mb-1">Fecha Fin</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full bg-[#1e2230] border border-[#2a2e39] rounded px-2 py-1 text-white"
              />
            </div>
          </div>

          <div className="border-t border-[#2a2e39] pt-2" />

          {/* Price Range: Min & Max */}
          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="text-[#787b86]">Rango de Precios ($)</label>
              <button
                onClick={autoCalculateBounds}
                className="text-[10px] text-sky-400 hover:underline"
              >
                Auto ±15%
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="text-[10px] text-[#787b86]">Mínimo ($)</span>
                <input
                  type="number"
                  value={minPrice}
                  onChange={(e) => setMinPrice(Number(e.target.value))}
                  className="w-full bg-[#1e2230] border border-[#2a2e39] rounded px-2 py-1.5 text-white"
                />
              </div>
              <div>
                <span className="text-[10px] text-[#787b86]">Máximo ($)</span>
                <input
                  type="number"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(Number(e.target.value))}
                  className="w-full bg-[#1e2230] border border-[#2a2e39] rounded px-2 py-1.5 text-white"
                />
              </div>
            </div>
          </div>

          {/* Grid Levels */}
          <div>
            <div className="flex justify-between text-[#787b86] mb-1">
              <span>Niveles de Grilla</span>
              <span className="text-white font-bold">{gridLevels}</span>
            </div>
            <input
              type="range"
              min={5}
              max={100}
              value={gridLevels}
              onChange={(e) => setGridLevels(Number(e.target.value))}
              className="w-full accent-sky-400 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-[#787b86] mt-0.5">
              <span>5</span>
              <span>Paso: ~${((maxPrice - minPrice) / gridLevels).toFixed(1)}</span>
              <span>100</span>
            </div>
          </div>

          {/* Capital Balance */}
          <div>
            <label className="text-[#787b86] block mb-1">Capital Inicial (USD)</label>
            <input
              type="number"
              value={usdBalance}
              onChange={(e) => setUsdBalance(Number(e.target.value))}
              className="w-full bg-[#1e2230] border border-[#2a2e39] rounded px-2 py-1.5 text-white font-bold"
            />
          </div>

          {/* Fees */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[#787b86] block mb-1">Maker Fee (%)</label>
              <input
                type="number"
                step="0.01"
                value={makerFee}
                onChange={(e) => setMakerFee(Number(e.target.value))}
                className="w-full bg-[#1e2230] border border-[#2a2e39] rounded px-2 py-1 text-white"
              />
            </div>
            <div>
              <label className="text-[#787b86] block mb-1">Taker Fee (%)</label>
              <input
                type="number"
                step="0.01"
                value={takerFee}
                onChange={(e) => setTakerFee(Number(e.target.value))}
                className="w-full bg-[#1e2230] border border-[#2a2e39] rounded px-2 py-1 text-white"
              />
            </div>
          </div>

          {/* Run Button */}
          <button
            onClick={handleRunBacktest}
            disabled={loading}
            className="mt-2 w-full bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white font-bold py-2 px-3 rounded shadow flex items-center justify-center gap-2 disabled:opacity-50"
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
            <div className="p-2 bg-rose-500/10 border border-rose-500/30 rounded text-rose-400 text-[11px]">
              {error}
            </div>
          )}
        </aside>

        {/* Right Workspace: Tab Selector + Visualizations */}
        <main className="flex-1 flex flex-col overflow-hidden bg-[#0d1017]">
          {/* View Mode Bar */}
          <div className="flex items-center justify-between px-3 py-1.5 bg-[#161a25] border-b border-[#2a2e39] text-xs">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setViewMode('chart')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors ${
                  viewMode === 'chart'
                    ? 'bg-sky-500 text-white font-bold'
                    : 'text-[#787b86] hover:text-white'
                }`}
              >
                <BarChart3 size={13} />
                <span>Velas & Grilla</span>
              </button>

              <button
                onClick={() => setViewMode('equity')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors ${
                  viewMode === 'equity'
                    ? 'bg-sky-500 text-white font-bold'
                    : 'text-[#787b86] hover:text-white'
                }`}
              >
                <TrendingUp size={13} />
                <span>Curva de Capital (vs HODL)</span>
              </button>

              <button
                onClick={() => setViewMode('trades')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors ${
                  viewMode === 'trades'
                    ? 'bg-sky-500 text-white font-bold'
                    : 'text-[#787b86] hover:text-white'
                }`}
              >
                <ListOrdered size={13} />
                <span>Órdenes Ejecutadas ({result?.trades.length || 0})</span>
              </button>
            </div>

            {viewMode === 'trades' && result && (
              <button
                onClick={handleExportCSV}
                className="flex items-center gap-1 px-2 py-0.5 bg-[#1e2230] hover:bg-[#2a2e39] text-sky-400 rounded border border-[#2a2e39] text-[11px]"
              >
                <Download size={11} />
                <span>Exportar CSV</span>
              </button>
            )}
          </div>

          {/* Tab 1: Candlestick Chart with Grid Lines and Trade Markers */}
          <div
            ref={chartContainerRef}
            className={`flex-1 relative w-full h-full ${viewMode === 'chart' ? 'block' : 'hidden'}`}
          />

          {/* Tab 2: Equity Curve Chart */}
          <div
            ref={equityContainerRef}
            className={`flex-1 relative w-full h-full ${viewMode === 'equity' ? 'block' : 'hidden'}`}
          />

          {/* Tab 3: Audit Trades Table */}
          {viewMode === 'trades' && (
            <div className="flex-1 overflow-auto p-3">
              {result && result.trades.length > 0 ? (
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#2a2e39] text-[#787b86] bg-[#161a25] sticky top-0">
                      <th className="py-2 px-3">Fecha y Hora (UTC)</th>
                      <th className="py-2 px-3">Operación</th>
                      <th className="py-2 px-3">Nivel</th>
                      <th className="py-2 px-3 text-right">Precio</th>
                      <th className="py-2 px-3 text-right">Cantidad</th>
                      <th className="py-2 px-3 text-right">Monto ($)</th>
                      <th className="py-2 px-3 text-right">Comisión</th>
                      <th className="py-2 px-3 text-right">Beneficio Ciclo</th>
                      <th className="py-2 px-3 text-right">Beneficio Acumulado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.trades.map((t, idx) => (
                      <tr
                        key={idx}
                        className="border-b border-[#2a2e39]/30 hover:bg-[#1e2230]/50 transition-colors"
                      >
                        <td className="py-1.5 px-3 text-[#787b86] font-mono">
                          {t.timestamp_iso.replace('T', ' ').replace('Z', '')}
                        </td>
                        <td className="py-1.5 px-3">
                          <span
                            className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                              t.trade_type === 'buy'
                                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                            }`}
                          >
                            {t.trade_type === 'buy' ? 'BUY' : 'SELL'}
                          </span>
                        </td>
                        <td className="py-1.5 px-3 text-cyan-400 font-mono">G{t.grid_level}</td>
                        <td className="py-1.5 px-3 text-right font-mono font-bold text-white">
                          ${t.price.toLocaleString()}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono text-[#787b86]">
                          {t.qty_coin}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono">${t.amount_usd.toLocaleString()}</td>
                        <td className="py-1.5 px-3 text-right font-mono text-[#787b86]">
                          ${t.fee_usd}
                        </td>
                        <td
                          className={`py-1.5 px-3 text-right font-mono font-bold ${
                            t.profit_usd == null
                              ? 'text-[#787b86]'
                              : t.profit_usd >= 0
                              ? 'text-emerald-400'
                              : 'text-rose-400'
                          }`}
                        >
                          {t.profit_usd != null ? `${t.profit_usd >= 0 ? '+' : ''}$${t.profit_usd}` : '-'}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono font-bold text-sky-400">
                          +${t.cumulative_profit_usd.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="flex flex-col items-center justify-center h-full text-[#787b86]">
                  <Bot size={36} className="mb-2 opacity-50" />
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
