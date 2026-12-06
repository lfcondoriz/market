export type ScaleMode = 'nominal' | 'apr';
export type TimeRangePreset = '7D' | '30D' | '90D' | '180D' | '1Y' | 'ALL';

export const TIME_RANGES: { id: TimeRangePreset; label: string; days: number | null }[] = [
  { id: '7D', label: '7D', days: 7 },
  { id: '30D', label: '30D', days: 30 },
  { id: '90D', label: '90D', days: 90 },
  { id: '180D', label: '180D', days: 180 },
  { id: '1Y', label: '1A', days: 365 },
  { id: 'ALL', label: 'Todo', days: null },
];

export const getSeriesKey = (s: { symbol: string; exchange?: string }) =>
  `${(s.exchange || 'bybit').toLowerCase()}_${s.symbol.toUpperCase()}`;

export function sanitizeChartData<T extends { time: any }>(data: T[]): T[] {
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

export interface FloatingTooltipState {
  x: number;
  y: number;
  symbol: string;
  exchange: string;
  displayName: string;
  color: string;
  ratePct: number;
  aprPct: number;
  time: number;
  isCumulative?: boolean;
}

export interface ArbitragePairInfo {
  base: string;
  higherExchange: string;
  lowerExchange: string;
  bybitApr: number;
  bingxApr: number;
  spreadApr: number;
}

export interface SpreadInfo {
  highestSymbol: string;
  lowestSymbol: string;
  spreadApr: number;
}

export interface CombinedSeriesData {
  points: { time: any; value: number }[];
  latestVal: number;
}

export type IndicatorKind =
  | 'sma'
  | 'ema'
  | 'mean'
  | 'bollinger'
  | 'cumulative'
  | 'spread'
  | 'spread_cumulative'
  | 'sum'
  | 'average';

export type SpreadDirection = 'a_minus_b' | 'b_minus_a';
export type MeanWindowUnit = 'days' | 'months' | 'years' | 'all';
export type MeanRenderMode = 'fixed' | 'rolling';
export type IndicatorLineStyle = 'solid' | 'dashed' | 'dotted';

export interface ActiveIndicatorConfig {
  id: string;
  kind: IndicatorKind;
  label: string;
  targetKey?: string;
  pairKeys?: [string, string];
  period?: number;
  windowValue?: number;
  windowUnit?: MeanWindowUnit;
  meanMode?: MeanRenderMode;
  stdMult?: number;
  spreadDirection?: SpreadDirection;
  color: string;
  lineStyle?: IndicatorLineStyle;
  lineWidth?: 1 | 2 | 3 | 4;
  visible: boolean;
}

export interface ComputedIndicatorSeries {
  config: ActiveIndicatorConfig;
  points: { time: number; value: number }[];
  secondaryPoints?: { time: number; value: number }[]; // e.g. Lower band for Bollinger
  latestVal: number;
  latestPct: number;
  latestApr: number;
  priceScaleId: 'right' | 'left';
  isCumulative: boolean;
  intervalsPerDay?: number;
  subtitle?: string;
}
