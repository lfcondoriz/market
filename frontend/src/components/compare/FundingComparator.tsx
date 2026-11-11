import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  createChart,
  createSeriesMarkers,
  LineSeries,
  ColorType,
  CrosshairMode,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
  type IPriceLine,
} from 'lightweight-charts';
import {
  Plus,
  X,
  LineChart,
  Calendar,
  Eye,
  EyeOff,
  Layers,
  Trash2,
  CheckSquare,
  Square,
  Sparkles,
  Clock,
  Target,
  Zap,
  Radio,
  RotateCcw,
} from 'lucide-react';
import { useMarket } from '../../context/MarketContext';
import { useMultiFundingRates } from '../../hooks/useMultiFundingRates';
import { useBybitMultiTickers } from '../../hooks/useBybitMultiTickers';
import { useBingXMultiTickers } from '../../hooks/useBingXMultiTickers';
import {
  formatFundingPct,
  formatAprPct,
  formatDateTime,
  isWeekendTimestamp,
} from '../../utils/formatters';
import { TradingViewControls } from '../chart/TradingViewControls';
import type { InstrumentItem } from '../../types';

type ScaleMode = 'nominal' | 'apr';
type TimeRangePreset = '7D' | '30D' | '90D' | '180D' | '1Y' | 'ALL';

const TIME_RANGES: { id: TimeRangePreset; label: string; days: number | null }[] = [
  { id: '7D', label: '7D', days: 7 },
  { id: '30D', label: '30D', days: 30 },
  { id: '90D', label: '90D', days: 90 },
  { id: '180D', label: '180D', days: 180 },
  { id: '1Y', label: '1A', days: 365 },
  { id: 'ALL', label: 'Todo', days: null },
];

const getSeriesKey = (s: { symbol: string; exchange?: string }) =>
  `${(s.exchange || 'bybit').toLowerCase()}_${s.symbol.toUpperCase()}`;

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

