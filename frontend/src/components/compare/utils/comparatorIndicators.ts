import type { CompareSeriesItem } from '../../../types';
import {
  getSeriesKey,
  type ActiveIndicatorConfig,
  type ComputedIndicatorSeries,
  type MeanRenderMode,
  type MeanWindowUnit,
  type ScaleMode,
  type SpreadDirection,
} from '../components/types';

export interface TimeValuePoint {
  time: number;
  value: number;
}

const INDICATOR_PALETTE: Record<ActiveIndicatorConfig['kind'], string> = {
  sma: '#38bdf8',
  ema: '#a855f7',
  mean: '#94a3b8',
  bollinger: '#6366f1',
  cumulative: '#22c55e',
  spread: '#f59e0b',
  spread_cumulative: '#10b981',
  sum: '#ec4899',
  average: '#eab308',
};

export function getDefaultIndicatorColor(kind: ActiveIndicatorConfig['kind']): string {
  return INDICATOR_PALETTE[kind] || '#f59e0b';
}

function normalizeSeriesPoints(
  item: CompareSeriesItem,
  intervalsPerDay: number,
  scaleMode: ScaleMode
): { time: number; val: number; rawPct: number; apr: number }[] {
  const byTime = new Map<number, { time: number; val: number; rawPct: number; apr: number }>();
  for (const d of item.data) {
    const t = typeof d.time === 'number' ? d.time : Number(d.time);
    if (isNaN(t)) continue;
    const rawPct = d.funding_rate_percentage;
    const apr = rawPct * intervalsPerDay * 365;
    const val = scaleMode === 'apr' ? apr : rawPct;
    byTime.set(t, { time: t, val, rawPct, apr });
  }
  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
}

export function calculateSMA(points: TimeValuePoint[], period: number): TimeValuePoint[] {
  if (points.length === 0 || period <= 1) return points;
  const p = Math.max(2, Math.round(period));
  const out: TimeValuePoint[] = [];
  let windowSum = 0;

  for (let i = 0; i < points.length; i++) {
    windowSum += points[i].value;
    if (i >= p) {
      windowSum -= points[i - p].value;
    }
    const count = Math.min(i + 1, p);
    if (i + 1 >= p || points.length < p) {
      out.push({ time: points[i].time, value: windowSum / count });
    }
  }
  return out;
}

export function calculateEMA(points: TimeValuePoint[], period: number): TimeValuePoint[] {
  if (points.length === 0 || period <= 1) return points;
  const p = Math.max(2, Math.round(period));
  const k = 2 / (p + 1);
  const out: TimeValuePoint[] = [];
  let ema = points[0].value;

  for (let i = 0; i < points.length; i++) {
    if (i === 0) {
      ema = points[0].value;
    } else {
      ema = points[i].value * k + ema * (1 - k);
    }
    out.push({ time: points[i].time, value: ema });
  }
  return out;
}

export function formatWindowLabel(value: number, unit: MeanWindowUnit): string {
  if (unit === 'all') return 'Histórico';
  const v = Math.max(1, Math.round(value || 1));
  if (unit === 'days') return `${v} ${v === 1 ? 'Día' : 'Días'}`;
  if (unit === 'months') return `${v} ${v === 1 ? 'Mes' : 'Meses'}`;
  return `${v} ${v === 1 ? 'Año' : 'Años'}`;
}

export function getWindowSeconds(value: number, unit: MeanWindowUnit): number {
  if (unit === 'all') return Number.POSITIVE_INFINITY;
  const v = Math.max(1, Number(value) || 1);
  if (unit === 'days') return v * 86400;
  if (unit === 'months') return v * 30 * 86400;
  return v * 365 * 86400;
}

