export interface DividendItem {
  id: number;
  symbol: string;
  company_name?: string;
  bybit_symbol?: string;
  bingx_symbol?: string;
  quantfury_symbol?: string;
  asset_type: 'stock' | 'etf' | string;
  dividend_type: string;
  amount: number;
  currency: string;
  ex_dividend_date: string;
  record_date?: string;
  payment_date?: string;
  announcement_date?: string;
  indicated_annual_dividend?: number;
  dividend_yield_pct?: number;
  frequency?: string;
  is_projected?: boolean;
  bybit_price?: number;
  bybit_pnl_pct?: number;
  bybit_volume_24h?: number;
  bybit_status?: 'Trading' | 'Closed' | 'Suspended' | 'Delisted' | string;
  bybit_delisted_at?: string;
  bybit_scheduled_delist_at?: string;
  bybit_close_only_at?: string;
  bybit_delist_notice_url?: string;
  bingx_price?: number;
  bingx_pnl_pct?: number;
  bingx_volume_24h?: number;
  bingx_status?: 'Trading' | 'Closed' | 'Suspended' | 'Delisted' | string;
  bingx_delisted_at?: string;
  bingx_scheduled_delist_at?: string;
  bingx_close_only_at?: string;
  bingx_delist_notice_url?: string;
  quantfury_status?: 'Trading' | 'Delisted' | string;
  quantfury_delisted_at?: string;
  bybit_is_closed?: boolean;
  bingx_is_closed?: boolean;
  is_market_closed?: boolean;
  trading_regime?: '24_7' | 'market_hours' | 'paused' | 'suspended' | 'delisted' | string;
  trading_regime_label?: string;
  is_currently_open?: boolean;
  has_regime_changed?: boolean;
  regime_change_note?: string;
}

export interface SearchedAssetSummary {
  symbol: string;
  company_name?: string;
  bybit_symbol?: string;
  bingx_symbol?: string;
  quantfury_symbol?: string;
  total_recorded_payments: number;
  latest_dividend_date?: string;
  latest_dividend_amount?: number;
  dividend_yield_pct?: number;
  frequency?: string;
  status_note?: string;
  has_events_in_month: boolean;
}

export interface DividendCalendarResponse {
  start_date: string;
  end_date: string;
  total_events: number;
  bybit_events_count: number;
  bingx_events_count: number;
  bingx_active_count?: number;
  bingx_paused_count?: number;
  bingx_delisted_count?: number;
  quantfury_events_count?: number;
  projected_events_count?: number;
  is_stock_market_open?: boolean;
  stock_market_status?: string;
  stock_market_countdown?: string;
  stock_market_hours?: string;
  events: DividendItem[];
  by_date: Record<string, DividendItem[]>;
  search_asset_summary?: SearchedAssetSummary;
}

export interface DividendHistoryItem {
  ex_dividend_date: string;
  record_date?: string;
  payment_date?: string;
  announcement_date?: string;
  amount: number;
  dividend_type: string;
  currency: string;
  yield_pct?: number;
}

export interface DividendHistoryResponse {
  symbol: string;
  bybit_symbol?: string;
  bingx_symbol?: string;
  quantfury_symbol?: string;
  company_name?: string;
  current_yield_pct?: number;
  annualized_amount?: number;
  frequency?: string;
  total_recorded_payments: number;
  history: DividendHistoryItem[];
}

export type DividendViewMode = 'month' | 'week' | 'day' | 'list';
export type DividendScopeFilter = 'all' | 'bybit' | 'bingx' | 'quantfury';
export type DividendExchange = 'bybit' | 'bingx' | 'quantfury';
export type DividendTypeFilter = 'all' | 'cash' | 'etf' | 'special';

export type DividendColumnId =
  | 'symbol'
  | 'current_price'
  | 'volume_24h'
  | 'payout_per_investment'
  | 'company_name'
  | 'amount'
  | 'dividend_yield_pct'
  | 'indicated_annual_dividend'
  | 'ex_dividend_date'
  | 'announcement_date'
  | 'record_date'
  | 'payment_date'
  | 'frequency'
  | 'asset_type'
  | 'dividend_type'
  | 'exchanges'
  | 'actions';

export interface DividendColumnDef {
  id: DividendColumnId;
  label: string;
  description?: string;
  defaultVisible: boolean;
  sortable?: boolean;
}

export type SortDirection = 'asc' | 'desc';

export interface DividendSortConfig {
  field: DividendColumnId;
  direction: SortDirection;
}

export interface EconomicEvent {
  id: string;
  country: string;
  countryCodeIso: string;
  estimate: number | null;
  event: string;
  prev: number | null;
  date: number; // ms timestamp
  unit: string;
}

export interface EarningsEvent {
  id: string;
  shortName: string;
  date: number; // ms timestamp
  currency: string;
  epsActual: number | null;
  epsEstimate: number | null;
  hour: number;
}

export type InsightsSubTab = 'dividends' | 'earnings' | 'economic';

