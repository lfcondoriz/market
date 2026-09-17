export interface DividendItem {
  id: number;
  symbol: string;
  company_name?: string;
  bybit_symbol?: string;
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
}

export interface DividendCalendarResponse {
  start_date: string;
  end_date: string;
  total_events: number;
  bybit_events_count: number;
  events: DividendItem[];
  by_date: Record<string, DividendItem[]>;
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
  company_name?: string;
  current_yield_pct?: number;
  annualized_amount?: number;
  frequency?: string;
  total_recorded_payments: number;
  history: DividendHistoryItem[];
}

export type DividendViewMode = 'month' | 'week' | 'day' | 'list';
export type DividendScopeFilter = 'all' | 'bybit';
export type DividendTypeFilter = 'all' | 'cash' | 'etf' | 'special';
