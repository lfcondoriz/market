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
  type ActiveIndicatorConfig,
  type ComputedIndicatorSeries,
  type SpreadDirection,
  TIME_RANGES,
  getSeriesKey,
  sanitizeChartData,
} from './components/types';
import {
  computeAllIndicators,
  getDefaultIndicatorColor,
} from './utils/comparatorIndicators';
import { ComparatorHeader } from './components/ComparatorHeader';
import { ComparatorLegend } from './components/ComparatorLegend';
import { ComparatorFloatingTooltip } from './components/ComparatorFloatingTooltip';
import { ChartIndicatorsOverlay } from './components/ChartIndicatorsOverlay';
import { IndicatorSettingsModal } from './components/IndicatorSettingsModal';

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

  // TradingView-style Derived Indicators & Strategy Curves
  const [activeIndicators, setActiveIndicators] = useState<ActiveIndicatorConfig[]>(() => {
    try {
      const saved = localStorage.getItem('market_compare_indicators_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.map((item) =>
            (item?.spreadDirection as string) === 'abs'
              ? { ...item, spreadDirection: 'a_minus_b' }
              : item
          );
        }
      }
      if (localStorage.getItem('market_show_combined_curve') === 'true') {
        return [
          {
            id: 'average',
            kind: 'average',
            label: 'Promedio Cesta',
            color: getDefaultIndicatorColor('average'),
            visible: true,
          },
        ];
      }
      return [];
    } catch {
      return [];
    }
  });
  const [soloIndicatorId, setSoloIndicatorId] = useState<string | null>(null);
  const [hoveredIndicatorId, setHoveredIndicatorId] = useState<string | null>(null);
  const [settingsIndicatorId, setSettingsIndicatorId] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('market_compare_indicators_v1', JSON.stringify(activeIndicators));
    } catch {
      // Ignore storage errors
    }
  }, [activeIndicators]);

  const handleAddIndicator = useCallback((cfg: ActiveIndicatorConfig) => {
    setActiveIndicators((prev) => {
      if (prev.some((i) => i.id === cfg.id)) return prev;
      return [...prev, cfg];
    });
  }, []);

  const handleRemoveIndicator = useCallback((id: string) => {
    setActiveIndicators((prev) => prev.filter((i) => i.id !== id));
    setSoloIndicatorId((prev) => (prev === id ? null : prev));
  }, []);

  const handleToggleIndicatorVisibility = useCallback((id: string) => {
    setActiveIndicators((prev) =>
      prev.map((i) => (i.id === id ? { ...i, visible: !i.visible } : i))
    );
    setSoloIndicatorId((prev) => (prev === id ? null : prev));
  }, []);

  const handleToggleSoloIndicator = useCallback((id: string) => {
    setSoloIndicatorId((prev) => {
      const next = prev === id ? null : id;
      if (next) {
        setActiveIndicators((items) =>
          items.map((i) => (i.id === id ? { ...i, visible: true } : i))
        );
      }
      return next;
    });
  }, []);

  const handleCycleSpreadDirection = useCallback((id: string) => {
    setActiveIndicators((prev) =>
      prev.map((i) => {
        if (i.id !== id) return i;
        const next: SpreadDirection = i.spreadDirection === 'b_minus_a' ? 'a_minus_b' : 'b_minus_a';
        return { ...i, spreadDirection: next };
      })
    );
  }, []);

  const handleSetSpreadDirection = useCallback(
    (direction: SpreadDirection, pairKeys: [string, string]) => {
      setActiveIndicators((prev) =>
        prev.map((i) =>
          i.kind === 'spread' || i.kind === 'spread_cumulative'
            ? { ...i, spreadDirection: direction, pairKeys }
            : i
        )
      );
    },
    []
  );

  const handleUpdateIndicator = useCallback((updated: ActiveIndicatorConfig) => {
    setActiveIndicators((prev) =>
      prev.map((i) => (i.id === updated.id ? updated : i))
    );
  }, []);

  const handleToggleBaseSolo = useCallback(
    (sym: string, ex?: string) => {
      setSoloIndicatorId(null);
      toggleSoloSymbol(sym, ex);
    },
    [toggleSoloSymbol]
  );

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
  const getIntervalsPerDayRef = useRef(getIntervalsPerDay);
  getIntervalsPerDayRef.current = getIntervalsPerDay;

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

  // Compute TradingView-style derived indicator & strategy curves (supports indicator-on-indicator)
  const computedIndicators = useMemo<ComputedIndicatorSeries[]>(() => {
    return computeAllIndicators(activeIndicators, seriesList, getIntervalsPerDay, scaleMode);
  }, [activeIndicators, seriesList, getIntervalsPerDay, scaleMode]);

  const computedIndicatorsRef = useRef(computedIndicators);
  computedIndicatorsRef.current = computedIndicators;

  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const lineSeriesMapRef = useRef<Map<string, ISeriesApi<'Line'>>>(new Map());
  const markersMapRef = useRef<Map<string, any>>(new Map());
  const zeroBaselineRef = useRef<IPriceLine | null>(null);
  const zeroBaselineSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const indicatorSeriesMapRef = useRef<Map<string, ISeriesApi<'Line'>>>(new Map());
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

      for (const [indSeriesKey, series] of indicatorSeriesMapRef.current.entries()) {
        const pointData = param.seriesData.get(series) as { value: number } | undefined;
        if (pointData !== undefined && pointData.value !== undefined) {
          const indId = indSeriesKey.replace(/:(upper|lower)$/, '');
          if (!indSeriesKey.endsWith(':lower')) {
            newHoverMap.set(`ind_${indId}`, pointData.value);
          }
          try {
            const yCoord = series.priceToCoordinate(pointData.value);
            if (yCoord !== null) {
              const dist = Math.abs(yCoord - param.point.y);
              if (dist < minDistance) {
                minDistance = dist;
                closestKey = `ind_${indId}`;
              }
            }
          } catch (e) {}
        }
      }

      setHoverValues(newHoverMap);

      if (closestKey && containerRef.current) {
        const containerWidth = containerRef.current.clientWidth;
        const containerHeight = containerRef.current.clientHeight;
        const CARD_WIDTH = 195;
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

        if (closestKey.startsWith('ind_')) {
          const indId = closestKey.slice(4);
          setHoveredLegendSymbol(null);
          setHoveredIndicatorId(indId);
          const ind = computedIndicatorsRef.current.find((c) => c.config.id === indId);
          if (ind) {
            const currentScale = scaleModeRef.current;
            const rawVal = newHoverMap.get(closestKey) ?? 0;
            let ratePct = rawVal;
            let aprPct = rawVal;
            if (!ind.isCumulative) {
              if (currentScale === 'apr') {
                aprPct = rawVal;
                ratePct =
                  ind.latestVal !== 0
                    ? (rawVal / ind.latestVal) * ind.latestPct
                    : rawVal / (3 * 365);
              } else {
                ratePct = rawVal;
                aprPct =
                  ind.latestVal !== 0
                    ? (rawVal / ind.latestVal) * ind.latestApr
                    : rawVal * 3 * 365;
              }
            }
            setFloatingTooltip({
              x: posX,
              y: posY,
              symbol: ind.config.label,
              exchange: ind.subtitle || 'ƒx',
              displayName: ind.config.label,
              color: ind.config.color,
              ratePct,
              aprPct,
              time: param.time as number,
              isCumulative: ind.isCumulative,
            });
          }
        } else {
          setHoveredIndicatorId(null);
          setHoveredLegendSymbol(closestKey);

          const seriesItem = seriesListRef.current.find((s) => getSeriesKey(s) === closestKey);
          if (seriesItem) {
            const currentScale = scaleModeRef.current;
            const rawVal = newHoverMap.get(closestKey) ?? 0;
            const inst =
              instrumentMapRef.current.get(closestKey) ||
              instrumentMapRef.current.get(seriesItem.symbol.toUpperCase());
            const intervals = getIntervalsPerDayRef.current(seriesItem.symbol, seriesItem.exchange);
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
        }
      } else {
        setFloatingTooltip(null);
        setHoveredLegendSymbol(null);
        setHoveredIndicatorId(null);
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
      indicatorSeriesMapRef.current.clear();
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

    // 2. Add or update base series for each item (respecting soloIndicatorId)
    let firstVisibleRightSeries: ISeriesApi<'Line'> | null = null;
    seriesList.forEach((item) => {
      const key = getSeriesKey(item);
      const isItemVisible = item.visible && !soloIndicatorId;
      let series = currentMap.get(key);
      let markers = currentMarkersMap.get(key);

      if (!series) {
        series = chart.addSeries(LineSeries, {
          color: item.color,
          lineWidth: 2,
          visible: isItemVisible,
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
          visible: isItemVisible,
          color: item.color,
          priceFormat: {
            type: 'custom',
            formatter: (val: number) =>
              scaleMode === 'apr' ? `${val.toFixed(2)}% APR` : `${val.toFixed(4)}%`,
          },
        });
      }

      if (isItemVisible && !firstVisibleRightSeries) {
        firstVisibleRightSeries = series;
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
      if (isItemVisible && showWeekendDots && item.data.length > 0 && markers) {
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

    // 3. Derived Indicators & Multi-Exchange Strategy Curves (TradingView-style)
    const indMap = indicatorSeriesMapRef.current;
    const expectedIndKeys = new Set<string>();
    let hasVisibleLeftScale = false;

    computedIndicators.forEach((ind) => {
      const isIndVisible = soloIndicatorId
        ? soloIndicatorId === ind.config.id
        : ind.config.visible;
      if (isIndVisible && ind.priceScaleId === 'left') {
        hasVisibleLeftScale = true;
      }

      const formatter = (val: number) =>
        ind.isCumulative
          ? `${val >= 0 ? '+' : ''}${val.toFixed(2)}%`
          : scaleMode === 'apr'
          ? `${val.toFixed(2)}% APR`
          : `${val.toFixed(4)}%`;

      const lineStyle =
        ind.config.lineStyle === 'dashed'
          ? LineStyle.Dashed
          : ind.config.lineStyle === 'dotted'
          ? LineStyle.Dotted
          : ind.config.lineStyle === 'solid'
          ? LineStyle.Solid
          : ind.config.kind === 'mean' || ind.config.kind === 'bollinger'
          ? LineStyle.Dashed
          : LineStyle.Solid;
      const defaultWidth: 1 | 2 | 3 | 4 =
        ind.config.lineWidth ||
        (ind.config.kind === 'spread' ||
        ind.config.kind === 'sum' ||
        ind.config.kind === 'spread_cumulative'
          ? 3
          : 2);

      const upsertSubSeries = (
        subKey: string,
        pts: { time: number; value: number }[]
      ) => {
        expectedIndKeys.add(subKey);
        let s = indMap.get(subKey);
        if (!s) {
          s = chart.addSeries(LineSeries, {
            color: ind.config.color,
            lineWidth: defaultWidth,
            lineStyle,
            visible: isIndVisible,
            priceScaleId: ind.priceScaleId,
            priceFormat: {
              type: 'custom',
              formatter,
            },
          });
          indMap.set(subKey, s);
        } else {
          s.applyOptions({
            visible: isIndVisible,
            color: ind.config.color,
            lineWidth: defaultWidth,
            lineStyle,
            priceScaleId: ind.priceScaleId,
            priceFormat: {
              type: 'custom',
              formatter,
            },
          });
        }
        s.setData(sanitizeChartData(pts.map((p) => ({ time: p.time as any, value: p.value }))));
        if (isIndVisible && ind.priceScaleId === 'right' && !firstVisibleRightSeries) {
          firstVisibleRightSeries = s;
        }
      };

      if (ind.config.kind === 'bollinger' && ind.secondaryPoints) {
        upsertSubSeries(`${ind.config.id}:upper`, ind.points);
        upsertSubSeries(`${ind.config.id}:lower`, ind.secondaryPoints);
      } else {
        upsertSubSeries(ind.config.id, ind.points);
      }
    });

    for (const [key, series] of indMap.entries()) {
      if (!expectedIndKeys.has(key)) {
        chart.removeSeries(series);
        indMap.delete(key);
      }
    }

    // Enable Left Price Scale dynamically when a cumulative curve is visible
    chart.applyOptions({
      leftPriceScale: {
        visible: hasVisibleLeftScale,
        borderColor: '#2a2e39',
        scaleMargins: { top: 0.12, bottom: 0.12 },
        autoScale: true,
      },
    });

    // 4. Zero Baseline (0.00%) attached to first visible right-scale curve
    const fallbackSeries = Array.from(currentMap.values())[0] || Array.from(indMap.values())[0];
    const baselineHost = firstVisibleRightSeries || fallbackSeries;
    if (baselineHost) {
      if (!zeroBaselineRef.current || zeroBaselineSeriesRef.current !== baselineHost) {
        if (zeroBaselineRef.current && zeroBaselineSeriesRef.current) {
          try {
            zeroBaselineSeriesRef.current.removePriceLine(zeroBaselineRef.current);
          } catch {
            // Series might have been disposed already
          }
        }
        zeroBaselineRef.current = baselineHost.createPriceLine({
          price: 0,
          color: '#64748b',
          lineWidth: 1,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: false,
          title: '',
        });
        zeroBaselineSeriesRef.current = baselineHost;
      }
    } else {
      zeroBaselineRef.current = null;
      zeroBaselineSeriesRef.current = null;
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
    computedIndicators,
    soloIndicatorId,
    getIntervalsPerDay,
  ]);

  // Fast Highlight Effect: update line widths smoothly on Hover / Focus without touching data or zoom
  useEffect(() => {
    const currentMap = lineSeriesMapRef.current;
    const isAnyHovered = hoveredLegendSymbol !== null || hoveredIndicatorId !== null;

    for (const [key, series] of currentMap.entries()) {
      const isHovered = hoveredLegendSymbol === key;
      const isFocused = focusedSymbol && key.endsWith(`_${focusedSymbol.toUpperCase()}`);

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

    for (const [indKey, series] of indicatorSeriesMapRef.current.entries()) {
      const indId = indKey.replace(/:(upper|lower)$/, '');
      const isHovered = hoveredIndicatorId === indId;
      const cfg = computedIndicatorsRef.current.find((c) => c.config.id === indId)?.config;
      const baseW: 1 | 2 | 3 | 4 =
        cfg?.lineWidth ||
        (cfg?.kind === 'spread' || cfg?.kind === 'sum' || cfg?.kind === 'spread_cumulative' ? 3 : 2);
      let lineWidth: 1 | 2 | 3 | 4 = baseW;
      if (isHovered) {
        lineWidth = 4;
      } else if (isAnyHovered) {
        lineWidth = 1;
      }
      series.applyOptions({ lineWidth });
    }
  }, [hoveredLegendSymbol, hoveredIndicatorId, focusedSymbol]);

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

  const activeSoloIndicatorLabel = useMemo(() => {
    if (!soloIndicatorId) return undefined;
    return activeIndicators.find((i) => i.id === soloIndicatorId)?.label;
  }, [soloIndicatorId, activeIndicators]);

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
          soloSymbol={soloSymbol}
          onToggleSoloSymbol={handleToggleBaseSolo}
          soloIndicatorId={soloIndicatorId}
          soloIndicatorLabel={activeSoloIndicatorLabel}
          onClearSoloIndicator={() => setSoloIndicatorId(null)}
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
          seriesList={seriesList}
          activeIndicators={activeIndicators}
          onAddIndicator={handleAddIndicator}
          onRemoveIndicator={handleRemoveIndicator}
          onSetSpreadDirection={handleSetSpreadDirection}
          isPickerOpen={isPickerOpen}
          onSetIsPickerOpen={setIsPickerOpen}
          searchPicker={searchPicker}
          onSetSearchPicker={setSearchPicker}
          availableInstruments={availableInstruments}
          onAddCompareSymbol={addCompareSymbol}
          onClearCompare={() => {
            setSoloIndicatorId(null);
            clearCompare();
          }}
        />

        <ComparatorLegend
          seriesList={seriesList}
          hoveredLegendSymbol={hoveredLegendSymbol}
          onSetHoveredLegendSymbol={setHoveredLegendSymbol}
          focusedSymbol={focusedSymbol}
          onSetFocusedSymbol={setFocusedSymbol}
          soloSymbol={soloSymbol}
          onToggleSoloSymbol={handleToggleBaseSolo}
          onToggleCompareVisibility={toggleCompareVisibility}
          onRemoveCompareSymbol={removeCompareSymbol}
          bybitTickerMap={bybitTickerMap}
          hoverTimestamp={hoverTimestamp}
          hoverValues={hoverValues}
          scaleMode={scaleMode}
          getIntervalsPerDay={getIntervalsPerDay}
          instrumentMap={instrumentMap}
          soloIndicatorId={soloIndicatorId}
        />
      </div>

      {/* Chart Canvas Area */}
      <div
        className="compare-chart-container"
        onMouseLeave={() => {
          setFloatingTooltip(null);
          setHoveredLegendSymbol(null);
          setHoveredIndicatorId(null);
        }}
      >
        <ChartIndicatorsOverlay
          computedIndicators={computedIndicators}
          soloIndicatorId={soloIndicatorId}
          hoveredIndicatorId={hoveredIndicatorId}
          hoverTimestamp={hoverTimestamp}
          hoverValues={hoverValues}
          scaleMode={scaleMode}
          onSetHoveredIndicatorId={setHoveredIndicatorId}
          onToggleIndicatorVisibility={handleToggleIndicatorVisibility}
          onToggleSoloIndicator={handleToggleSoloIndicator}
          onOpenSettings={(id) => setSettingsIndicatorId(id)}
          onCycleSpreadDirection={handleCycleSpreadDirection}
          onRemoveIndicator={handleRemoveIndicator}
        />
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

        {/* TradingView-style Indicator Settings Modal */}
        {(() => {
          const editingInd = settingsIndicatorId
            ? activeIndicators.find((i) => i.id === settingsIndicatorId)
            : null;
          if (!editingInd) return null;
          return (
            <IndicatorSettingsModal
              indicator={editingInd}
              seriesList={seriesList}
              allIndicators={activeIndicators}
              onClose={() => setSettingsIndicatorId(null)}
              onSave={handleUpdateIndicator}
            />
          );
        })()}
      </div>
    </div>
  );
};
