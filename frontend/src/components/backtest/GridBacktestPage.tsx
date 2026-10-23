import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  createSeriesMarkers,
  ColorType,
  CrosshairMode,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
} from 'lightweight-charts';
import { VerticalLine } from '@tradingview/lwc-plugin-vertical-line';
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
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Filter,
} from 'lucide-react';
import './GridBacktest.css';
import { useMarket } from '../../context/MarketContext';
import { runGridBacktest, fetchKlines } from '../../services/api';
import { formatPrice, formatCompactVolume } from '../../utils/formatters';
import { TradingViewControls } from '../chart/TradingViewControls';
import type {
  GridBacktestRequest,
  GridBacktestResponse,
  KlinePoint,
} from '../../types';

type ViewMode = 'chart' | 'equity' | 'trades';
type TradeLabelMode = 'count' | 'prices' | 'none';

const formatDatetimeLocal = (d: Date): string => {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const h = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  return `${y}-${m}-${day}T${h}:${min}`;
};

const toIsoString = (val?: string | null): string | null => {
  if (!val) return null;
  if (val.endsWith('Z')) return val;
  if (val.length === 16) return `${val}:00Z`;
  return `${val}Z`;
};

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
  startDateTime?: string;
  endDateTime?: string;
  evaluateUntilNow?: boolean;
  startDate?: string;
  endDate?: string;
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
  // Candlestick & Volume Data
  const [displayCandles, setDisplayCandles] = useState<KlinePoint[]>([]);
  const displayCandlesRef = useRef<KlinePoint[]>([]);
  displayCandlesRef.current = displayCandles;

  const [displayLoading, setDisplayLoading] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const loadingMoreRef = useRef<boolean>(false);
  loadingMoreRef.current = loadingMore;

  const [hasMoreHistory, setHasMoreHistory] = useState<boolean>(true);
  const hasMoreHistoryRef = useRef<boolean>(true);
  hasMoreHistoryRef.current = hasMoreHistory;

  // Floating OHLC Legend State (TradingView Style)
  const [legendData, setLegendData] = useState<{
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
    change: number;
    changePct: number;
  } | null>(null);

  const candlesCacheRef = useRef<Map<string, KlinePoint[]>>(new Map());
  const lastResultKeyRef = useRef<string>('');

  const [chartInstance, setChartInstance] = useState<IChartApi | null>(null);
  const [equityChartInstance, setEquityChartInstance] = useState<IChartApi | null>(null);

  // Chart References
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartApiRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const markersPluginRef = useRef<any>(null);
  const priceLinesRef = useRef<any[]>([]);
  const vertLineRef = useRef<any>(null);
  const loadMoreHistoryRef = useRef<(() => void) | null>(null);

  // Equity Chart References
  const equityContainerRef = useRef<HTMLDivElement>(null);
  const equityChartApiRef = useRef<IChartApi | null>(null);

  // Trades Table Pagination & Filter State (DataViewer style)
  const [pageSize, setPageSize] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('market_grid_trades_pagesize');
      return saved ? Number(saved) : 50;
    } catch {
      return 50;
    }
  });
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [tradeFilter, setTradeFilter] = useState<'all' | 'buy' | 'sell' | 'init'>('all');

  const handlePageSizeChange = (newSize: number) => {
    setPageSize(newSize);
    setCurrentPage(1);
    try {
      localStorage.setItem('market_grid_trades_pagesize', String(newSize));
    } catch (e) {}
  };

  const handleTradeFilterChange = (filter: 'all' | 'buy' | 'sell' | 'init') => {
    setTradeFilter(filter);
    setCurrentPage(1);
  };

  // Filtered and Paginated Trades (Optimized for instant 60 FPS rendering)
  const filteredTrades = useMemo(() => {
    if (!result?.trades) return [];
    if (tradeFilter === 'all') return result.trades;
    if (tradeFilter === 'init') return result.trades.filter((t) => t.grid_level === 0);
    if (tradeFilter === 'buy') return result.trades.filter((t) => t.trade_type === 'buy' && t.grid_level !== 0);
    if (tradeFilter === 'sell') return result.trades.filter((t) => t.trade_type === 'sell');
    return result.trades;
  }, [result?.trades, tradeFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredTrades.length / pageSize));
  const validPage = Math.min(Math.max(1, currentPage), totalPages);

  const visibleTrades = useMemo(() => {
    const start = (validPage - 1) * pageSize;
    return filteredTrades.slice(start, start + pageSize);
  }, [filteredTrades, validPage, pageSize]);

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
        startDateTime,
        endDateTime,
        evaluateUntilNow,
        activePreset,
        viewMode,
      };
      localStorage.setItem('market_grid_backtest_config', JSON.stringify(configToSave));
    } catch (e) {}
  }, [symbol, exchange, interval, visualTimeframe, tradeLabelMode, minPrice, maxPrice, gridLevels, gridType, usdBalance, makerFee, takerFee, startDateTime, endDateTime, evaluateUntilNow, activePreset, viewMode]);

  // Quick Activation Presets (7D, 30D, 90D, 180D, 365D - relative to current moment)
  const applyDatePreset = (days: number) => {
    setActivePreset(days);
    setEvaluateUntilNow(true);
    const start = new Date(Date.now() - days * 86400 * 1000);
    setStartDateTime(formatDatetimeLocal(start));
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
  }, [symbol, exchange, interval, startDateTime, endDateTime, evaluateUntilNow, minPrice, maxPrice, gridLevels, gridType, usdBalance, makerFee, takerFee]);

  // Initial Run on Mount if empty
  useEffect(() => {
    if (!result && !loading) {
      handleRunBacktest();
    }
  }, []);

  // -------------------------------------------------------------
  // Dynamic Infinite History Lazy Loading (Parity with "Gráfico")
  // -------------------------------------------------------------
  const loadMoreHistory = useCallback(async () => {
    if (
      loadingMoreRef.current ||
      !hasMoreHistoryRef.current ||
      displayCandlesRef.current.length === 0 ||
      !symbol
    ) {
      return;
    }

    try {
      loadingMoreRef.current = true;
      setLoadingMore(true);

      const oldestCandle = displayCandlesRef.current[0];
      const endDateIso = new Date((oldestCandle.time - 1) * 1000).toISOString();

      const res = await fetchKlines(
        symbol.toUpperCase(),
        visualTimeframe as any,
        'linear',
        1000,
        exchange.toLowerCase(),
        endDateIso
      );

      if (res.data && res.data.length > 0) {
        const current = displayCandlesRef.current;
        const prevTimes = new Set(current.map((k) => k.time));
        const uniqueNew = res.data.filter((k) => !prevTimes.has(k.time));

        if (uniqueNew.length === 0) {
          hasMoreHistoryRef.current = false;
          setHasMoreHistory(false);
          return;
        }

        const currentRange = chartApiRef.current?.timeScale().getVisibleLogicalRange();
        const prependedCount = uniqueNew.length;
        const merged = [...uniqueNew, ...current];

        displayCandlesRef.current = merged;
        setDisplayCandles(merged);

        if (candleSeriesRef.current) {
          candleSeriesRef.current.setData(
            merged.map((c) => ({
              time: c.time as any,
              open: c.open,
              high: c.high,
              low: c.low,
              close: c.close,
            }))
          );
        }

        if (volumeSeriesRef.current) {
          volumeSeriesRef.current.setData(
            merged.map((c) => ({
              time: c.time as any,
              value: c.volume,
              color: c.close >= c.open ? 'rgba(8, 153, 129, 0.45)' : 'rgba(242, 54, 69, 0.45)',
            }))
          );
        }

        if (currentRange && chartApiRef.current) {
          chartApiRef.current.timeScale().setVisibleLogicalRange({
            from: currentRange.from + prependedCount,
            to: currentRange.to + prependedCount,
          });
        }
      } else {
        hasMoreHistoryRef.current = false;
        setHasMoreHistory(false);
      }
    } catch (err) {
      console.warn('Error loading older history in backtest chart:', err);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [symbol, visualTimeframe, exchange]);

  loadMoreHistoryRef.current = loadMoreHistory;

  // -------------------------------------------------------------
  // Load / Update Candlesticks for the Chart Visual Timeframe
  // -------------------------------------------------------------
  useEffect(() => {
    let isCancelled = false;

    // 1. Check in-memory cache for instant switching
    const cached = candlesCacheRef.current.get(visualTimeframe);
    if (cached && cached.length > 0) {
      displayCandlesRef.current = cached;
      setDisplayCandles(cached);
      hasMoreHistoryRef.current = true;
      setHasMoreHistory(true);
      return;
    }

    // 2. Fetch full historical window without rigid cuts
    setDisplayLoading(true);
    hasMoreHistoryRef.current = true;
    setHasMoreHistory(true);

    const tfMinutesMap: Record<string, number> = {
      '1': 1,
      '3': 3,
      '5': 5,
      '15': 15,
      '30': 30,
      '60': 60,
      '120': 120,
      '240': 240,
      'D': 1440,
    };
    const tfMinutes = tfMinutesMap[visualTimeframe] || 60;
    let limit = 1500;
    if (startDateTime) {
      const t0Ms = new Date(toIsoString(startDateTime) || startDateTime).getTime();
      const endMs = !evaluateUntilNow && endDateTime
        ? new Date(toIsoString(endDateTime) || endDateTime).getTime()
        : Date.now();
      if (endMs > t0Ms) {
        const spanBars = Math.ceil((endMs - t0Ms) / (tfMinutes * 60 * 1000));
        limit = Math.min(4500, Math.max(1500, spanBars + 300));
      }
    }

    const endIso = !evaluateUntilNow && endDateTime ? (toIsoString(endDateTime) || undefined) : undefined;

    fetchKlines(
      symbol.toUpperCase(),
      visualTimeframe as any,
      'linear',
      limit,
      exchange.toLowerCase(),
      endIso
    )
      .then((res) => {
        if (isCancelled) return;
        if (res.data && res.data.length > 0) {
          candlesCacheRef.current.set(visualTimeframe, res.data);
          displayCandlesRef.current = res.data;
          setDisplayCandles(res.data);
        } else if (result?.candles && result.candles.length > 0) {
          displayCandlesRef.current = result.candles;
          setDisplayCandles(result.candles);
        } else {
          displayCandlesRef.current = [];
          setDisplayCandles([]);
        }
      })
      .catch((err) => {
        if (isCancelled) return;
        console.warn('Error fetching visual timeframe klines:', err);
        if (result?.candles && result.candles.length > 0) {
          displayCandlesRef.current = result.candles;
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
  }, [symbol, exchange, visualTimeframe, startDateTime, endDateTime, evaluateUntilNow]);

  // -------------------------------------------------------------
  // 1. Initialize Candlestick & Volume Chart ONCE (Prevents Canvas Recreation)
  // -------------------------------------------------------------
  useEffect(() => {
    if (!chartContainerRef.current) return;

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

    const volumeSeries = chart.addSeries(HistogramSeries, {
      color: '#26a69a',
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
    });

    chart.priceScale('volume').applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });

    chartApiRef.current = chart;
    setChartInstance(chart);
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;

    // Crosshair move listener for floating OHLC legend
    chart.subscribeCrosshairMove((param) => {
      if (!param || !param.time || !param.seriesData) return;
      const cData = param.seriesData.get(candleSeries) as {
        open: number;
        high: number;
        low: number;
        close: number;
      } | undefined;
      const vData = param.seriesData.get(volumeSeries) as { value: number } | undefined;

      if (cData) {
        const change = cData.close - cData.open;
        const changePct = cData.open !== 0 ? (change / cData.open) * 100 : 0;
        setLegendData({
          open: cData.open,
          high: cData.high,
          low: cData.low,
          close: cData.close,
          volume: vData?.value || 0,
          change,
          changePct,
        });
      }
    });

    // Lazy load earlier history when user scrolls near left edge
    chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (
        range &&
        range.from < 150 &&
        !loadingMoreRef.current &&
        hasMoreHistoryRef.current &&
        displayCandlesRef.current.length > 0
      ) {
        loadMoreHistoryRef.current?.();
      }
    });

    // Interactive: Click any candle on the chart to set it as the Bot Activation Time (t0)
    chart.subscribeClick((param) => {
      if (!param || !param.time) return;
      const timeSec = typeof param.time === 'number' ? param.time : Number(param.time);
      if (!isNaN(timeSec) && timeSec > 0) {
        const d = new Date(timeSec * 1000);
        setStartDateTime(formatDatetimeLocal(d));
        setActivePreset(null);
      }
    });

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
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      setChartInstance(null);
      markersPluginRef.current = null;
      priceLinesRef.current = [];
      vertLineRef.current = null;
    };
  }, []);

  // -------------------------------------------------------------
  // 2. Update Candles, Volume, Grid Lines, Vertical Line & Trade Markers
  // -------------------------------------------------------------
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const volumeSeries = volumeSeriesRef.current;
    const chart = chartApiRef.current;
    if (!candleSeries || !volumeSeries || !chart || displayCandles.length === 0) return;

    // A. Update Candlestick Data & Volume in 60fps canvas (Instant, no DOM recreation)
    candleSeries.setData(
      displayCandles.map((c) => ({
        time: c.time as any,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );

    volumeSeries.setData(
      displayCandles.map((c) => ({
        time: c.time as any,
        value: c.volume,
        color: c.close >= c.open ? 'rgba(8, 153, 129, 0.45)' : 'rgba(242, 54, 69, 0.45)',
      }))
    );

    // Initial legend from latest bar
    const last = displayCandles[displayCandles.length - 1];
    if (last) {
      const change = last.close - last.open;
      const changePct = last.open !== 0 ? (change / last.open) * 100 : 0;
      setLegendData({
        open: last.open,
        high: last.high,
        low: last.low,
        close: last.close,
        volume: last.volume,
        change,
        changePct,
      });
    }

    // B. Refresh Horizontal Grid Price Lines
    priceLinesRef.current.forEach((pl) => {
      try {
        candleSeries.removePriceLine(pl);
      } catch (e) {}
    });
    priceLinesRef.current = [];

    if (result && result.grid_prices) {
      result.grid_prices.forEach((price, idx) => {
        const pl = candleSeries.createPriceLine({
          price,
          color: 'rgba(0, 188, 212, 0.45)',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `G${idx + 1}`,
        });
        priceLinesRef.current.push(pl);
      });
    }

    // C. Attach Vertical Activation Dashed Line (t0) with P0 Price Badge
    if (vertLineRef.current) {
      try {
        candleSeries.detachPrimitive(vertLineRef.current);
      } catch (e) {}
      vertLineRef.current = null;
    }

    if (startDateTime) {
      const t0Sec = Math.floor(new Date(toIsoString(startDateTime) || startDateTime).getTime() / 1000);
      try {
        const hasStartPrice = result && result.summary && result.summary.start_price > 0;
        const badgeText = hasStartPrice
          ? `INICIO BOT (P₀: $${formatPrice(result.summary.start_price)})`
          : 'ACTIVACIÓN BOT (t₀)';

        const vertLine = new VerticalLine(t0Sec as any, {
          color: '#38bdf8',
          width: 2,
          lineStyle: LineStyle.Dashed,
          showLabel: false,
          snap: 'nearest',
          badge: {
            text: badgeText,
            color: '#ffffff',
            backgroundColor: '#2962ff',
            borderWidth: 1,
            borderColor: '#38bdf8',
            borderRadius: 4,
            font: 'bold 11px Inter, sans-serif',
            padding: 4,
            margin: 6,
            verticalAlign: 'top',
            horizontalAlign: 'right',
          },
        });
        candleSeries.attachPrimitive(vertLine);
        vertLineRef.current = vertLine;
      } catch (lineErr) {
        console.warn('Error attaching vertical activation line:', lineErr);
      }
    }

    // D. Trade Execution Markers
    if (result && result.trades && result.trades.length > 0) {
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
          return bestIdx !== -1 ? candleTimes[bestIdx] : null;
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
              labelText = count > 1
                ? `${g.type.toUpperCase()} x${count} ~$${formatPrice(avgPrice)}`
                : `${g.type === 'buy' ? 'B' : 'S'} $${formatPrice(avgPrice)}`;
            } else if (tradeLabelMode === 'count') {
              if (count > 1) labelText = `x${count}`;
            }

            return {
              time: g.time as any,
              position: isBuy ? ('belowBar' as const) : ('aboveBar' as const),
              color: isBuy ? '#089981' : '#f23645',
              shape: isBuy ? ('arrowUp' as const) : ('arrowDown' as const),
              text: labelText,
            };
          });

        if (!markersPluginRef.current) {
          markersPluginRef.current = createSeriesMarkers(candleSeries);
        }
        markersPluginRef.current.setMarkers(markers);
      } catch (markerErr) {
        console.warn('Error applying series markers:', markerErr);
      }
    } else if (markersPluginRef.current) {
      markersPluginRef.current.setMarkers([]);
    }

    // E. Smart Viewport: Center around t0 only on fresh run/timeframe changes
    const currentResultKey = result
      ? `${result.summary.start_price}_${result.summary.end_price}_${result.trades.length}_${visualTimeframe}`
      : `none_${visualTimeframe}`;

    if (currentResultKey !== lastResultKeyRef.current) {
      lastResultKeyRef.current = currentResultKey;
      if (startDateTime) {
        const t0Sec = Math.floor(new Date(toIsoString(startDateTime) || startDateTime).getTime() / 1000);
        const t0Idx = displayCandles.findIndex((c) => c.time >= t0Sec);
        if (t0Idx !== -1) {
          chart.timeScale().setVisibleLogicalRange({
            from: Math.max(0, t0Idx - 30), // Show 30 bars of history before t0
            to: Math.min(displayCandles.length + 8, t0Idx + 120),
          });
        } else {
          chart.timeScale().fitContent();
        }
      } else {
        const defaultBarCount = 120;
        chart.timeScale().setVisibleLogicalRange({
          from: Math.max(0, displayCandles.length - defaultBarCount),
          to: displayCandles.length + 8,
        });
      }
    }
  }, [displayCandles, result, tradeLabelMode, visualTimeframe, startDateTime]);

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
                <option value="binance">Binance</option>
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
              ✓ <strong style={{ color: '#ecfdf5' }}>Grano 1m:</strong> Histórico continuo (3.4M de velas) + Sincronización en vivo con el exchange.
            </div>
          )}

          {/* Bot Activation Point (t0) */}
          <div className="grid-form-group">
            <div className="grid-form-label">
              <span>Activación del Bot (t₀)</span>
              {result?.summary?.start_price && (
                <span
                  style={{
                    fontSize: '11px',
                    color: '#38bdf8',
                    fontWeight: 700,
                  }}
                  title="Precio de apertura P0 de la primera vela analizada"
                >
                  P₀: ${formatPrice(result.summary.start_price)}
                </span>
              )}
            </div>
            <input
              type="datetime-local"
              value={startDateTime}
              onChange={(e) => {
                setStartDateTime(e.target.value);
                setActivePreset(null);
              }}
              className="grid-input"
              style={{ fontWeight: 600 }}
              title="Fecha y hora UTC exacta donde el bot se activa y toma su precio de entrada P0"
            />
            <span
              style={{
                fontSize: '10px',
                color: 'var(--text-muted, #787b86)',
                marginTop: '3px',
                display: 'block',
                lineHeight: '1.3',
              }}
            >
              💡 <span style={{ color: '#9aa0b0' }}>Haz clic en cualquier vela del gráfico</span> para fijar el inicio.
            </span>
          </div>

          {/* Quick Activation Presets */}
          <div className="grid-form-group">
            <div className="grid-form-label">
              <span>Arranque Rápido</span>
              <span style={{ fontSize: '9.5px', color: '#10b981', fontWeight: 600 }}>Hasta Hoy</span>
            </div>
            <div className="grid-preset-btn-row">
              <button
                type="button"
                onClick={() => applyDatePreset(7)}
                className={`grid-preset-btn ${activePreset === 7 ? 'active' : ''}`}
                title="Arrancar hace 7 días y evaluar hasta hoy"
              >
                7D
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset(30)}
                className={`grid-preset-btn ${activePreset === 30 ? 'active' : ''}`}
                title="Arrancar hace 30 días y evaluar hasta hoy"
              >
                30D
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset(90)}
                className={`grid-preset-btn ${activePreset === 90 ? 'active' : ''}`}
                title="Arrancar hace 90 días y evaluar hasta hoy"
              >
                90D
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset(180)}
                className={`grid-preset-btn ${activePreset === 180 ? 'active' : ''}`}
                title="Arrancar hace 180 días y evaluar hasta hoy"
              >
                180D
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset(365)}
                className={`grid-preset-btn highlight ${activePreset === 365 ? 'active' : ''}`}
                title="Arrancar hace 1 año y evaluar hasta hoy"
              >
                1A
              </button>
            </div>
          </div>

          {/* Evaluation Horizon */}
          <div className="grid-form-group">
            <div className="grid-form-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Horizonte de Evaluación</span>
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  fontSize: '10.5px',
                  color: evaluateUntilNow ? '#38bdf8' : 'var(--text-muted, #787b86)',
                  cursor: 'pointer',
                  fontWeight: evaluateUntilNow ? 600 : 400,
                }}
              >
                <input
                  type="checkbox"
                  checked={evaluateUntilNow}
                  onChange={(e) => {
                    setEvaluateUntilNow(e.target.checked);
                    if (e.target.checked) setActivePreset(null);
                  }}
                  style={{ accentColor: '#2962ff', cursor: 'pointer' }}
                />
                <span>Hasta la actualidad</span>
              </label>
            </div>
            {!evaluateUntilNow && (
              <div style={{ marginTop: '4px' }}>
                <span style={{ fontSize: '10px', color: 'var(--text-muted, #787b86)', display: 'block', marginBottom: '2px' }}>
                  Fecha y Hora Fin (Corte):
                </span>
                <input
                  type="datetime-local"
                  value={endDateTime}
                  onChange={(e) => {
                    setEndDateTime(e.target.value);
                    setActivePreset(null);
                  }}
                  className="grid-input"
                />
              </div>
            )}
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

            {viewMode === 'chart' && (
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

                {result && result.trades.length > 0 && (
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

          {/* Tab 1: Candlestick & Volume Chart with Grid Lines, Vertical Line & Trade Markers */}
          <div
            className="grid-chart-container"
            style={{ display: viewMode === 'chart' ? 'block' : 'none' }}
          >
            {/* Floating TradingView-style Legend with OHLC + Volume */}
            <div
              className="chart-legend"
              style={{
                position: 'absolute',
                top: 10,
                left: 14,
                zIndex: 10,
                pointerEvents: 'none',
              }}
            >
              <div className="legend-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span className="legend-symbol" style={{ fontWeight: 700, fontSize: '13px', color: '#ffffff' }}>
                  {symbol}
                </span>
                <span className="legend-desc" style={{ color: '#787b86', fontSize: '11px' }}>
                  {visualTimeframe === 'D' ? '1D' : `${visualTimeframe}m`} • {exchange.toUpperCase()}
                </span>
                {result && (
                  <span
                    className="grid-badge-init"
                    style={{ fontSize: '10px', padding: '1px 6px', pointerEvents: 'auto' }}
                  >
                    Grilla {gridType} ({result.grid_prices.length} niveles)
                  </span>
                )}
              </div>

              {legendData && (
                <div className="legend-ohlc" style={{ marginTop: '3px', fontSize: '11.5px', gap: '10px' }}>
                  <span className="ohlc-item">
                    O: <span className="ohlc-val">{formatPrice(legendData.open)}</span>
                  </span>
                  <span className="ohlc-item">
                    H: <span className="ohlc-val">{formatPrice(legendData.high)}</span>
                  </span>
                  <span className="ohlc-item">
                    L: <span className="ohlc-val">{formatPrice(legendData.low)}</span>
                  </span>
                  <span className="ohlc-item">
                    C:{' '}
                    <span className={`ohlc-val ${legendData.change >= 0 ? 'price-up' : 'price-down'}`}>
                      {formatPrice(legendData.close)}
                    </span>
                  </span>
                  <span className={`ohlc-change ${legendData.change >= 0 ? 'price-up' : 'price-down'}`}>
                    {legendData.change >= 0 ? '+' : ''}
                    {formatPrice(legendData.change)} ({legendData.changePct.toFixed(2)}%)
                  </span>
                  <span className="ohlc-item ohlc-vol">
                    Vol: <span className="ohlc-val">{formatCompactVolume(legendData.volume)}</span>
                  </span>
                </div>
              )}
            </div>

            {/* Backward Pagination Loading Indicator */}
            {loadingMore && (
              <div
                style={{
                  position: 'absolute',
                  top: 54,
                  left: 14,
                  zIndex: 20,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '4px 10px',
                  borderRadius: '4px',
                  backgroundColor: 'rgba(30, 34, 48, 0.92)',
                  border: '1px solid #2d3244',
                  fontSize: '11px',
                  color: '#38bdf8',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
                  backdropFilter: 'blur(4px)',
                }}
              >
                <div
                  style={{
                    width: '6px',
                    height: '6px',
                    borderRadius: '50%',
                    backgroundColor: '#38bdf8',
                  }}
                />
                <span>Cargando velas anteriores...</span>
              </div>
            )}

            {/* Initial Loading Overlay */}
            {displayLoading && displayCandles.length === 0 && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: 'rgba(19, 23, 34, 0.65)',
                  zIndex: 15,
                  backdropFilter: 'blur(2px)',
                }}
              >
                <div style={{ color: '#38bdf8', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <RotateCcw size={16} className="animate-spin" />
                  <span>Cargando gráfico de velas...</span>
                </div>
              </div>
            )}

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

          {/* Tab 3: Audit Trades Table (Paginated DataViewer Style) */}
          {viewMode === 'trades' && (
            <div className="grid-trades-container">
              {result && result.trades.length > 0 ? (
                <>
                  {/* Top Pagination & Filter Bar */}
                  <div className="grid-trades-toolbar">
                    {/* Filter Group */}
                    <div className="grid-trades-filter-group">
                      <span className="grid-trades-filter-label">
                        <Filter size={12} />
                        <span>Filtrar:</span>
                      </span>
                      {[
                        { id: 'all', label: `Todas (${result.trades.length})` },
                        {
                          id: 'buy',
                          label: `BUY (${result.trades.filter((t) => t.trade_type === 'buy' && t.grid_level !== 0).length})`,
                        },
                        {
                          id: 'sell',
                          label: `SELL (${result.trades.filter((t) => t.trade_type === 'sell').length})`,
                        },
                        {
                          id: 'init',
                          label: `Inicial (${result.trades.filter((t) => t.grid_level === 0).length})`,
                        },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          className={`grid-trades-filter-btn ${tradeFilter === f.id ? 'active' : ''}`}
                          onClick={() => handleTradeFilterChange(f.id as any)}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    {/* Page Size Selector */}
                    <div className="grid-trades-pagesize-group">
                      <span className="grid-trades-filter-label">Filas:</span>
                      {[10, 25, 50, 100].map((size) => (
                        <button
                          key={size}
                          type="button"
                          className={`grid-trades-pagesize-btn ${pageSize === size ? 'active' : ''}`}
                          onClick={() => handlePageSizeChange(size)}
                        >
                          {size}
                        </button>
                      ))}
                    </div>

                    {/* Page Range Info & Navigation Controls */}
                    <div className="grid-trades-nav-group">
                      <span className="grid-trades-nav-info">
                        Mostrando{' '}
                        <strong>
                          {filteredTrades.length === 0 ? 0 : (validPage - 1) * pageSize + 1} -{' '}
                          {Math.min(validPage * pageSize, filteredTrades.length)}
                        </strong>{' '}
                        de <strong>{filteredTrades.length.toLocaleString()}</strong>
                      </span>

                      <div className="grid-pagination-controls">
                        <button
                          type="button"
                          className="grid-pagination-btn"
                          disabled={validPage <= 1}
                          onClick={() => setCurrentPage(1)}
                          title="Primera página"
                        >
                          <ChevronsLeft size={14} />
                        </button>
                        <button
                          type="button"
                          className="grid-pagination-btn"
                          disabled={validPage <= 1}
                          onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                          title="Página anterior"
                        >
                          <ChevronLeft size={14} />
                        </button>

                        <div className="grid-pagination-page-indicator">
                          <span>Página</span>
                          <input
                            type="number"
                            min={1}
                            max={totalPages}
                            value={validPage}
                            onChange={(e) => {
                              const v = parseInt(e.target.value, 10);
                              if (!isNaN(v) && v >= 1 && v <= totalPages) {
                                setCurrentPage(v);
                              }
                            }}
                            className="grid-pagination-input"
                          />
                          <span>de {totalPages}</span>
                        </div>

                        <button
                          type="button"
                          className="grid-pagination-btn"
                          disabled={validPage >= totalPages}
                          onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                          title="Página siguiente"
                        >
                          <ChevronRight size={14} />
                        </button>
                        <button
                          type="button"
                          className="grid-pagination-btn"
                          disabled={validPage >= totalPages}
                          onClick={() => setCurrentPage(totalPages)}
                          title="Última página"
                        >
                          <ChevronsRight size={14} />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Table Wrapper with Sticky Header */}
                  <div className="grid-trades-table-wrap">
                    <table className="grid-trades-table">
                      <thead>
                        <tr>
                          <th style={{ width: '45px' }}>#</th>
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
                        {visibleTrades.map((t, idx) => {
                          const globalIdx = (validPage - 1) * pageSize + idx + 1;
                          return (
                            <tr key={`${globalIdx}_${t.time}`}>
                              <td style={{ color: 'var(--text-muted, #787b86)', fontSize: '10.5px' }}>
                                {globalIdx}
                              </td>
                              <td style={{ color: 'var(--text-muted, #787b86)' }}>
                                {t.timestamp_iso.replace('T', ' ').replace('Z', '')}
                              </td>
                              <td>
                                <span
                                  className={
                                    t.grid_level === 0
                                      ? 'grid-badge-init'
                                      : t.trade_type === 'buy'
                                      ? 'grid-badge-buy'
                                      : 'grid-badge-sell'
                                  }
                                >
                                  {t.grid_level === 0 ? 'COMPRA INICIAL' : t.trade_type.toUpperCase()}
                                </span>
                              </td>
                              <td style={{ color: t.grid_level === 0 ? '#38bdf8' : 'var(--text-muted, #787b86)', fontWeight: t.grid_level === 0 ? 600 : 400 }}>
                                {t.grid_level === 0 ? 'MERCADO' : `G${t.grid_level}`}
                              </td>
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
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Bottom Pagination Footer */}
                  <div className="grid-trades-footer">
                    <span className="grid-trades-nav-info">
                      Mostrando{' '}
                      <strong>
                        {filteredTrades.length === 0 ? 0 : (validPage - 1) * pageSize + 1} -{' '}
                        {Math.min(validPage * pageSize, filteredTrades.length)}
                      </strong>{' '}
                      de <strong>{filteredTrades.length.toLocaleString()}</strong> órdenes
                    </span>

                    <div className="grid-pagination-controls">
                      <button
                        type="button"
                        className="grid-pagination-btn"
                        disabled={validPage <= 1}
                        onClick={() => setCurrentPage(1)}
                        title="Primera página"
                      >
                        <ChevronsLeft size={14} />
                      </button>
                      <button
                        type="button"
                        className="grid-pagination-btn"
                        disabled={validPage <= 1}
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        title="Página anterior"
                      >
                        <ChevronLeft size={14} />
                      </button>

                      <div className="grid-pagination-page-indicator">
                        <span>Página</span>
                        <input
                          type="number"
                          min={1}
                          max={totalPages}
                          value={validPage}
                          onChange={(e) => {
                            const v = parseInt(e.target.value, 10);
                            if (!isNaN(v) && v >= 1 && v <= totalPages) {
                              setCurrentPage(v);
                            }
                          }}
                          className="grid-pagination-input"
                        />
                        <span>de {totalPages}</span>
                      </div>

                      <button
                        type="button"
                        className="grid-pagination-btn"
                        disabled={validPage >= totalPages}
                        onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                        title="Página siguiente"
                      >
                        <ChevronRight size={14} />
                      </button>
                      <button
                        type="button"
                        className="grid-pagination-btn"
                        disabled={validPage >= totalPages}
                        onClick={() => setCurrentPage(totalPages)}
                        title="Última página"
                      >
                        <ChevronsRight size={14} />
                      </button>
                    </div>
                  </div>
                </>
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