export function calculateWindowMean(
  points: TimeValuePoint[],
  windowValue = 30,
  windowUnit: MeanWindowUnit = 'all',
  mode: MeanRenderMode = 'fixed'
): TimeValuePoint[] {
  if (points.length === 0) return [];
  const winSec = getWindowSeconds(windowValue, windowUnit);

  if (mode === 'rolling' && Number.isFinite(winSec)) {
    const out: TimeValuePoint[] = [];
    let left = 0;
    let sum = 0;
    for (let right = 0; right < points.length; right++) {
      sum += points[right].value;
      const cutoff = points[right].time - winSec;
      while (left < right && points[left].time < cutoff) {
        sum -= points[left].value;
        left++;
      }
      out.push({
        time: points[right].time,
        value: sum / (right - left + 1),
      });
    }
    return out;
  }

  const lastTime = points[points.length - 1].time;
  const scoped = Number.isFinite(winSec)
    ? points.filter((p) => p.time >= lastTime - winSec)
    : points;
  const targetPts = scoped.length > 0 ? scoped : [points[points.length - 1]];
  const avg = targetPts.reduce((acc, pt) => acc + pt.value, 0) / targetPts.length;
  return targetPts.map((pt) => ({ time: pt.time, value: avg }));
}

export function calculateGlobalMean(points: TimeValuePoint[]): TimeValuePoint[] {
  return calculateWindowMean(points, 1, 'all', 'fixed');
}

export function calculateBollingerBands(
  points: TimeValuePoint[],
  period: number,
  mult = 2
): { upper: TimeValuePoint[]; lower: TimeValuePoint[] } {
  if (points.length === 0) return { upper: [], lower: [] };
  const p = Math.max(2, Math.round(period));
  const upper: TimeValuePoint[] = [];
  const lower: TimeValuePoint[] = [];

  for (let i = 0; i < points.length; i++) {
    const start = Math.max(0, i - p + 1);
    const slice = points.slice(start, i + 1);
    if (slice.length < p && points.length >= p) continue;
    const mean = slice.reduce((acc, s) => acc + s.value, 0) / slice.length;
    const variance =
      slice.reduce((acc, s) => acc + (s.value - mean) * (s.value - mean), 0) / slice.length;
    const std = Math.sqrt(variance);
    upper.push({ time: points[i].time, value: mean + mult * std });
    lower.push({ time: points[i].time, value: mean - mult * std });
  }
  return { upper, lower };
}

export function calculateCumulativeSingle(
  rawPoints: { time: number; rawPct: number }[]
): TimeValuePoint[] {
  let acc = 0;
  return rawPoints.map((p) => {
    acc += p.rawPct;
    return { time: p.time, value: acc };
  });
}

interface AlignedMultiRow {
  time: number;
  displayVals: number[]; // Normalized to 8h equivalent if mixed intervals in nominal mode
  aprVals: number[];
}

export function alignMultiSeries(
  items: CompareSeriesItem[],
  getIntervalsPerDay: (symbol: string, exchange?: string) => number,
  scaleMode: ScaleMode
): { rows: AlignedMultiRow[]; normalizedTo8h: boolean } {
  const validItems = items.filter((s) => s.data && s.data.length > 0);
  if (validItems.length < 2) return { rows: [], normalizedTo8h: false };

  const intervalList = validItems.map((s) => getIntervalsPerDay(s.symbol, s.exchange));
  const hasMixedIntervals = new Set(intervalList).size > 1;
  const normalizedTo8h = scaleMode === 'nominal' && hasMixedIntervals;

  const seriesPoints = validItems.map((s, idx) =>
    normalizeSeriesPoints(s, intervalList[idx], scaleMode)
  );
  if (seriesPoints.some((arr) => arr.length === 0)) {
    return { rows: [], normalizedTo8h };
  }

  const commonStart = Math.max(...seriesPoints.map((arr) => arr[0].time));
  const commonEnd = Math.min(...seriesPoints.map((arr) => arr[arr.length - 1].time));
  if (commonStart > commonEnd) {
    return { rows: [], normalizedTo8h };
  }

  // Collect all unique timestamps in common overlap window
  const timeSet = new Set<number>();
  seriesPoints.forEach((arr) => {
    arr.forEach((p) => {
      if (p.time >= commonStart && p.time <= commonEnd) {
        timeSet.add(p.time);
      }
    });
  });
  const sortedTimes = Array.from(timeSet).sort((a, b) => a - b);

  const cursors = seriesPoints.map(() => 0);
  const rows: AlignedMultiRow[] = [];

  for (const t of sortedTimes) {
    const displayVals: number[] = [];
    const aprVals: number[] = [];

    for (let i = 0; i < seriesPoints.length; i++) {
      const arr = seriesPoints[i];
      while (cursors[i] + 1 < arr.length && arr[cursors[i] + 1].time <= t) {
        cursors[i]++;
      }
      const pt = arr[cursors[i]];
      const disp =
        normalizedTo8h ? pt.rawPct * (intervalList[i] / 3) : pt.val;
      displayVals.push(disp);
      aprVals.push(pt.apr);
    }

    rows.push({ time: t, displayVals, aprVals });
  }

  return { rows, normalizedTo8h };
}