export const FundingComparator: React.FC = () => {
  const {
    compareItems,
    previousComparison,
    restorePreviousComparison,
    focusedSymbol,
    setFocusedSymbol,
    soloSymbol,
    toggleSoloSymbol,
    addCompareSymbol,
    removeCompareSymbol,
    toggleCompareVisibility,
    setAllCompareVisibility,
    clearCompare,
    filterInstruments,
    instruments,
    loadWatchlistToCompare,
    chartTimezone,
    toggleChartTimezone,
  } = useMarket();

  const instrumentMap = useMemo(() => {
    const map = new Map<string, InstrumentItem>();
    instruments.forEach((i) => {
      const ex = (i.exchange || 'bybit').toLowerCase();
      map.set(`${ex}_${i.symbol.toUpperCase()}`, i);
      if (!map.has(i.symbol.toUpperCase())) {
        map.set(i.symbol.toUpperCase(), i);
      }
    });
    return map;
  }, [instruments]);

  const getIntervalsPerDay = useCallback((symbol: string, exchange?: string): number => {
    const ex = (exchange || 'bybit').toLowerCase();
    const inst = instrumentMap.get(`${ex}_${symbol.toUpperCase()}`) || instrumentMap.get(symbol.toUpperCase());
    const intervalMins = inst?.funding_interval || 480;
    return 1440 / intervalMins;
  }, [instrumentMap]);

  interface FloatingTooltipState {
    x: number;
    y: number;
    symbol: string;
    exchange: string;
    displayName: string;
    color: string;
    ratePct: number;
    aprPct: number;
    time: number;
  }

  // Display & UI state
  const [scaleMode, setScaleMode] = useState<ScaleMode>('nominal');
  const [activeRange, setActiveRange] = useState<TimeRangePreset>('ALL');
  const [searchPicker, setSearchPicker] = useState<string>('');
  const [isPickerOpen, setIsPickerOpen] = useState<boolean>(false);
  const [showWeekendDots, setShowWeekendDots] = useState<boolean>(true);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);

  // Hover Highlight State (#5)
  const [hoveredLegendSymbol, setHoveredLegendSymbol] = useState<string | null>(null);

  // Crosshair synchronized values state (#2)
  const [hoverTimestamp, setHoverTimestamp] = useState<number | null>(null);
  const [hoverValues, setHoverValues] = useState<Map<string, number>>(new Map());

  // Floating Interactive Curve Tooltip State (#2)
  const [floatingTooltip, setFloatingTooltip] = useState<FloatingTooltipState | null>(null);

  // Combined / Basket Average Curve Toggle State
  const [showCombinedCurve, setShowCombinedCurve] = useState<boolean>(() => {
    try {
      return localStorage.getItem('market_show_combined_curve') === 'true';
    } catch (e) {
      return false;
    }
  });

  const toggleCombinedCurve = useCallback(() => {
    setShowCombinedCurve((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('market_show_combined_curve', String(next));
      } catch (e) {}
      return next;
    });
  }, []);

  // Historical data for compared symbols
  const { seriesList, loading } = useMultiFundingRates(compareItems, 'linear');

  const seriesListRef = useRef(seriesList);
  seriesListRef.current = seriesList;
  const scaleModeRef = useRef(scaleMode);
  scaleModeRef.current = scaleMode;
  const instrumentMapRef = useRef(instrumentMap);
  instrumentMapRef.current = instrumentMap;
  const focusedSymbolRef = useRef(focusedSymbol);
  focusedSymbolRef.current = focusedSymbol;

  // Real-Time Multi-Asset WebSockets (Bybit + BingX)
  const bybitSymbols = useMemo(
    () =>
      compareItems
        .filter((i) => i.visible && (i.exchange || 'bybit').toLowerCase() === 'bybit')
        .map((i) => i.symbol),
    [compareItems]
  );
  const bingxSymbols = useMemo(
    () =>
      compareItems
        .filter((i) => i.visible && (i.exchange || '').toLowerCase() === 'bingx')
        .map((i) => i.symbol),
    [compareItems]
  );

  const { isConnected: isBybitConnected, tickerMap: bybitTickerMap, countdown, spreadInfo } = useBybitMultiTickers({
    symbols: bybitSymbols,
    enabled: true,
  });

  const { isConnected: isBingXConnected, tickerMap: bingxTickerMap } = useBingXMultiTickers({
    symbols: bingxSymbols,
    enabled: true,
  });

  const isConnected = isBybitConnected || isBingXConnected;

  // Detect Cross-Exchange Arbitrage Pair
  const arbitragePair = useMemo(() => {
    const visibleSeries = seriesList.filter((s) => s.visible && s.data.length > 0);
    for (const s1 of visibleSeries) {
      const isBingX1 = (s1.exchange || '').toLowerCase() === 'bingx';
      const base1 = s1.symbol.replace('USDT', '').replace('-USDT', '').toUpperCase();
      for (const s2 of visibleSeries) {
        const isBingX2 = (s2.exchange || '').toLowerCase() === 'bingx';
        const base2 = s2.symbol.replace('USDT', '').replace('-USDT', '').toUpperCase();
        if (base1 === base2 && isBingX1 !== isBingX2) {
          const bybitItem = isBingX1 ? s2 : s1;
          const bingxItem = isBingX1 ? s1 : s2;

          const bybitIntervals = getIntervalsPerDay(bybitItem.symbol, 'bybit');
          const bingxIntervals = getIntervalsPerDay(bingxItem.symbol, 'bingx');
          const bybitApr = (bybitTickerMap.get(bybitItem.symbol)?.fundingRatePct ?? bybitItem.latestPct ?? 0) * bybitIntervals * 365;
          const bingxApr = (bingxItem.latestPct ?? 0) * bingxIntervals * 365;

          const spreadApr = Math.abs(bybitApr - bingxApr);
          const higherExchange = bybitApr > bingxApr ? 'Bybit' : 'BingX';
          const lowerExchange = bybitApr > bingxApr ? 'BingX' : 'Bybit';

          return {
            base: base1,
            bybitSymbol: bybitItem.symbol,
            bingxSymbol: bingxItem.symbol,
            bybitApr,
            bingxApr,
            spreadApr,
            higherExchange,
            lowerExchange,
          };
        }
      }
    }
    return null;
  }, [seriesList, bybitTickerMap, bingxTickerMap, getIntervalsPerDay]);

  // Synthetic Combined / Basket Curve calculation (Average across all visible series)
  const combinedSeriesData = useMemo(() => {
    if (!showCombinedCurve || seriesList.length < 2) return null;
    const visibleSeries = seriesList.filter((s) => s.visible && s.data.length > 0);
    if (visibleSeries.length < 2) return null;

    const timeMap = new Map<number, number[]>();
    visibleSeries.forEach((s) => {
      const intervals = getIntervalsPerDay(s.symbol, s.exchange);
      s.data.forEach((d) => {
        const arr = timeMap.get(d.time) || [];
        const val =
          scaleMode === 'apr'
            ? d.funding_rate_percentage * intervals * 365
            : d.funding_rate_percentage;
        arr.push(val);
        timeMap.set(d.time, arr);
      });
    });

    const sortedTimes = Array.from(timeMap.keys()).sort((a, b) => a - b);
    const points = sortedTimes.map((t) => {
      const vals = timeMap.get(t)!;
      const avg = vals.reduce((sum, v) => sum + v, 0) / vals.length;
      return { time: t as any, value: avg };
    });

    const latestVal = points.length > 0 ? points[points.length - 1].value : 0;
    return { points, latestVal };
  }, [showCombinedCurve, seriesList, scaleMode]);

  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const lineSeriesMapRef = useRef<Map<string, ISeriesApi<'Line'>>>(new Map());
  const markersMapRef = useRef<Map<string, any>>(new Map());
  const zeroBaselineRef = useRef<IPriceLine | null>(null);
  const zeroBaselineSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const combinedSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const prevSymbolKeysRef = useRef<string>('');

  // Initialize Multi-Line Chart
  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: '#131722' },
        textColor: '#787b86',
        fontSize: 11,
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
      },
      grid: {
        vertLines: { color: 'rgba(42, 46, 57, 0.4)' },
        horzLines: { color: 'rgba(42, 46, 57, 0.4)' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: '#758696',
          width: 1,
          style: 3,
          labelBackgroundColor: '#2a2e39',
        },
        horzLine: {
          color: '#758696',
          width: 1,
          style: 3,
          labelBackgroundColor: '#2a2e39',
        },
      },
      rightPriceScale: {
        borderColor: '#2a2e39',
        scaleMargins: { top: 0.1, bottom: 0.1 },
        autoScale: true,
      },
      localization: {
        locale: chartTimezone === 'ARG' ? 'es-AR' : 'en-US',
        dateFormat: "dd MMM 'yy",
        timeFormatter: (time: any) => {
          const ts = typeof time === 'number' ? time : (time?.timestamp ?? 0);
          return ts ? formatDateTime(ts, chartTimezone) : '';
        },
      },
      timeScale: {
        borderColor: '#2a2e39',
        timeVisible: true,
        secondsVisible: false,
        minBarSpacing: 0.02,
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

    chartRef.current = chart;

    // Crosshair Hover Synchronization & Floating Curve Tooltip Listener (#2)
    chart.subscribeCrosshairMove((param) => {
      if (!param || !param.time || !param.seriesData || param.point === undefined) {
        setHoverTimestamp(null);
        setHoverValues(new Map());
        setFloatingTooltip(null);
        setHoveredLegendSymbol(null);
        return;
      }

      setHoverTimestamp(param.time as number);
      const newHoverMap = new Map<string, number>();

      let closestKey: string | null = null;
      let minDistance = 25; // 25px vertical proximity threshold to avoid invading chart

      for (const [key, series] of lineSeriesMapRef.current.entries()) {
        const pointData = param.seriesData.get(series) as { value: number } | undefined;
        if (pointData !== undefined && pointData.value !== undefined) {
          newHoverMap.set(key, pointData.value);

          // Calculate vertical distance in screen pixels from cursor Y to this curve's Y point
          try {
            const yCoord = series.priceToCoordinate(pointData.value);
            if (yCoord !== null) {
              const dist = Math.abs(yCoord - param.point.y);
              if (dist < minDistance) {
                minDistance = dist;
                closestKey = key;
              }
            }
          } catch (e) {}
        }
      }

      setHoverValues(newHoverMap);

      if (closestKey && containerRef.current) {
        setHoveredLegendSymbol(closestKey);

        const seriesItem = seriesListRef.current.find((s) => getSeriesKey(s) === closestKey);
        if (seriesItem) {
          const currentScale = scaleModeRef.current;
          const rawVal = newHoverMap.get(closestKey) ?? 0;
          const inst =
            instrumentMapRef.current.get(closestKey) ||
            instrumentMapRef.current.get(seriesItem.symbol.toUpperCase());
          const intervalMins = inst?.funding_interval || 480;
          const intervals = 1440 / intervalMins;
          const ratePct = currentScale === 'apr' ? rawVal / (intervals * 365) : rawVal;
          const aprPct = currentScale === 'apr' ? rawVal : rawVal * intervals * 365;

          const hasCleanDisplayName = Boolean(
            inst?.display_name &&
              (seriesItem.symbol.startsWith('NCSK') ||
                seriesItem.symbol.startsWith('NC') ||
                inst.display_name !== seriesItem.symbol)
          );
          const primarySym =
            hasCleanDisplayName && inst?.display_name
              ? inst.display_name
              : seriesItem.symbol;

          // Boundary clamping for compact micro-card within container
          const containerWidth = containerRef.current.clientWidth;
          const containerHeight = containerRef.current.clientHeight;

          const CARD_WIDTH = 185;
          const CARD_HEIGHT = 38;

          let posX = param.point.x + 12;
          if (posX + CARD_WIDTH > containerWidth) {
            posX = Math.max(8, param.point.x - CARD_WIDTH - 12);
          }

          let posY = param.point.y - CARD_HEIGHT - 8;
          if (posY < 8) {
            posY = param.point.y + 16;
          } else if (posY + CARD_HEIGHT > containerHeight) {
            posY = Math.max(8, containerHeight - CARD_HEIGHT - 8);
          }

          setFloatingTooltip({
            x: posX,
            y: posY,
            symbol: seriesItem.symbol,
            exchange: (seriesItem.exchange || 'Bybit').toUpperCase(),
            displayName: primarySym,
            color: seriesItem.color,
            ratePct,
            aprPct,
            time: param.time as number,
          });
        }
      } else {
        setFloatingTooltip(null);
        setHoveredLegendSymbol(null);
      }
    });

    // Click on curve to lock focus
    chart.subscribeClick((param) => {
      if (!param || !param.point || !param.seriesData) return;
      let closestKey: string | null = null;
      let minDistance = 35; // 35px threshold
      for (const [key, series] of lineSeriesMapRef.current.entries()) {
        const pointData = param.seriesData.get(series) as { value: number } | undefined;
        if (pointData !== undefined && pointData.value !== undefined) {
          try {
            const yCoord = series.priceToCoordinate(pointData.value);
            if (yCoord !== null) {
              const dist = Math.abs(yCoord - param.point.y);
              if (dist < minDistance) {
                minDistance = dist;
                closestKey = key;
              }
            }
          } catch (e) {}
        }
      }
      if (closestKey) {
        const item = seriesListRef.current.find((s) => getSeriesKey(s) === closestKey);
        if (item) {
          const isCurrentlyFocused = focusedSymbolRef.current === item.symbol;
          setFocusedSymbol(isCurrentlyFocused ? null : item.symbol);
        }
      }
    });

    const resizeObserver = new ResizeObserver((entries) => {
      if (!entries || entries.length === 0) return;
      const { width, height } = entries[0].contentRect;
      chart.applyOptions({ width, height });
    });

    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
      chartRef.current = null;
      lineSeriesMapRef.current.clear();
      markersMapRef.current.clear();
      zeroBaselineRef.current = null;
      zeroBaselineSeriesRef.current = null;
      combinedSeriesRef.current = null;
    };
  }, []);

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

  // Update Series when data, scaleMode, or weekend dots change
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const currentMap = lineSeriesMapRef.current;
    const currentMarkersMap = markersMapRef.current;

    // 1. Remove series that are no longer in compareItems
    const activeKeys = new Set(compareItems.map((i) => getSeriesKey(i)));
    for (const [key, series] of currentMap.entries()) {
      if (!activeKeys.has(key)) {
        chart.removeSeries(series);
        currentMap.delete(key);
        currentMarkersMap.delete(key);
      }
    }

    // 2. Add or update series for each item
    seriesList.forEach((item) => {
      const key = getSeriesKey(item);
      let series = currentMap.get(key);
      let markers = currentMarkersMap.get(key);

      if (!series) {
        series = chart.addSeries(LineSeries, {
          color: item.color,
          lineWidth: 2,
          priceFormat: {
            type: 'custom',
            formatter: (val: number) =>
              scaleMode === 'apr' ? `${val.toFixed(2)}% APR` : `${val.toFixed(4)}%`,
          },
        });
        markers = createSeriesMarkers(series);
        currentMap.set(key, series);
        currentMarkersMap.set(key, markers);
      } else {
        series.applyOptions({
          visible: item.visible,
          color: item.color,
          priceFormat: {
            type: 'custom',
            formatter: (val: number) =>
              scaleMode === 'apr' ? `${val.toFixed(2)}% APR` : `${val.toFixed(4)}%`,
          },
        });
      }

      // Convert values based on scaleMode (% nominal vs % APR)
      const intervals = getIntervalsPerDay(item.symbol, item.exchange);
      const formattedData = item.data.map((d) => ({
        time: d.time as any,
        value:
          scaleMode === 'apr'
            ? d.funding_rate_percentage * intervals * 365
            : d.funding_rate_percentage,
      }));

      series.setData(sanitizeChartData(formattedData));

      // Weekend Markers matching curve color with fixed uniform size
      if (item.visible && showWeekendDots && item.data.length > 0 && markers) {
        const weekendMarkers = item.data
          .filter((d) => isWeekendTimestamp(d.time))
          .map((d) => ({
            time: d.time as any,
            position: 'inBar' as const,
            shape: 'circle' as const,
            color: item.color,
            size: 1,
          }));
        markers.setMarkers(sanitizeChartData(weekendMarkers));
      } else if (markers) {
        markers.setMarkers([]);
      }
    });

    // 3. Zero Baseline (0.00%) (#3)
    const activeSeriesList = Array.from(currentMap.values());
    if (activeSeriesList.length > 0) {
      const primarySeries = activeSeriesList[0];
      if (!zeroBaselineRef.current || zeroBaselineSeriesRef.current !== primarySeries) {
        if (zeroBaselineRef.current && zeroBaselineSeriesRef.current) {
          try {
            zeroBaselineSeriesRef.current.removePriceLine(zeroBaselineRef.current);
          } catch {
            // Series might have been disposed already
          }
        }
        zeroBaselineRef.current = primarySeries.createPriceLine({
          price: 0,
          color: '#64748b',
          lineWidth: 1,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: false,
          title: '',
        });
        zeroBaselineSeriesRef.current = primarySeries;
      }
    } else {
      zeroBaselineRef.current = null;
      zeroBaselineSeriesRef.current = null;
    }

    // 4. Combined / Basket Average Curve (#2)
    if (showCombinedCurve && combinedSeriesData && combinedSeriesData.points.length > 0) {
      if (!combinedSeriesRef.current) {
        combinedSeriesRef.current = chart.addSeries(LineSeries, {
          color: '#f59e0b',
          lineWidth: 3,
          lineStyle: LineStyle.Solid,
          priceFormat: {
            type: 'custom',
            formatter: (val: number) =>
              scaleMode === 'apr' ? `${val.toFixed(2)}% APR` : `${val.toFixed(4)}%`,
          },
        });
      } else {
        combinedSeriesRef.current.applyOptions({
          visible: true,
          color: '#f59e0b',
          priceFormat: {
            type: 'custom',
            formatter: (val: number) =>
              scaleMode === 'apr' ? `${val.toFixed(2)}% APR` : `${val.toFixed(4)}%`,
          },
        });
      }
      combinedSeriesRef.current.setData(sanitizeChartData(combinedSeriesData.points));
    } else if (combinedSeriesRef.current) {
      combinedSeriesRef.current.applyOptions({ visible: false });
    }

    // 5. Fit content ONLY when symbol set changes (never on hover or zoom!)
    const currentKeys = compareItems.map((i) => getSeriesKey(i)).sort().join(',');
    const isNewSymbolSet = currentKeys !== prevSymbolKeysRef.current;
    if (isNewSymbolSet && seriesList.some((s) => s.data.length > 0)) {
      prevSymbolKeysRef.current = currentKeys;
      chart.timeScale().fitContent();
    }
  }, [
    seriesList,
    compareItems,
    showWeekendDots,
    scaleMode,
    showCombinedCurve,
    combinedSeriesData,
  ]);

  // Fast Highlight Effect: update line widths smoothly on Hover / Focus without touching data or zoom
  useEffect(() => {
    const currentMap = lineSeriesMapRef.current;
    if (currentMap.size === 0) return;

    for (const [key, series] of currentMap.entries()) {
      const isHovered = hoveredLegendSymbol === key;
      const isFocused = focusedSymbol && key.endsWith(`_${focusedSymbol.toUpperCase()}`);
      const isAnyHovered = hoveredLegendSymbol !== null;

      let lineWidth: 1 | 2 | 3 | 4 = 2;
      if (isHovered) {
        lineWidth = 4;
      } else if (isFocused) {
        lineWidth = 3;
      } else if (isAnyHovered) {
        lineWidth = 1;
      }

      series.applyOptions({ lineWidth });
    }
  }, [hoveredLegendSymbol, focusedSymbol]);

  // Update live funding points on each curve in real time when WebSocket ticks arrive
  useEffect(() => {
    if (!bybitTickerMap || bybitTickerMap.size === 0) return;

    for (const [sym, ticker] of bybitTickerMap.entries()) {
      if (ticker.fundingRatePct === undefined) continue;

      const series = lineSeriesMapRef.current.get(`bybit_${sym}`) || lineSeriesMapRef.current.get(sym);
      if (!series) continue;

      let liveTime = ticker.nextFundingTimeMs
        ? Math.floor(ticker.nextFundingTimeMs / 1000)
        : Math.floor(Date.now() / 1000);

      const seriesData = seriesList.find((s) => s.symbol === sym)?.data;
      if (seriesData && seriesData.length > 0) {
        const lastTs = seriesData[seriesData.length - 1].time;
        if (liveTime < lastTs) liveTime = lastTs;
      }

      const intervals = getIntervalsPerDay(sym, 'bybit');
      const val =
        scaleMode === 'apr'
          ? ticker.aprEstimate ?? ticker.fundingRatePct * intervals * 365
          : ticker.fundingRatePct;

      try {
        series.update({
          time: liveTime as any,
          value: val,
        });
      } catch (e) {
        // Safe catch
      }
    }
  }, [bybitTickerMap, seriesList, scaleMode, getIntervalsPerDay]);

  // Apply Time Range Preset (#4)
  const applyTimeRange = useCallback(
    (rangeId: TimeRangePreset) => {
      setActiveRange(rangeId);
      const chart = chartRef.current;
      if (!chart) return;

      if (rangeId === 'ALL') {
        chart.timeScale().fitContent();
        return;
      }

      const preset = TIME_RANGES.find((r) => r.id === rangeId);
      if (!preset || !preset.days) return;

      let maxTime = 0;
      seriesList.forEach((s) => {
        if (s.data && s.data.length > 0) {
          const last = s.data[s.data.length - 1].time;
          if (last > maxTime) maxTime = last;
        }
      });

      if (maxTime === 0) maxTime = Math.floor(Date.now() / 1000);

      const fromTime = maxTime - preset.days * 86400;

      try {
        chart.timeScale().setVisibleRange({
          from: fromTime as any,
          to: maxTime as any,
        });
      } catch (e) {
        console.error('Error applying visible range:', e);
      }
    },
    [seriesList]
  );

  // Drag and Drop (Dropping an asset into the comparator adds it)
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

    // 1. Check if a whole watchlist was dropped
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
        addCompareSymbol(s.trim(), ex.trim());
      } else {
        addCompareSymbol(droppedSymbol.trim(), droppedExchange);
      }
    }
  };

  const availableInstruments = filterInstruments(searchPicker, 'all')
    .filter((inst) => !compareItems.some((i) =>
      i.symbol === inst.symbol &&
      (i.exchange || 'bybit').toLowerCase() === (inst.exchange || 'bybit').toLowerCase()
    ))
    .slice(0, 20);

  const allVisible = compareItems.length > 0 && compareItems.every((i) => i.visible);

  return (
    <div
      className={`compare-workspace ${isDragOver ? 'drag-over' : ''}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Top Controls & Legend Bar */}
      <div className="compare-header">
        <div className="compare-title-row">
          <div className="compare-title">
            <LineChart size={16} color="var(--accent-blue)" />
            <span>
              {compareItems.length === 1
                ? `Funding Rate (${compareItems[0].symbol})`
                : `Comparativa de Funding (${compareItems.length} activos superpuestos)`}
            </span>

            {compareItems.length === 1 && (
              <span className="text-[11px] text-gray-400 font-normal px-2 py-0.5 rounded bg-white/5 border border-white/10 hidden md:inline-flex items-center gap-1.5">
                <span>Modo individual</span>
                <span className="text-gray-500">•</span>
                <span className="text-sky-400/90">Arrastra o pulsa '+' para superponer</span>
              </span>
            )}

            {previousComparison && previousComparison.length > 1 && compareItems.length === 1 && (
              <button
                className="chip-btn restore-btn"
                onClick={restorePreviousComparison}
                title={`Restaurar la comparativa previa de ${previousComparison.length} activos`}
                style={{
                  borderColor: 'rgba(56, 189, 248, 0.4)',
                  backgroundColor: 'rgba(56, 189, 248, 0.1)',
                  color: '#38bdf8',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '3px 8px',
                  fontSize: '11px',
                }}
              >
                <RotateCcw size={12} />
                <span>Restaurar Comparativa ({previousComparison.length})</span>
              </button>
            )}

            {/* Live WebSocket Status Pill */}
            {isConnected && (
              <span className="live-status-pill" title="Stream multi-activo Bybit WebSocket activo">
                <span className="live-dot" />
                <span>EN VIVO</span>
              </span>
            )}

            {/* Live Funding Countdown */}
            {countdown !== '--:--:--' && (
              <span className="live-funding-chip" title="Tiempo restante para el próximo ciclo de Funding">
                <Radio size={11} className="pulse-icon" />
                <span>Próximo Funding: {countdown}</span>
              </span>
            )}

            {/* Live Arbitrage Spread Indicator */}
            {arbitragePair ? (
              <span
                className="live-spread-badge cursor-help"
                title={`Arbitraje Delta-Neutral ${arbitragePair.base}: Short en ${arbitragePair.higherExchange} (${arbitragePair.higherExchange === 'Bybit' ? arbitragePair.bybitApr.toFixed(2) : arbitragePair.bingxApr.toFixed(2)}% APR) + Long en ${arbitragePair.lowerExchange} (${arbitragePair.lowerExchange === 'Bybit' ? arbitragePair.bybitApr.toFixed(2) : arbitragePair.bingxApr.toFixed(2)}% APR)`}
              >
                <Zap size={11} />
                <span>
                  Arbitraje {arbitragePair.base}: Spread +{arbitragePair.spreadApr.toFixed(2)}% APR
                </span>
              </span>
            ) : spreadInfo ? (
              <span
                className="live-spread-badge"
                title={`Diferencial máximo entre activos seleccionados (${spreadInfo.highestSymbol} vs ${spreadInfo.lowestSymbol})`}
              >
                <Zap size={11} />
                <span>
                  Spread Máx: +{spreadInfo.spreadApr.toFixed(2)}% APR ({spreadInfo.highestSymbol} /{' '}
                  {spreadInfo.lowestSymbol})
                </span>
              </span>
            ) : null}

            {/* Combined Basket Indicator (#2) */}
            {showCombinedCurve && combinedSeriesData && (
              <span
                className="live-spread-badge"
                title={`Curva Combinada Promedio calculada sobre ${seriesList.filter((s) => s.visible).length} activos de la comparativa`}
                style={{ borderColor: 'rgba(245, 158, 11, 0.4)', color: '#f59e0b', backgroundColor: 'rgba(245, 158, 11, 0.12)' }}
              >
                <Layers size={11} />
                <span>
                  Promedio Cesta: {scaleMode === 'apr' ? `${combinedSeriesData.latestVal.toFixed(2)}% APR` : `${combinedSeriesData.latestVal.toFixed(4)}%`}
                </span>
              </span>
            )}

            {/* Solo Mode Banner Indicator (#5) */}
            {soloSymbol ? (
              <button
                className="solo-active-badge"
                onClick={() => toggleSoloSymbol(soloSymbol)}
                title="Modo Solo activo. Clic para restaurar todas las curvas"
              >
                <Target size={11} />
                <span>Modo Solo: {soloSymbol.replace(/^(bybit|bingx)_/i, '')} (Restaurar)</span>
              </button>
            ) : hoverTimestamp ? (
              <span className="hover-time-badge">
                <Clock size={11} />
                <span>{formatDateTime(hoverTimestamp, chartTimezone)}</span>
              </span>
            ) : (
              compareItems.length > 1 &&
              focusedSymbol && (
                <span className="focused-symbol-badge">
                  <Sparkles size={11} />
                  <span>Enfocado: {focusedSymbol}</span>
                </span>
              )
            )}
          </div>

          <div className="compare-actions">
            {/* Quick Time Range Presets (#4) */}
            <div className="range-preset-group">
              {TIME_RANGES.map((range) => (
                <button
                  key={range.id}
                  className={`range-btn ${activeRange === range.id ? 'active' : ''}`}
                  onClick={() => applyTimeRange(range.id)}
                  title={`Ver histórico de ${range.label}`}
                >
                  {range.label}
                </button>
              ))}
            </div>

            <div className="topbar-divider" />

            {/* Scale Mode Selector: % Nominal vs % APR (#6) */}
            <div className="scale-mode-toggle">
              <button
                className={`scale-toggle-btn ${scaleMode === 'nominal' ? 'active' : ''}`}
                onClick={() => setScaleMode('nominal')}
                title="Mostrar tasa nominal por intervalo de liquidación (ej. +0.0100%)"
              >
                % Nominal
              </button>
              <button
                className={`scale-toggle-btn ${scaleMode === 'apr' ? 'active' : ''}`}
                onClick={() => setScaleMode('apr')}
                title="Mostrar tasa anualizada estimada APR (ej. +10.95% APR)"
              >
                % APR Anual
              </button>
            </div>

            {/* Timezone Switcher: UTC vs ARG (UTC-3) */}
            <button
              className={`scale-toggle-btn ${chartTimezone === 'ARG' ? 'active' : ''}`}
              onClick={toggleChartTimezone}
              title={chartTimezone === 'ARG' ? 'Hora Argentina (UTC-3). Clic para cambiar a UTC' : 'Hora UTC. Clic para cambiar a Argentina (UTC-3)'}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 8px' }}
            >
              <span>{chartTimezone === 'ARG' ? '🇦🇷 ART' : '🌐 UTC'}</span>
            </button>

            <div className="topbar-divider" />

            {/* Mass visibility toggle */}
            <button
              className="chip-btn"
              onClick={() => setAllCompareVisibility(!allVisible)}
              title={allVisible ? 'Ocultar todas las líneas' : 'Mostrar todas las líneas'}
            >
              {allVisible ? <Square size={13} /> : <CheckSquare size={13} />}
              <span>{allVisible ? 'Ocultar' : 'Mostrar Todo'}</span>
            </button>

            {/* Toggle Weekend Dot Markers */}
            <button
              className={`chip-btn ${showWeekendDots ? 'active' : ''}`}
              onClick={() => setShowWeekendDots((prev) => !prev)}
              title="Resaltar registros de fin de semana con puntos del color de cada curva (Sábado y Domingo)"
            >
              <Calendar size={13} />
              <span>Fines de Semana (●)</span>
            </button>

            {/* Toggle Combined / Basket Average Curve (#2) */}
            {compareItems.length > 1 && (
              <button
                className={`chip-btn ${showCombinedCurve ? 'active' : ''}`}
                onClick={toggleCombinedCurve}
                title="Superponer la Curva Combinada (promedio aritmético de las curvas de la cesta)"
                style={
                  showCombinedCurve
                    ? {
                        borderColor: '#f59e0b',
                        color: '#f59e0b',
                        backgroundColor: 'rgba(245, 158, 11, 0.15)',
                      }
                    : {}
                }
              >
                <Layers size={13} />
                <span>
                  Curva Combinada
                  {showCombinedCurve && combinedSeriesData
                    ? ` (${scaleMode === 'apr' ? combinedSeriesData.latestVal.toFixed(2) + '% APR' : combinedSeriesData.latestVal.toFixed(4) + '%'})`
                    : ''}
                </span>
              </button>
            )}

            {/* Add symbol picker trigger */}
            <div className="picker-wrapper">
              <button
                className="chip-btn active"
                onClick={() => setIsPickerOpen((prev) => !prev)}
                title="Agregar activo a la comparación"
              >
                <Plus size={14} />
                <span>Agregar Activo</span>
              </button>

              {isPickerOpen && (
                <div className="picker-dropdown">
                  <input
                    type="text"
                    className="picker-search-input"
                    placeholder="Buscar activo (ej. BTC, ARKK, AAL)..."
                    value={searchPicker}
                    onChange={(e) => setSearchPicker(e.target.value)}
                    autoFocus
                  />
                  <div className="picker-list">
                    {availableInstruments.length === 0 ? (
                      <div className="picker-empty">No se encontraron activos</div>
                    ) : (
                      availableInstruments.map((inst) => {
                        const ex = (inst.exchange || '').toLowerCase();
                        const isHl = ex === 'hyperliquid';
                        const isBinance = ex === 'binance';
                        const isBx = ex === 'bingx' || inst.symbol.includes('-');
                        const hasCleanDisplayName = Boolean(
                          inst.display_name &&
                            (inst.symbol.startsWith('NCSK') ||
                              inst.symbol.startsWith('NC') ||
                              inst.display_name !== inst.symbol)
                        );
                        const primarySym = hasCleanDisplayName ? inst.display_name : inst.symbol;

                        return (
                          <div
                            key={`${inst.exchange || 'x'}_${inst.symbol}`}
                            className="picker-item"
                            onClick={() => {
                              addCompareSymbol(inst.symbol, inst.exchange);
                              setIsPickerOpen(false);
                              setSearchPicker('');
                            }}
                          >
                            <div className="flex flex-col min-w-0">
                              <span className="picker-item-sym">{primarySym}</span>
                            </div>
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider ${
                                isHl
                                  ? 'bg-[#00f59b]/15 text-[#00f59b] border border-[#00f59b]/30'
                                  : isBinance
                                  ? 'bg-[#F0B90B]/15 text-[#F0B90B] border border-[#F0B90B]/30'
                                  : isBx
                                  ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30'
                                  : 'bg-yellow-500/15 text-yellow-400 border border-yellow-500/30'
                              }`}
                            >
                              {isHl ? 'Hyperliquid' : isBinance ? 'Binance' : isBx ? 'BingX' : 'Bybit'}
                            </span>
                            {inst.symbol_type && (
                              <span
                                className={`badge-type-label ${
                                  inst.symbol_type ? inst.symbol_type.toLowerCase() : ''
                                }`}
                              >
                                {inst.symbol_type || 'Crypto'}
                              </span>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {compareItems.length > 0 && (
              <button
                className="icon-btn"
                onClick={clearCompare}
                title="Limpiar todos los activos de la comparación"
                style={{ padding: '6px' }}
              >
                <Trash2 size={15} />
              </button>
            )}
          </div>
        </div>

        {/* Multi-Asset Legend Chips with Live Ticker Values */}
        <div className="compare-legend-chips">
          {seriesList.map((item) => {
            const itemKey = getSeriesKey(item);
            const isHovered = hoveredLegendSymbol === itemKey || hoveredLegendSymbol === item.symbol;
            const isFocused = focusedSymbol === item.symbol;
            const isSolo = soloSymbol === itemKey || soloSymbol === item.symbol;
            const ex = (item.exchange || '').toLowerCase();
            const isHL = ex === 'hyperliquid';
            const isBingX = ex === 'bingx';
            const isBinance = ex === 'binance';
            const exchangeClass = isHL ? 'hyperliquid' : isBinance ? 'binance' : isBingX ? 'bingx' : 'bybit';
            const exchangeLabel = isHL ? 'Hyperliquid' : isBinance ? 'Binance' : isBingX ? 'BingX' : 'Bybit';

            // Live WebSocket Ticker
            const bybitT = (isBingX || isBinance || isHL) ? undefined : bybitTickerMap.get(item.symbol);
            const liveRatePct = bybitT?.fundingRatePct ?? item.latestPct ?? 0;
            const liveApr = bybitT?.aprEstimate ?? item.latestApr ?? 0;

            // Use synchronized hover value if mouse is over chart (#2)
            const hasHover = hoverTimestamp !== null && (hoverValues.has(itemKey) || hoverValues.has(item.symbol));
            const displayRawValue = hasHover
              ? (hoverValues.get(itemKey) ?? hoverValues.get(item.symbol)!)
              : scaleMode === 'apr'
              ? liveApr
              : liveRatePct;

            const intervals = getIntervalsPerDay(item.symbol, item.exchange);
            const displayPct =
              scaleMode === 'apr'
                ? displayRawValue / (intervals * 365)
                : displayRawValue;
            const displayApr =
              scaleMode === 'apr'
                ? displayRawValue
                : displayRawValue * intervals * 365;

            return (
              <div
                key={itemKey}
                className={`compare-legend-card ${!item.visible ? 'dimmed' : ''} ${
                  isHovered ? 'hovered' : ''
                } ${isFocused ? 'focused' : ''} ${isSolo ? 'soloed' : ''}`}
                style={{
                  borderLeft: `3px solid ${item.visible ? item.color : 'var(--text-muted)'}`,
                }}
                onMouseEnter={() => setHoveredLegendSymbol(itemKey)}
                onMouseLeave={() => setHoveredLegendSymbol(null)}
                onClick={() => setFocusedSymbol(isFocused ? null : item.symbol)}
                onDoubleClick={() => toggleSoloSymbol(item.symbol, item.exchange)}
                title={
                  isSolo
                    ? 'Modo Solo activo (Doble clic para restaurar)'
                    : 'Clic para enfocar • Doble clic para Modo Solo'
                }
              >
                <div className="legend-sym-row">
                  <div className="legend-sym-info">
                    <button
                      className="legend-eye-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCompareVisibility(item.symbol, item.exchange);
                      }}
                      title={item.visible ? 'Ocultar curva en el gráfico' : 'Mostrar curva en el gráfico'}
                    >
                      {item.visible ? (
                        <Eye size={13} color={item.color} />
                      ) : (
                        <EyeOff size={13} color="var(--text-muted)" />
                      )}
                    </button>
                    {(() => {
                      const inst = instrumentMap.get(itemKey) || instrumentMap.get(item.symbol.toUpperCase());
                      const hasCleanDisplayName = Boolean(
                        inst?.display_name &&
                          (item.symbol.startsWith('NCSK') ||
                            item.symbol.startsWith('NC') ||
                            inst.display_name !== item.symbol)
                      );
                      const primarySym = (hasCleanDisplayName && inst?.display_name) ? inst.display_name : item.symbol;
                      const intervalHrs = inst?.funding_interval ? Math.round(inst.funding_interval / 60) : 8;

                      return (
                        <div className="flex flex-col min-w-0">
                          <div className="flex items-center min-w-0 gap-1">
                            <span
                              className="legend-sym-name"
                              style={{ color: item.visible ? 'var(--text-bright)' : 'var(--text-muted)' }}
                              title={primarySym}
                            >
                              {primarySym}
                            </span>
                            <span
                              className={`legend-exchange-badge ${exchangeClass}`}
                              title={`Exchange: ${exchangeLabel}`}
                            >
                              {exchangeLabel}
                            </span>
                            <span
                              className="legend-interval-badge"
                              title={`Liquidación de fondeo: cada ${intervalHrs} horas`}
                            >
                              {intervalHrs}h
                            </span>
                            {isFocused && (
                              <span className="focused-indicator-dot ml-0.5" style={{ backgroundColor: item.color }} />
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  <div className="legend-sym-actions">
                    {/* Solo Button (Icon-only) */}
                    <button
                      className={`legend-solo-btn ${isSolo ? 'active' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSoloSymbol(item.symbol, item.exchange);
                      }}
                      title={
                        isSolo
                          ? 'Restaurar todas las curvas'
                          : `Aislar ${item.symbol} (Modo Solo)`
                      }
                    >
                      <Target size={11} />
                    </button>

                    <button
                      className="legend-remove-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeCompareSymbol(item.symbol, item.exchange);
                      }}
                      title="Quitar de la comparativa"
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>

                <div className="legend-stats-row">
                  {scaleMode === 'nominal' ? (
                    <>
                      <span
                        className="legend-pct"
                        style={{
                          color: !item.visible
                            ? 'var(--text-muted)'
                            : displayPct >= 0
                            ? 'var(--bull-green)'
                            : 'var(--bear-red)',
                        }}
                      >
                        {formatFundingPct(displayPct)}
                      </span>
                      <span className="legend-apr">
                        APR: {displayApr.toFixed(2)}%
                      </span>
                    </>
                  ) : (
                    <>
                      <span
                        className="legend-pct"
                        style={{
                          color: !item.visible
                            ? 'var(--text-muted)'
                            : displayApr >= 0
                            ? 'var(--bull-green)'
                            : 'var(--bear-red)',
                        }}
                      >
                        {formatAprPct(displayApr)}
                      </span>
                      <span className="legend-apr">
                        8h: {formatFundingPct(displayPct)}
                      </span>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Chart Canvas Area */}
      <div
        className="compare-chart-container"
        onMouseLeave={() => {
          setFloatingTooltip(null);
          setHoveredLegendSymbol(null);
        }}
      >
        {loading && (
          <div className="chart-loading-overlay">
            <div className="spinner" />
            <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
              Superponiendo curvas de funding...
            </span>
          </div>
        )}

        {isDragOver && (
          <div className="chart-drop-overlay">
            <div className="drop-indicator-badge">
              <Layers size={16} />
              <span>Soltar para superponer y comparar activo</span>
            </div>
          </div>
        )}

        {/* Floating Curve Inspector Micro-Badge */}
        {floatingTooltip && (
          <div
            className="chart-floating-card"
            style={{
              left: `${floatingTooltip.x}px`,
              top: `${floatingTooltip.y}px`,
              borderLeftColor: floatingTooltip.color,
            }}
          >
            <div className="floating-card-main-row">
              <span
                className="floating-color-indicator"
                style={{ backgroundColor: floatingTooltip.color }}
              />
              <span className="floating-symbol-title">
                {floatingTooltip.displayName}
              </span>
              <span className={`legend-exchange-badge mini ${floatingTooltip.exchange.toLowerCase()}`}>
                {floatingTooltip.exchange}
              </span>
              <span className={`floating-rate-value ${floatingTooltip.ratePct >= 0 ? 'pos' : 'neg'}`}>
                {formatFundingPct(floatingTooltip.ratePct)}
              </span>
            </div>
            <div className="floating-card-sub-row">
              <span className="floating-sub-apr">APR: {formatAprPct(floatingTooltip.aprPct)}</span>
              <span className="floating-sub-dot">•</span>
              <Clock size={9} style={{ opacity: 0.6 }} />
              <span className="floating-sub-time">{formatDateTime(floatingTooltip.time, chartTimezone)}</span>
            </div>
          </div>
        )}

        <div ref={containerRef} className="chart-canvas" />

        {/* TradingView Classic Floating Navigation Controls */}
        <TradingViewControls chart={chartRef.current} position="bottom-center" />
      </div>
    </div>
  );
};
