import type {
  ArbitrageResponse,
  BybitCategory,
  CrossArbitrageResponse,
  CustomWatchlist,
  ExecutionMode,
  FundingRateHistoryResponse,
  GridBacktestRequest,
  GridBacktestResponse,
  InstrumentItem,
  KlineResponse,
  MarketSummaryResponse,
  Timeframe,
} from '../types';

export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8001/api/v1';

export async function fetchInstruments(
  category: BybitCategory = 'linear',
  search?: string,
  symbolType?: string,
  limit: number = 4000,
  exchange?: string
): Promise<InstrumentItem[]> {
  const params = new URLSearchParams({
    category,
    limit: limit.toString(),
  });
  if (search) params.append('search', search);
  if (symbolType && symbolType !== 'all') params.append('symbol_type', symbolType);
  if (exchange && exchange !== 'all') params.append('exchange', exchange);

  const res = await fetch(`${API_BASE_URL}/instruments?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`Error fetching instruments: ${res.statusText}`);
  }
  const data = await res.json();
  // Backend returns PaginatedResponse with 'items'
  return data.items || data.data || [];
}

export async function fetchInstrumentDetail(symbol: string, exchange?: string): Promise<InstrumentItem | null> {
  try {
    const params = new URLSearchParams();
    if (exchange && exchange !== 'all') params.append('exchange', exchange);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await fetch(`${API_BASE_URL}/instruments/${symbol}${qs}`);
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    console.error('Error fetching instrument detail:', err);
    return null;
  }
}

export async function fetchKlines(
  symbol: string,
  interval: Timeframe = '1',
  category: BybitCategory = 'linear',
  limit: number = 1000,
  exchange: string = 'bybit',
  endTime?: string,
  startTime?: string
): Promise<KlineResponse> {
  const params = new URLSearchParams({
    category,
    interval,
    limit: limit.toString(),
    ascending: 'true',
    exchange: exchange.toLowerCase(),
  });
  if (endTime) params.append('end_time', endTime);
  if (startTime) params.append('start_time', startTime);

  const res = await fetch(`${API_BASE_URL}/klines/${symbol}?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`Error fetching klines: ${res.statusText}`);
  }
  return await res.json();
}

export async function fetchFundingRateHistory(
  symbol: string,
  category: BybitCategory = 'linear',
  limit: number = 10000,
  exchange: string = 'bybit'
): Promise<FundingRateHistoryResponse> {
  const cleanSym = symbol.trim().toUpperCase();
  const effectiveExchange = exchange || (cleanSym.includes('-') ? 'bingx' : 'bybit');
  const params = new URLSearchParams({
    category,
    limit: limit.toString(),
    exchange: effectiveExchange,
  });

  const res = await fetch(`${API_BASE_URL}/funding-rates/${encodeURIComponent(cleanSym)}?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`Error fetching funding rates: ${res.statusText}`);
  }
  return await res.json();
}

export async function fetchMarketSummary(
  category: BybitCategory = 'linear',
  exchange: string = 'all'
): Promise<MarketSummaryResponse> {
  const params = new URLSearchParams({ category, exchange });
  const res = await fetch(`${API_BASE_URL}/funding-rates/summary?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`Error fetching market summary: ${res.statusText}`);
  }
  return await res.json();
}

export async function fetchFundingArbitrage(
  symbol: string = 'BTC',
  category: BybitCategory = 'linear',
  days: number = 90
): Promise<any> {
  const params = new URLSearchParams({
    symbol,
    category,
    days: days.toString(),
  });
  const res = await fetch(`${API_BASE_URL}/funding-rates/arbitrage/spread?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`Error fetching funding arbitrage spread: ${res.statusText}`);
  }
  return await res.json();
}

// ---------------------------------------------------------------------------
// Watchlist Management API
// ---------------------------------------------------------------------------

export async function fetchWatchlists(): Promise<CustomWatchlist[]> {
  const res = await fetch(`${API_BASE_URL}/watchlists`);
  if (!res.ok) {
    throw new Error(`Error al obtener listas: ${res.statusText}`);
  }
  return await res.json();
}

export async function createWatchlist(
  name: string,
  symbols: string[] = [],
  color?: string
): Promise<CustomWatchlist> {
  const res = await fetch(`${API_BASE_URL}/watchlists`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, symbols, color }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || 'Error al crear lista');
  }
  return await res.json();
}

export async function updateWatchlist(
  id: number,
  name?: string,
  color?: string
): Promise<CustomWatchlist> {
  const res = await fetch(`${API_BASE_URL}/watchlists/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, color }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || 'Error al actualizar lista');
  }
  return await res.json();
}

export async function deleteWatchlist(id: number): Promise<{ success: boolean }> {
  const res = await fetch(`${API_BASE_URL}/watchlists/${id}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || 'Error al eliminar lista');
  }
  return await res.json();
}

export async function addSymbolToWatchlist(
  id: number,
  symbol: string
): Promise<CustomWatchlist> {
  const res = await fetch(`${API_BASE_URL}/watchlists/${id}/symbols`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbol }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || 'Error al agregar símbolo');
  }
  return await res.json();
}

export async function addSymbolsBatchToWatchlist(
  id: number,
  symbols: string[]
): Promise<CustomWatchlist> {
  const res = await fetch(`${API_BASE_URL}/watchlists/${id}/symbols/batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbols }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || 'Error al agregar símbolos en lote');
  }
  return await res.json();
}

