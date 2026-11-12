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
import { Layers } from 'lucide-react';
import { useMarket } from '../../context/MarketContext';
import { useMultiFundingRates } from '../../hooks/useMultiFundingRates';
import { useBybitMultiTickers } from '../../hooks/useBybitMultiTickers';
import { useBingXMultiTickers } from '../../hooks/useBingXMultiTickers';
import { isWeekendTimestamp, formatDateTime } from '../../utils/formatters';
import { TradingViewControls } from '../chart/TradingViewControls';
import type { InstrumentItem } from '../../types';
import {
  type ScaleMode,
  type TimeRangePreset,
  type FloatingTooltipState,
  TIME_RANGES,
  getSeriesKey,
  sanitizeChartData,
} from './components/types';
import { ComparatorHeader } from './components/ComparatorHeader';
import { ComparatorLegend } from './components/ComparatorLegend';
import { ComparatorFloatingTooltip } from './components/ComparatorFloatingTooltip';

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
        <ComparatorHeader
          compareItemsCount={compareItems.length}
          firstSymbol={compareItems[0]?.symbol}
          previousComparisonCount={previousComparison?.length}
          onRestorePreviousComparison={restorePreviousComparison}
          isConnected={isConnected}
          countdown={countdown}
          arbitragePair={arbitragePair}
          spreadInfo={spreadInfo}
          showCombinedCurve={showCombinedCurve}
          combinedSeriesData={combinedSeriesData}
          soloSymbol={soloSymbol}
          onToggleSoloSymbol={toggleSoloSymbol}
          hoverTimestamp={hoverTimestamp}
          chartTimezone={chartTimezone}
          focusedSymbol={focusedSymbol}
          activeRange={activeRange}
          onApplyTimeRange={applyTimeRange}
          scaleMode={scaleMode}
          onSetScaleMode={setScaleMode}
          onToggleChartTimezone={toggleChartTimezone}
          allVisible={allVisible}
          onToggleAllVisibility={setAllCompareVisibility}
          showWeekendDots={showWeekendDots}
          onToggleWeekendDots={() => setShowWeekendDots((prev) => !prev)}
          onToggleCombinedCurve={toggleCombinedCurve}
          visibleSeriesCount={seriesList.filter((s) => s.visible).length}
          isPickerOpen={isPickerOpen}
          onSetIsPickerOpen={setIsPickerOpen}
          searchPicker={searchPicker}
          onSetSearchPicker={setSearchPicker}
          availableInstruments={availableInstruments}
          onAddCompareSymbol={addCompareSymbol}
          onClearCompare={clearCompare}
        />

        <ComparatorLegend
          seriesList={seriesList}
          hoveredLegendSymbol={hoveredLegendSymbol}
          onSetHoveredLegendSymbol={setHoveredLegendSymbol}
          focusedSymbol={focusedSymbol}
          onSetFocusedSymbol={setFocusedSymbol}
          soloSymbol={soloSymbol}
          onToggleSoloSymbol={toggleSoloSymbol}
          onToggleCompareVisibility={toggleCompareVisibility}
          onRemoveCompareSymbol={removeCompareSymbol}
          bybitTickerMap={bybitTickerMap}
          hoverTimestamp={hoverTimestamp}
          hoverValues={hoverValues}
          scaleMode={scaleMode}
          getIntervalsPerDay={getIntervalsPerDay}
          instrumentMap={instrumentMap}
        />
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
        <ComparatorFloatingTooltip
          tooltip={floatingTooltip}
          chartTimezone={chartTimezone}
        />

        <div ref={containerRef} className="chart-canvas" />

        {/* TradingView Classic Floating Navigation Controls */}
        <TradingViewControls chart={chartRef.current} position="bottom-center" />
      </div>
    </div>
  );
};
