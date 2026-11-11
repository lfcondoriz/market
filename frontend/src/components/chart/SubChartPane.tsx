import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  createChart,
  createSeriesMarkers,
  AreaSeries,
  ColorType,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
} from 'lightweight-charts';
import { X, TrendingUp, Maximize2, Minimize2, Calendar, Clock } from 'lucide-react';
import { useMarket } from '../../context/MarketContext';
import { useBybitWebSocket } from '../../hooks/useBybitWebSocket';
import { isWeekendTimestamp, formatFundingPct, formatDateTime } from '../../utils/formatters';
import { TradingViewControls } from './TradingViewControls';
import type { FundingRatePoint } from '../../types';

interface SubChartPaneProps {
  data: FundingRatePoint[];
  loading: boolean;
}

const DEFAULT_HEIGHT = 190;
const MIN_HEIGHT = 90;

function sanitizeChartData<T extends { time: any }>(data: T[]): T[] {
  if (!data || data.length === 0) return [];
  const map = new Map<number, T>();
  for (const item of data) {
    const t = typeof item.time === 'number' ? item.time : Number(item.time);
    if (!isNaN(t)) {
      map.set(t, item);
    }
  }
  return Array.from(map.entries())
    .sort(([t1], [t2]) => t1 - t2)
    .map(([, item]) => item);
}