export async function removeSymbolFromWatchlist(
  id: number,
  symbol: string
): Promise<CustomWatchlist> {
  const res = await fetch(`${API_BASE_URL}/watchlists/${id}/symbols/${symbol}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || 'Error al quitar símbolo');
  }
  return await res.json();
}

export interface SyncStatusResponse {
  scheduler: {
    running: boolean;
    timezone: string;
    jobs_count: number;
    jobs: Array<{
      id: string;
      name: string;
      next_run_time: string | null;
      trigger: string;
    }>;
  };
  health: Record<
    string,
    {
      pipeline_name: string;
      exchange: string;
      last_status: string;
      last_run_at: string | null;
      duration_ms: number;
      records_inserted: number;
      error_message: string | null;
    }
  >;
  recent_runs: Array<{
    id: number;
    pipeline_name: string;
    exchange: string;
    status: string;
    trigger_type: string;
    records_inserted: number;
    duration_ms: number;
    started_at: string | null;
    finished_at: string | null;
    error_message: string | null;
  }>;
}

export async function fetchSyncStatus(): Promise<SyncStatusResponse> {
  const res = await fetch(`${API_BASE_URL}/sync/status`);
  if (!res.ok) {
    throw new Error(`Failed to fetch sync status: ${res.statusText}`);
  }
  return await res.json();
}

export async function triggerPipelineSync(pipeline: string = 'funding', exchange: string = 'all'): Promise<any> {
  const res = await fetch(`${API_BASE_URL}/sync/trigger`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pipeline, exchange }),
  });
  if (!res.ok) {
    throw new Error(`Failed to trigger sync: ${res.statusText}`);
  }
  return await res.json();
}

export async function runGridBacktest(params: GridBacktestRequest): Promise<GridBacktestResponse> {
  const res = await fetch(`${API_BASE_URL}/backtest/grid`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const errorData = await res.json().catch(() => null);
    throw new Error(errorData?.detail || `Error en backtest: ${res.statusText}`);
  }
  return await res.json();
}

export async function fetchArbitragePoc(
  capital: number = 10000,
  referralDiscountPct: number = 45,
  category: string = 'all'
): Promise<ArbitrageResponse> {
  const params = new URLSearchParams({
    capital: capital.toString(),
    referral_discount_pct: referralDiscountPct.toString(),
    category,
  });
  const res = await fetch(`${API_BASE_URL}/arbitrage/poc?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`Error al obtener datos de arbitraje: ${res.statusText}`);
  }
  return await res.json();
}

export async function fetchCrossArbitrage(
  capital: number = 10000,
  leverage: number = 1,
  mode: ExecutionMode = 'market',
  exchangePair: string = 'best_global',
  excludedExchanges: string[] = [],
  category: string = 'all',
  referralDiscountPct: number = 45,
  forceRefresh: boolean = false
): Promise<CrossArbitrageResponse> {
  const params = new URLSearchParams({
    capital: capital.toString(),
    leverage: leverage.toString(),
    mode,
    exchange_pair: exchangePair,
    category,
    referral_discount_pct: referralDiscountPct.toString(),
  });
  if (excludedExchanges.length > 0) {
    params.append('excluded_exchanges', excludedExchanges.join(','));
  }
  if (forceRefresh) {
    params.append('force_refresh', 'true');
  }
  const res = await fetch(`${API_BASE_URL}/arbitrage/cross-exchange?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`Error al obtener arbitraje general: ${res.statusText}`);
  }
  return await res.json();
}

export interface DelistingImpactedDividend {
  symbol: string;
  ex_date: string;
  amount: number;
}

export interface DelistingAnnouncementItem {
  exchange: 'bingx' | 'bybit' | string;
  product_type: string;
  title: string;
  url: string;
  symbols: string[];
  phase: 'close_only' | 'upcoming' | 'notice' | 'delisted' | string;
  countdown: string;
  release_at: string | null;
  close_only_at: string | null;
  scheduled_delist_at: string | null;
  impacted_dividends: DelistingImpactedDividend[];
  in_watchlist: string[];
}

export interface DelistingAnnouncementsResponse {
  updated_at: string;
  upcoming_count: number;
  close_only_count: number;
  items: DelistingAnnouncementItem[];
}

export async function fetchDelistingAnnouncements(
  forceRefresh: boolean = false
): Promise<DelistingAnnouncementsResponse> {
  const qs = forceRefresh ? '?force_refresh=true' : '';
  const res = await fetch(`${API_BASE_URL}/announcements/delistings${qs}`);
  if (!res.ok) {
    throw new Error(`Error fetching delisting announcements: ${res.statusText}`);
  }
  return await res.json();
}



