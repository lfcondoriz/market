import type {
  DividendCalendarResponse,
  DividendHistoryResponse,
} from '../types/dividend';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8001/api/v1';

export interface DividendCalendarFilterParams {
  month?: string; // YYYY-MM
  start_date?: string; // YYYY-MM-DD
  end_date?: string; // YYYY-MM-DD
  only_bybit?: boolean;
  exchange?: string; // 'all' | 'bybit' | 'bingx'
  asset_type?: string;
  search?: string;
}

export async function fetchDividendCalendar(
  params: DividendCalendarFilterParams = {}
): Promise<DividendCalendarResponse> {
  const query = new URLSearchParams();

  if (params.month) query.append('month', params.month);
  if (params.start_date) query.append('start_date', params.start_date);
  if (params.end_date) query.append('end_date', params.end_date);
  if (params.exchange) query.append('exchange', params.exchange);
  else if (params.only_bybit !== undefined) query.append('only_bybit', String(params.only_bybit));
  if (params.asset_type && params.asset_type !== 'all') query.append('asset_type', params.asset_type);
  if (params.search && params.search.trim()) query.append('search', params.search.trim());

  const res = await fetch(`${API_BASE_URL}/dividends/calendar?${query.toString()}`);
  if (!res.ok) {
    throw new Error(`Error al obtener calendario de dividendos: ${res.statusText}`);
  }
  return await res.json();
}

export async function fetchSymbolDividendHistory(
  symbol: string
): Promise<DividendHistoryResponse> {
  const res = await fetch(`${API_BASE_URL}/dividends/history/${encodeURIComponent(symbol)}`);
  if (!res.ok) {
    throw new Error(`Error al obtener historial de dividendos para ${symbol}: ${res.statusText}`);
  }
  return await res.json();
}

export async function syncDividendsMonth(month: string): Promise<any> {
  const res = await fetch(`${API_BASE_URL}/dividends/sync?month=${encodeURIComponent(month)}`, {
    method: 'POST',
  });
  if (!res.ok) {
    throw new Error(`Error al sincronizar dividendos del mes ${month}: ${res.statusText}`);
  }
  return await res.json();
}

export async function syncQuantfuryDividends(month?: string): Promise<any> {
  const url = month
    ? `${API_BASE_URL}/dividends/sync-quantfury?month=${encodeURIComponent(month)}`
    : `${API_BASE_URL}/dividends/sync-quantfury`;
  const res = await fetch(url, { method: 'POST' });
  if (!res.ok) {
    throw new Error(`Error al sincronizar Quantfury: ${res.statusText}`);
  }
  return await res.json();
}

export async function fetchEconomicCalendar(): Promise<import('../types/dividend').EconomicEvent[]> {
  const res = await fetch(`${API_BASE_URL}/dividends/quantfury/economic-calendar`);
  if (!res.ok) {
    throw new Error(`Error al obtener calendario económico: ${res.statusText}`);
  }
  const json = await res.json();
  return json.data || [];
}

export async function fetchEarningsCalendar(
  fromDate?: string,
  toDate?: string
): Promise<import('../types/dividend').EarningsEvent[]> {
  const query = new URLSearchParams();
  if (fromDate) query.append('from_date', fromDate);
  if (toDate) query.append('to_date', toDate);

  const res = await fetch(`${API_BASE_URL}/dividends/quantfury/earnings-calendar?${query.toString()}`);
  if (!res.ok) {
    throw new Error(`Error al obtener calendario de resultados: ${res.statusText}`);
  }
  const json = await res.json();
  return json.data || [];
}

