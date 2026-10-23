import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  createSeriesMarkers,
  ColorType,
  CrosshairMode,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
} from 'lightweight-charts';
import { VerticalLine } from '@tradingview/lwc-plugin-vertical-line';
import { RotateCcw, Clock, Tag } from 'lucide-react';
import type { GridBacktestResponse, KlinePoint } from '../../../types';
import type { TradeLabelMode } from '../types';
import { formatPrice, formatCompactVolume } from '../../../utils/formatters';
import { fetchKlines } from '../../../services/api';
import { TradingViewControls } from '../../chart/TradingViewControls';
import { formatDatetimeLocal, toIsoString } from '../types';

interface GridCandleChartProps {
  symbol: string;
  exchange: string;
  visualTimeframe: string;
  setVisualTimeframe: (tf: string) => void;
  interval: string;
  startDateTime: string;
  setStartDateTime: (dt: string) => void;
  endDateTime: string;
  evaluateUntilNow: boolean;
  result: GridBacktestResponse | null;
  tradeLabelMode: TradeLabelMode;
  setTradeLabelMode: (mode: TradeLabelMode) => void;
  onClearPreset: () => void;
}

export const GridCandleChart: React.FC<GridCandleChartProps> = ({
  symbol,
  exchange,
  visualTimeframe,
  setVisualTimeframe,
  interval,
  startDateTime,
  setStartDateTime,
  endDateTime,
  evaluateUntilNow,
  result,
  tradeLabelMode,
  setTradeLabelMode,
  onClearPreset,
}) => {
  // Candlestick & Volume Data State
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

  // Floating OHLC Legend State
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

  // Chart References
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartApiRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const markersPluginRef = useRef<any>(null);
  const priceLinesRef = useRef<any[]>([]);
  const vertLineRef = useRef<any>(null);
  const loadMoreHistoryRef = useRef<(() => void) | null>(null);

  const [chartInstance, setChartInstance] = useState<IChartApi | null>(null);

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
  // 1. Initialize Candlestick & Volume Chart ONCE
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
        onClearPreset();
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

    // A. Update Candlestick Data & Volume in 60fps canvas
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
            from: Math.max(0, t0Idx - 30),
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

  return (
    <>
      {/* Visual Timeframe & Trades Label Mode Toolbar */}
      <div className="grid-chart-toolbar">
        {/* Timeframe Buttons */}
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

        {/* Calculation Resolution Badge */}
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
              { value: 'count', label: 'xN', title: 'Solo Conteo: muestra cantidad de órdenes por vela' },
              { value: 'prices', label: '$', title: 'Con Precios: muestra cantidad y precio promedio' },
              { value: 'none', label: '—', title: 'Solo Flechas: minimalista sin texto' },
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

      {/* Candlestick & Volume Chart Container */}
      <div className="grid-chart-container" style={{ display: 'block' }}>
        {/* Floating Legend with OHLC + Volume */}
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
                Grilla {result.summary ? 'Aritmética' : ''} ({result.grid_prices.length} niveles)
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
            <div style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#38bdf8' }} />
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
    </>
  );
};
