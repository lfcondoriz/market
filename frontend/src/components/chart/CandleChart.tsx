import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  CandlestickSeries,
  HistogramSeries,
  type ISeriesApi,
  type LogicalRange,
} from 'lightweight-charts';
import { AlertCircle, Radio } from 'lucide-react';
import { useLightweightChart } from '../../hooks/useLightweightChart';
import { useMarket } from '../../context/MarketContext';
import { useBybitWebSocket } from '../../hooks/useBybitWebSocket';
import { TradingViewControls } from './TradingViewControls';
import {
  formatPrice,
  formatCompactVolume,
  formatFundingPct,
  formatDateTime,
} from '../../utils/formatters';
import type { KlinePoint } from '../../types';

interface CandleChartProps {
  data: KlinePoint[];
  loading: boolean;
  loadingMore?: boolean;
  hasMoreHistory?: boolean;
  onLogicalRangeChange?: (range: LogicalRange | null) => void;
  onLoadMore?: () => void;
}

export const CandleChart: React.FC<CandleChartProps> = ({
  data,
  loading,
  loadingMore = false,
  hasMoreHistory = true,
  onLogicalRangeChange,
  onLoadMore,
}) => {
  const {
    activeSymbol,
    category,
    timeframe,
    setActiveSymbol,
    activeExchange,
    activeInstrument,
    loadWatchlistToCompare,
    chartTimezone,
  } = useMarket();
  const isBingX = (activeExchange || activeInstrument?.exchange || '').toLowerCase() === 'bingx' || activeSymbol.includes('-');
  const exchangeLabel = isBingX ? 'BingX' : 'Bybit';
  const [isDragOver, setIsDragOver] = useState(false);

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

  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const prevDataLengthRef = useRef(0);
  const prevSymbolRef = useRef(activeSymbol);
  const prevTimeframeRef = useRef(timeframe);
  const hasInitializedViewRef = useRef(false);

  const onLoadMoreRef = useRef(onLoadMore);
  onLoadMoreRef.current = onLoadMore;
  const loadingRef = useRef(loading);
  loadingRef.current = loading;
  const loadingMoreRef = useRef(loadingMore);
  loadingMoreRef.current = loadingMore;
  const hasMoreHistoryRef = useRef(hasMoreHistory);
  hasMoreHistoryRef.current = hasMoreHistory;

  const handleLogicalRange = useCallback(
    (range: LogicalRange | null) => {
      onLogicalRangeChange?.(range);
      // Pre-fetch earlier candles when user approaches the left edge of loaded data (within 150 bars)
      if (
        range &&
        range.from < 150 &&
        onLoadMoreRef.current &&
        hasMoreHistoryRef.current &&
        !loadingRef.current &&
        !loadingMoreRef.current
      ) {
        onLoadMoreRef.current();
      }
    },
    [onLogicalRangeChange]
  );

  const { containerRef, chartRef, isReady } = useLightweightChart({
    customOptions: {
      rightPriceScale: {
        borderColor: '#2a2e39',
        scaleMargins: { top: 0.1, bottom: 0.2 },
        autoScale: true,
      },
      timeScale: {
        borderColor: '#2a2e39',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 8,
        minBarSpacing: 0.3,
      },
    },
    onLogicalRangeChange: handleLogicalRange,
  });

  // Handle Real-Time Kline Ticks from Bybit WebSocket
  const handleKlineTick = useCallback((point: KlinePoint) => {
    if (!candleSeriesRef.current || !volumeSeriesRef.current) return;

    candleSeriesRef.current.update({
      time: point.time as any,
      open: point.open,
      high: point.high,
      low: point.low,
      close: point.close,
    });

    volumeSeriesRef.current.update({
      time: point.time as any,
      value: point.volume,
      color: point.close >= point.open ? 'rgba(8, 153, 129, 0.45)' : 'rgba(242, 54, 69, 0.45)',
    });

    setLegendData((prev) => {
      const o = prev?.open ?? point.open;
      const change = point.close - o;
      const changePct = o !== 0 ? (change / o) * 100 : 0;
      return {
        open: o,
        high: Math.max(prev?.high ?? point.high, point.high),
        low: Math.min(prev?.low ?? point.low, point.low),
        close: point.close,
        volume: point.volume,
        change,
        changePct,
      };
    });
  }, []);

  // Connect Real-Time Bybit WebSocket Stream
  const { isConnected, liveTicker, countdown } = useBybitWebSocket({
    symbol: activeSymbol,
    category,
    timeframe,
    enabled: !isBingX,
    onKlineUpdate: handleKlineTick,
  });

  // Attach Candlestick & Volume series when chart is ready
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !isReady) return;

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

    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;

    // Crosshair move handler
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

    return () => {
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
    };
  }, [isReady]);

  // Update chart timezone when user switches between UTC and ARG
  useEffect(() => {
    if (!chartRef.current) return;
    chartRef.current.applyOptions({
      localization: {
        locale: chartTimezone === 'ARG' ? 'es-AR' : 'en-US',
        dateFormat: "dd MMM 'yy",
        timeFormatter: (time: any) => {
          const ts = typeof time === 'number' ? time : (time?.timestamp ?? 0);
          return ts ? formatDateTime(ts, chartTimezone) : '';
        },
      },
      timeScale: {
        tickMarkFormatter: (time: any, tickMarkType: any) => {
          const ts = typeof time === 'number' ? time : (time?.timestamp ?? 0);
          if (!ts) return null;
          if (chartTimezone === 'ARG') {
            const argDate = new Date((ts - 3 * 3600) * 1000);
            const hh = argDate.getUTCHours().toString().padStart(2, '0');
            const mm = argDate.getUTCMinutes().toString().padStart(2, '0');
            const dd = argDate.getUTCDate().toString().padStart(2, '0');
            const mon = (argDate.getUTCMonth() + 1).toString().padStart(2, '0');
            if (tickMarkType >= 3) return `${hh}:${mm}`;
            return `${dd}/${mon}`;
          }
          return null;
        },
      },
    });
  }, [chartTimezone]);

  // Update Data
  useEffect(() => {
    if (!candleSeriesRef.current || !volumeSeriesRef.current) return;

    if (!data || data.length === 0) {
      candleSeriesRef.current.setData([]);
      volumeSeriesRef.current.setData([]);
      setLegendData(null);
      prevDataLengthRef.current = 0;
      return;
    }

    const isSymbolOrTfChange =
      prevSymbolRef.current !== activeSymbol ||
      prevTimeframeRef.current !== timeframe;

    prevSymbolRef.current = activeSymbol;
    prevTimeframeRef.current = timeframe;

    const formattedCandles = data.map((d) => ({
      time: d.time as any,
      open: d.open,
      high: d.high,
      low: d.low,
      close: d.close,
    }));

    const formattedVolume = data.map((d) => ({
      time: d.time as any,
      value: d.volume,
      color: d.close >= d.open ? 'rgba(8, 153, 129, 0.45)' : 'rgba(242, 54, 69, 0.45)',
    }));

    const currentRange = chartRef.current?.timeScale().getVisibleLogicalRange();
    const prependedCount = data.length - prevDataLengthRef.current;

    candleSeriesRef.current.setData(formattedCandles);
    volumeSeriesRef.current.setData(formattedVolume);
    prevDataLengthRef.current = data.length;

    const last = data[data.length - 1];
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

    if (isSymbolOrTfChange || !hasInitializedViewRef.current) {
      hasInitializedViewRef.current = true;
      // Focus on the most recent ~120 bars with right-side breathing room (TradingView standard)
      const defaultBarCount = 120;
      chartRef.current?.timeScale().setVisibleLogicalRange({
        from: Math.max(0, data.length - defaultBarCount),
        to: data.length + 8,
      });
    } else if (prependedCount > 0 && currentRange) {
      // Retain exact viewport position when loading older historical candles
      chartRef.current?.timeScale().setVisibleLogicalRange({
        from: currentRange.from + prependedCount,
        to: currentRange.to + prependedCount,
      });
    }
  }, [data, activeSymbol, timeframe]);

  // Drag and Drop Handling
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);

    // 1. Check if an entire watchlist was dropped
    const droppedWlId = e.dataTransfer.getData('application/market-watchlist-id');
    if (droppedWlId) {
      loadWatchlistToCompare(droppedWlId);
      return;
    }

    // 2. Check if a single symbol was dropped
    const droppedSymbol =
      e.dataTransfer.getData('application/market-symbol') ||
      e.dataTransfer.getData('text/plain');
    const droppedExchange =
      e.dataTransfer.getData('application/market-exchange') || undefined;

    if (droppedSymbol) {
      if (droppedSymbol.startsWith('watchlist:')) {
        const id = droppedSymbol.replace('watchlist:', '');
        loadWatchlistToCompare(id);
        return;
      }
      if (droppedSymbol.includes(':') && !droppedExchange) {
        const [s, ex] = droppedSymbol.split(':');
        setActiveSymbol(s.trim(), ex.trim());
      } else {
        setActiveSymbol(droppedSymbol.trim(), droppedExchange);
      }
    }
  };

  return (
    <div
      className={`chart-viewport-container ${isDragOver ? 'drag-over' : ''}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Floating TradingView-style Legend with Live Indicator */}
      <div className="chart-legend">
        <div className="legend-title">
          <span className="legend-symbol">{activeSymbol}</span>
          <span className="legend-desc">{timeframe} • {exchangeLabel}</span>

          {/* Live WebSocket Status Pill */}
          {isConnected && (
            <span className="live-status-pill" title={`Conexión en vivo WebSocket activa con ${exchangeLabel}`}>
              <span className="live-dot" />
              <span>EN VIVO</span>
            </span>
          )}

          {/* Real-Time Live Estimated Funding Rate & Countdown */}
          {liveTicker?.fundingRatePct !== undefined && (
            <span
              className="live-funding-chip"
              title={`Tasa de Funding estimada para el próximo cobro: ${formatFundingPct(
                liveTicker.fundingRatePct
              )} • APR Est: ${(liveTicker.aprEstimate || 0).toFixed(2)}%`}
            >
              <Radio size={11} className="pulse-icon" />
              <span>
                Próximo Funding: {formatFundingPct(liveTicker.fundingRatePct)} ({countdown})
              </span>
            </span>
          )}
        </div>

        {legendData && (
          <div className="legend-ohlc">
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

      {/* Loading Overlay */}
      {loading && (
        <div className="chart-loading-overlay">
          <div className="spinner" />
        </div>
      )}

      {/* Drag & Drop Visual Indicator */}
      {isDragOver && (
        <div className="chart-drop-overlay">
          <div className="drop-indicator-badge">Soltar para abrir {activeSymbol}</div>
        </div>
      )}

      {/* Empty Data Banner */}
      {!loading && (!data || data.length === 0) && (
        <div className="empty-chart-banner">
          <AlertCircle size={36} color="var(--accent-amber)" />
          <div className="empty-chart-title">
            No hay velas almacenadas para {activeSymbol} (Intervalo: {timeframe})
          </div>
          <div className="empty-chart-subtitle">
            Para sincronizar este activo en tu base de datos local, ejecuta:
          </div>
          <code className="empty-chart-command">
            uv run market klines --category {category} --symbol {activeSymbol} --interval {timeframe}
          </code>
        </div>
      )}

      {/* Backward Pagination Loading Indicator */}
      {loadingMore && (
        <div className="absolute top-12 left-4 z-20 flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#1e2230]/90 border border-[#2d3244] text-[11px] text-sky-300 shadow-md backdrop-blur-sm">
          <div className="w-2 h-2 rounded-full bg-sky-400 animate-ping" />
          <span>Cargando velas anteriores...</span>
        </div>
      )}

      {/* Chart Canvas Mount Point */}
      <div ref={containerRef} className="chart-canvas" />

      {/* TradingView Classic Floating Navigation Controls */}
      <TradingViewControls chart={chartRef.current} position="bottom-center" />
    </div>
  );
};