function combinePairValue(a: number, b: number, direction: SpreadDirection): number {
  return direction === 'b_minus_a' ? b - a : a - b;
}

export function computeIndicatorSeries(
  config: ActiveIndicatorConfig,
  seriesList: CompareSeriesItem[],
  getIntervalsPerDay: (symbol: string, exchange?: string) => number,
  scaleMode: ScaleMode,
  resolvedIndicators?: Map<string, ComputedIndicatorSeries>
): ComputedIndicatorSeries | null {
  const visibleBase = seriesList.filter((s) => s.visible && s.data.length > 0);
  const allLoaded = seriesList.filter((s) => s.data.length > 0);

  // 1. Single-curve indicators (can target either a base asset OR another derived indicator `ind:<id>`)
  if (
    config.kind === 'sma' ||
    config.kind === 'ema' ||
    config.kind === 'mean' ||
    config.kind === 'bollinger' ||
    config.kind === 'cumulative'
  ) {
    let basePoints: TimeValuePoint[] = [];
    let rawNormalized: { time: number; rawPct: number }[] = [];
    let intervals = 3;
    let sourceLabel = '';
    let sourceScaleId: 'right' | 'left' = 'right';
    let sourceIsCumulative = false;

    if (config.targetKey?.startsWith('ind:')) {
      const srcId = config.targetKey.slice(4);
      const srcSeries = resolvedIndicators?.get(srcId);
      if (!srcSeries || srcSeries.points.length === 0) return null;
      basePoints = srcSeries.points;
      intervals = srcSeries.intervalsPerDay || 3;
      sourceLabel = srcSeries.config.label;
      sourceScaleId = srcSeries.priceScaleId;
      sourceIsCumulative = srcSeries.isCumulative;
      rawNormalized = srcSeries.points.map((p) => ({
        time: p.time,
        rawPct:
          sourceIsCumulative
            ? 0
            : scaleMode === 'apr'
            ? p.value / (intervals * 365)
            : p.value,
      }));
    } else {
      const target =
        (config.targetKey && allLoaded.find((s) => getSeriesKey(s) === config.targetKey)) ||
        visibleBase[0] ||
        allLoaded[0];
      if (!target) return null;

      intervals = getIntervalsPerDay(target.symbol, target.exchange);
      const normalized = normalizeSeriesPoints(target, intervals, scaleMode);
      if (normalized.length === 0) return null;

      basePoints = normalized.map((p) => ({ time: p.time, value: p.val }));
      rawNormalized = normalized;
      sourceLabel = `${target.symbol} (${(target.exchange || 'bybit').toUpperCase()})`;
    }

    const period = config.period || 21;

    if (config.kind === 'cumulative') {
      if (sourceIsCumulative) return null;
      let acc = 0;
      const points = config.targetKey?.startsWith('ind:')
        ? basePoints.map((p, idx) => {
            if (idx === 0) return { time: p.time, value: 0 };
            const dtHours = Math.min(24, Math.max(0, (p.time - basePoints[idx - 1].time) / 3600));
            const aprVal = scaleMode === 'apr' ? p.value : p.value * intervals * 365;
            acc += aprVal * (dtHours / 24 / 365);
            return { time: p.time, value: acc };
          })
        : calculateCumulativeSingle(rawNormalized);

      const latestVal = points.length > 0 ? points[points.length - 1].value : 0;
      return {
        config,
        points,
        latestVal,
        latestPct: latestVal,
        latestApr: latestVal,
        priceScaleId: 'left',
        isCumulative: true,
        intervalsPerDay: intervals,
        subtitle: sourceLabel,
      };
    }

    if (config.kind === 'bollinger') {
      const mult = config.stdMult || 2;
      const { upper, lower } = calculateBollingerBands(basePoints, period, mult);
      const latestVal = upper.length > 0 ? upper[upper.length - 1].value : 0;
      const latestPct = scaleMode === 'apr' ? latestVal / (intervals * 365) : latestVal;
      const latestApr = scaleMode === 'apr' ? latestVal : latestVal * intervals * 365;
      return {
        config,
        points: upper,
        secondaryPoints: lower,
        latestVal,
        latestPct,
        latestApr,
        priceScaleId: sourceScaleId,
        isCumulative: sourceIsCumulative,
        intervalsPerDay: intervals,
        subtitle: `${sourceLabel} ±${mult}σ`,
      };
    }

    let points: TimeValuePoint[];
    let subtitle = sourceLabel;
    if (config.kind === 'sma') {
      points = calculateSMA(basePoints, period);
    } else if (config.kind === 'ema') {
      points = calculateEMA(basePoints, period);
    } else {
      const winVal = config.windowValue ?? 30;
      const winUnit: MeanWindowUnit = config.windowUnit || 'all';
      const mode: MeanRenderMode = config.meanMode || 'fixed';
      points = calculateWindowMean(basePoints, winVal, winUnit, mode);
      const winLabel = formatWindowLabel(winVal, winUnit);
      subtitle = `${winLabel}${mode === 'rolling' ? ' Móvil' : ''} • ${sourceLabel}`;
    }

    const latestVal = points.length > 0 ? points[points.length - 1].value : 0;
    const latestPct = scaleMode === 'apr' ? latestVal / (intervals * 365) : latestVal;
    const latestApr = scaleMode === 'apr' ? latestVal : latestVal * intervals * 365;

    return {
      config,
      points,
      latestVal,
      latestPct,
      latestApr,
      priceScaleId: sourceScaleId,
      isCumulative: sourceIsCumulative,
      intervalsPerDay: intervals,
      subtitle,
    };
  }

  // 2. Multi-exchange / Multi-asset indicators (requires >= 2 curves)
  const pool = visibleBase.length >= 2 ? visibleBase : allLoaded;
  if (pool.length < 2) return null;

  let pairItems = pool;
  if (config.kind === 'spread' || config.kind === 'spread_cumulative') {
    const bybitDefault = pool.find((s) => (s.exchange || 'bybit').toLowerCase() === 'bybit');
    const legA =
      (config.pairKeys?.[0] && pool.find((s) => getSeriesKey(s) === config.pairKeys?.[0])) ||
      bybitDefault ||
      pool[0];
    const legB =
      (config.pairKeys?.[1] && pool.find((s) => getSeriesKey(s) === config.pairKeys?.[1])) ||
      pool.find((s) => getSeriesKey(s) !== getSeriesKey(legA)) ||
      pool[1];
    if (!legA || !legB) return null;
    pairItems = [legA, legB];
  }

  const { rows, normalizedTo8h } = alignMultiSeries(pairItems, getIntervalsPerDay, scaleMode);
  if (rows.length === 0) return null;

  const baseIntervals = normalizedTo8h
    ? 3
    : getIntervalsPerDay(pairItems[0].symbol, pairItems[0].exchange);
  const direction: SpreadDirection =
    config.spreadDirection === 'b_minus_a' ? 'b_minus_a' : 'a_minus_b';

  if (config.kind === 'spread_cumulative') {
    let accPct = 0;
    const points: TimeValuePoint[] = [{ time: rows[0].time, value: 0 }];
    for (let i = 1; i < rows.length; i++) {
      const dtHours = Math.min(24, Math.max(0, (rows[i].time - rows[i - 1].time) / 3600));
      const aprSpread = combinePairValue(rows[i].aprVals[0], rows[i].aprVals[1], direction);
      accPct += aprSpread * (dtHours / 24 / 365);
      points.push({ time: rows[i].time, value: accPct });
    }
    const legALabel = `${(pairItems[0].exchange || 'bybit').toUpperCase()}`;
    const legBLabel = `${(pairItems[1].exchange || 'bybit').toUpperCase()}`;
    const dirLabel =
      direction === 'b_minus_a'
        ? `Short ${legBLabel} − Long ${legALabel}`
        : `Short ${legALabel} − Long ${legBLabel}`;

    return {
      config,
      points,
      latestVal: accPct,
      latestPct: accPct,
      latestApr: accPct,
      priceScaleId: 'left',
      isCumulative: true,
      intervalsPerDay: baseIntervals,
      subtitle: dirLabel,
    };
  }

  const points: TimeValuePoint[] = [];
  let latestApr = 0;

  for (const r of rows) {
    let dispVal = 0;
    let aprVal = 0;
    if (config.kind === 'spread') {
      dispVal = combinePairValue(r.displayVals[0], r.displayVals[1], direction);
      aprVal = combinePairValue(r.aprVals[0], r.aprVals[1], direction);
    } else if (config.kind === 'sum') {
      dispVal = r.displayVals.reduce((a, b) => a + b, 0);
      aprVal = r.aprVals.reduce((a, b) => a + b, 0);
    } else {
      // average
      dispVal = r.displayVals.reduce((a, b) => a + b, 0) / r.displayVals.length;
      aprVal = r.aprVals.reduce((a, b) => a + b, 0) / r.aprVals.length;
    }
    points.push({ time: r.time, value: dispVal });
    latestApr = aprVal;
  }

  const latestVal = points.length > 0 ? points[points.length - 1].value : 0;
  const latestPct = scaleMode === 'apr' ? latestApr / (baseIntervals * 365) : latestVal;

  let subtitle = `${pool.length} curvas`;
  if (config.kind === 'spread') {
    const legALabel = (pairItems[0].exchange || 'bybit').toUpperCase();
    const legBLabel = (pairItems[1].exchange || 'bybit').toUpperCase();
    subtitle =
      direction === 'b_minus_a'
        ? `Short ${legBLabel} − Long ${legALabel}`
        : `Short ${legALabel} − Long ${legBLabel}`;
  } else if (normalizedTo8h) {
    subtitle += ' (eq. 8h)';
  }

  return {
    config,
    points,
    latestVal,
    latestPct,
    latestApr,
    priceScaleId: 'right',
    isCumulative: false,
    intervalsPerDay: baseIntervals,
    subtitle,
  };
}