export const SubChartPane: React.FC<SubChartPaneProps> = ({ data, loading }) => {
  const {
    activeSymbol,
    toggleSubChart,
    subChartHeight,
    setSubChartHeight,
    activeExchange,
    activeInstrument,
    chartTimezone,
    toggleChartTimezone,
  } = useMarket();
  const isBingX = (activeExchange || activeInstrument?.exchange || '').toLowerCase() === 'bingx' || activeSymbol.includes('-');

  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const areaSeriesRef = useRef<ISeriesApi<'Area'> | null>(null);
  const markersRef = useRef<any>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [highlightWeekends, setHighlightWeekends] = useState(true);
  const prevHeightRef = useRef(subChartHeight);

  // Connect real-time WebSocket for live ticking funding rate
  const { isConnected, liveTicker, countdown } = useBybitWebSocket({
    symbol: activeSymbol,
    enabled: !isBingX,
  });

  // Resize Drag Handling
  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      setIsDragging(true);

      const startY = e.clientY;
      const startHeight = subChartHeight;

      const handleMouseMove = (moveEvent: MouseEvent) => {
        const deltaY = startY - moveEvent.clientY;
        const maxHeight = window.innerHeight * 0.75;
        const newHeight = Math.max(MIN_HEIGHT, Math.min(maxHeight, startHeight + deltaY));
        setSubChartHeight(newHeight);
      };

      const handleMouseUp = () => {
        setIsDragging(false);
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      };

      document.body.style.cursor = 'row-resize';
      document.body.style.userSelect = 'none';
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    },
    [subChartHeight, setSubChartHeight]
  );

  const handleTouchStart = useCallback(
    (e: React.TouchEvent) => {
      const startY = e.touches[0].clientY;
      const startHeight = subChartHeight;

      const handleTouchMove = (moveEvent: TouchEvent) => {
        const deltaY = startY - moveEvent.touches[0].clientY;
        const maxHeight = window.innerHeight * 0.75;
        const newHeight = Math.max(MIN_HEIGHT, Math.min(maxHeight, startHeight + deltaY));
        setSubChartHeight(newHeight);
      };

      const handleTouchEnd = () => {
        window.removeEventListener('touchmove', handleTouchMove);
        window.removeEventListener('touchend', handleTouchEnd);
      };

      window.addEventListener('touchmove', handleTouchMove);
      window.addEventListener('touchend', handleTouchEnd);
    },
    [subChartHeight, setSubChartHeight]
  );

  const handleDoubleClick = () => {
    setSubChartHeight(DEFAULT_HEIGHT);
  };

  const toggleExpand = () => {
    if (isExpanded) {
      setSubChartHeight(prevHeightRef.current || DEFAULT_HEIGHT);
      setIsExpanded(false);
    } else {
      prevHeightRef.current = subChartHeight;
      setSubChartHeight(Math.min(window.innerHeight * 0.5, 360));
      setIsExpanded(true);
    }
  };

  const getTimeScaleOptions = useCallback((tz: 'UTC' | 'ARG') => ({
    borderColor: '#2a2e39',
    timeVisible: true,
    secondsVisible: false,
    tickMarkFormatter: (time: any, tickMarkType: any) => {
      const ts = typeof time === 'number' ? time : (time?.timestamp ?? 0);
      if (!ts) return null;
      if (tz === 'ARG') {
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
  }), []);

  const getLocalizationOptions = useCallback((tz: 'UTC' | 'ARG') => ({
    locale: tz === 'ARG' ? 'es-AR' : 'en-US',
    dateFormat: "dd MMM 'yy",
    timeFormatter: (time: any) => {
      const ts = typeof time === 'number' ? time : (time?.timestamp ?? 0);
      return ts ? formatDateTime(ts, tz) : '';
    },
  }), []);

  // Initialize Chart
  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: '#131722' },
        textColor: '#787b86',
        fontSize: 10,
        fontFamily: "'Inter', sans-serif",
      },
      grid: {
        vertLines: { color: 'rgba(42, 46, 57, 0.25)' },
        horzLines: { color: 'rgba(42, 46, 57, 0.25)' },
      },
      rightPriceScale: {
        borderColor: '#2a2e39',
        scaleMargins: { top: 0.15, bottom: 0.15 },
      },
      localization: getLocalizationOptions(chartTimezone),
      timeScale: getTimeScaleOptions(chartTimezone),
    });

    const areaSeries = chart.addSeries(AreaSeries, {
      topColor: 'rgba(41, 98, 255, 0.25)',
      bottomColor: 'rgba(41, 98, 255, 0.01)',
      lineColor: '#2962ff',
      lineWidth: 2,
      priceFormat: {
        type: 'custom',
        formatter: (val: number) => `${val.toFixed(4)}%`,
      },
    });

    areaSeries.createPriceLine({
      price: 0,
      color: '#64748b',
      lineWidth: 1,
      lineStyle: LineStyle.Solid,
      axisLabelVisible: false,
      title: '',
    });

    markersRef.current = createSeriesMarkers(areaSeries);
    chartRef.current = chart;
    areaSeriesRef.current = areaSeries;

    const resizeObserver = new ResizeObserver((entries) => {
      if (!entries || entries.length === 0) return;
      const { width, height: currentH } = entries[0].contentRect;
      chart.applyOptions({ width, height: currentH });
    });

    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
      chartRef.current = null;
      markersRef.current = null;
    };
  }, [getLocalizationOptions, getTimeScaleOptions]);

  // Update chart timezone when user switches between UTC and ARG
  useEffect(() => {
    if (!chartRef.current) return;
    chartRef.current.applyOptions({
      localization: getLocalizationOptions(chartTimezone),
      timeScale: getTimeScaleOptions(chartTimezone),
    });
  }, [chartTimezone, getLocalizationOptions, getTimeScaleOptions]);

  // Update Data & Weekend Markers matching curve color (#2962ff)
  useEffect(() => {
    const series = areaSeriesRef.current;
    if (!series) return;

    if (!data || data.length === 0) {
      series.setData([]);
      markersRef.current?.setMarkers([]);
      return;
    }

    const areaData = data.map((d) => ({
      time: d.time as any,
      value: d.funding_rate_percentage,
    }));

    series.setData(sanitizeChartData(areaData));

    if (highlightWeekends && markersRef.current) {
      const weekendMarkers = data
        .filter((d) => isWeekendTimestamp(d.time))
        .map((d) => ({
          time: d.time as any,
          position: 'inBar' as const,
          shape: 'circle' as const,
          color: '#2962ff',
          size: 1,
        }));
      markersRef.current.setMarkers(sanitizeChartData(weekendMarkers));
    } else if (markersRef.current) {
      markersRef.current.setMarkers([]);
    }

    chartRef.current?.timeScale().fitContent();
  }, [data, highlightWeekends]);

  // Update live funding point on the chart curve in real time
  useEffect(() => {
    const series = areaSeriesRef.current;
    if (!series || !liveTicker || liveTicker.fundingRatePct === undefined) return;

    let liveTime = liveTicker.nextFundingTimeMs
      ? Math.floor(liveTicker.nextFundingTimeMs / 1000)
      : Math.floor(Date.now() / 1000);

    if (data && data.length > 0) {
      const lastTs = data[data.length - 1].time;
      if (liveTime < lastTs) liveTime = lastTs;
    }

    try {
      series.update({
        time: liveTime as any,
        value: liveTicker.fundingRatePct,
      });
    } catch (e) {
      // Safe catch
    }
  }, [liveTicker, data]);

  const latestRate = data && data.length > 0 ? data[data.length - 1] : null;
  const displayPct = liveTicker?.fundingRatePct ?? latestRate?.funding_rate_percentage ?? 0;
  const intervalMins = activeInstrument?.funding_interval || 480;
  const intervalsPerDay = 1440 / intervalMins;
  const aprEstimate = displayPct * intervalsPerDay * 365;
  const intervalLabel = intervalMins === 60 ? '1h' : intervalMins === 240 ? '4h' : '8h';

  return (
    <div
      className="subpane-container"
      style={{ height: `${subChartHeight}px`, minHeight: `${MIN_HEIGHT}px` }}
    >
      {/* Draggable Splitter Handle */}
      <div
        className={`subpane-resize-handle ${isDragging ? 'active' : ''}`}
        onMouseDown={handleMouseDown}
        onTouchStart={handleTouchStart}
        onDoubleClick={handleDoubleClick}
        title="Arrastra arriba/abajo para cambiar el tamaño (Doble clic para reiniciar)"
      >
        <div className="subpane-resize-handle-grip" />
      </div>

      {/* Subpane Toolbar Header */}
      <div className="subpane-header">
        <div className="subpane-title-group">
          <TrendingUp size={13} color="var(--accent-blue)" />
          <span className="subpane-title">Funding Rate ({activeSymbol})</span>
          <span
            className={`subpane-rate-badge ${displayPct >= 0 ? 'price-up' : 'price-down'}`}
          >
            {formatFundingPct(displayPct)} (Est. APR: {aprEstimate.toFixed(2)}%)
          </span>

          <span
            className="subpane-rate-badge"
            style={{ background: 'rgba(255, 255, 255, 0.06)', color: 'var(--text-secondary)' }}
            title={`Frecuencia de liquidación: cada ${intervalLabel} (${intervalsPerDay} cortes por día)`}
          >
            Ciclo: {intervalLabel}
          </span>

          {isConnected && (
            <span className="live-status-pill" style={{ fontSize: '9px', padding: '1px 6px' }}>
              <span className="live-dot" />
              <span>EN VIVO ({countdown})</span>
            </span>
          )}
        </div>

        <div className="subpane-actions">
          {/* Toggle Timezone Button (ARG vs UTC) */}
          <button
            className={`subpane-pill-btn ${chartTimezone === 'ARG' ? 'active' : ''}`}
            onClick={toggleChartTimezone}
            title="Alternar zona horaria de los gráficos entre Hora Argentina (UTC-3) y UTC"
          >
            <Clock size={12} />
            <span>{chartTimezone === 'ARG' ? '🇦🇷 Hora ARG (UTC-3)' : '🌐 Hora UTC'}</span>
          </button>

          {/* Toggle Weekend Dot Markers */}
          <button
            className={`subpane-pill-btn ${highlightWeekends ? 'active' : ''}`}
            onClick={() => setHighlightWeekends((prev) => !prev)}
            title="Diferenciar tasas de fines de semana con puntos discretos (Sábado y Domingo)"
          >
            <Calendar size={12} />
            <span>Marcadores Fin de Semana (●)</span>
          </button>

          <button
            className="subpane-btn"
            onClick={toggleExpand}
            title={isExpanded ? 'Restaurar tamaño' : 'Maximizar panel'}
          >
            {isExpanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>

          <button className="subpane-btn" onClick={toggleSubChart} title="Cerrar subpanel">
            <X size={14} />
          </button>
        </div>
      </div>

      {loading && (
        <div className="chart-loading-overlay">
          <div className="spinner" />
        </div>
      )}

      <div ref={containerRef} className="subpane-canvas" />

      {/* TradingView Floating Controls */}
      <TradingViewControls chart={chartRef.current} position="bottom-center" />
    </div>
  );
};
