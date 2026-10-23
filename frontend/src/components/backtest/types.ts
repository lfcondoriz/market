export type ViewMode = 'chart' | 'equity' | 'trades';
export type TradeLabelMode = 'count' | 'prices' | 'none';

export interface SavedGridConfig {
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

export const formatDatetimeLocal = (d: Date): string => {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const h = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  return `${y}-${m}-${day}T${h}:${min}`;
};

export const toIsoString = (val?: string | null): string | null => {
  if (!val) return null;
  if (val.endsWith('Z')) return val;
  if (val.length === 16) return `${val}:00Z`;
  return `${val}Z`;
};