export function computeAllIndicators(
  activeIndicators: ActiveIndicatorConfig[],
  seriesList: CompareSeriesItem[],
  getIntervalsPerDay: (symbol: string, exchange?: string) => number,
  scaleMode: ScaleMode
): ComputedIndicatorSeries[] {
  const byId = new Map<string, ActiveIndicatorConfig>();
  activeIndicators.forEach((cfg) => byId.set(cfg.id, cfg));

  const resolved = new Map<string, ComputedIndicatorSeries>();
  const visiting = new Set<string>();

  const resolveById = (id: string): ComputedIndicatorSeries | null => {
    if (resolved.has(id)) return resolved.get(id)!;
    if (visiting.has(id)) return null; // Cycle guard
    const cfg = byId.get(id);
    if (!cfg) return null;

    visiting.add(id);
    if (cfg.targetKey?.startsWith('ind:')) {
      resolveById(cfg.targetKey.slice(4));
    }
    const res = computeIndicatorSeries(
      cfg,
      seriesList,
      getIntervalsPerDay,
      scaleMode,
      resolved
    );
    visiting.delete(id);

    if (res && res.points.length > 0) {
      resolved.set(id, res);
      return res;
    }
    return null;
  };

  const out: ComputedIndicatorSeries[] = [];
  for (const cfg of activeIndicators) {
    const res = resolveById(cfg.id);
    if (res) out.push(res);
  }
  return out;
}
