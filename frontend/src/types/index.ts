export type BybitCategory = 'linear' | 'spot' | 'inverse';

export type ExchangeId = 'all' | 'bybit' | 'bingx' | 'binance' | 'hyperliquid';

export type Timeframe = '1' | '3' | '5' | '15' | '30' | '60' | '120' | '240' | 'D' | 'W' | 'M';

export interface InstrumentItem {
  symbol: string;
  category: string;
  contract_type: string;
  status: string;
  base_coin: string;
  quote_coin: string;
  exchange?: 'bybit' | 'bingx' | 'binance' | 'hyperliquid' | string;
  symbol_type?: string;
  display_name?: string;
  api_symbol?: string;
  delisted_at?: string | null;
  scheduled_delist_at?: string | null;
  close_only_at?: string | null;
  delist_notice_url?: string | null;
  min_price?: string;
  max_price?: string;
  tick_size?: string;
  funding_interval?: number;
}

export interface KlinePoint {
  time: number; // Unix timestamp in seconds
  timestamp_iso: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  turnover?: number | null;
}

export interface KlineResponse {
  category: string;
  symbol: string;
  interval: string;
  count: number;
  data: KlinePoint[];
}

export interface FundingRatePoint {
  time: number; // Unix timestamp in seconds
  timestamp_iso: string;
  value: number;
  funding_rate?: number;
  funding_rate_percentage: number;
  exchange?: string;
}

export interface FundingRateHistoryResponse {
  exchange?: string;
  category: string;
  symbol: string;
  count: number;
  data: FundingRatePoint[];
}

export interface FundingRateSummaryItem {
  exchange?: 'bybit' | 'bingx' | 'binance' | 'hyperliquid' | string;
  symbol: string;
  category: string;
  symbol_type?: string;
  display_name?: string;
  api_symbol?: string;
  delisted_at?: string | null;
  scheduled_delist_at?: string | null;
  close_only_at?: string | null;
  delist_notice_url?: string | null;

  // Market live ticker metrics
  last_price?: number;
  price_24h_pct?: number;
  turnover_24h?: number; // 24h Volume in USDT
  volume_24h?: number; // 24h Volume in Base Coin
  open_interest?: number; // Contracts
  open_interest_value?: number; // OI in USDT
  oi_vol_ratio?: number; // Ratio OI / 24h Turnover
  is_market_closed?: boolean; // True when contract is outside trading hours and price is from last close
  funding_interval?: number; // Minutes between settlements (e.g. 480 for 8h, 240 for 4h, 60 for 1h)

  // Live estimated rate
  live_funding_rate?: number;
  live_funding_rate_pct?: number;
  live_annualized_apr_pct?: number;

  // Settled 8h rate
  settled_funding_rate?: number;
  settled_funding_rate_pct?: number;
  settled_annualized_apr_pct?: number;

  // Historical aggregations from database
  sum_7d_pct?: number;
  sum_30d_pct?: number;
  sum_90d_pct?: number;
  sum_180d_pct?: number;
  sum_1y_pct?: number;
  sum_total_pct?: number;
  avg_7d_pct?: number;
  avg_30d_pct?: number;
  avg_90d_pct?: number;
  avg_180d_pct?: number;
  avg_1y_pct?: number;
  avg_total_pct?: number;
  history_count?: number;

  // Quality & Risk Analytics
  pos_count?: number;
  neg_count?: number;
  zero_count?: number;
  pos_ratio_pct?: number;
  history_days?: number;
  funding_stddev?: number;
  stability_score?: number;
  break_even_days?: number;

  // Predictive Microstructure & Carry Metrics
  median_7d_pct?: number;
  median_30d_pct?: number;
  decay_ratio?: number;
  funding_trend?: 'ACCELERATING' | 'STEADY' | 'DECAYING' | 'REVERSAL_RISK' | string;
  carry_quality_score?: number;
  breakeven_hours?: number;
  recent_24h_sum_pct?: number;
  recent_3d_sum_pct?: number;

  // Compatibility fields
  latest_funding_rate: number;
  latest_funding_rate_pct: number;
  annualized_apr_pct: number;
  next_funding_time?: string;
  last_updated: string;
}

export interface MarketSummaryResponse {
  exchange?: string;
  total_symbols: number;
  average_funding_rate_pct?: number;
  average_apr_pct?: number;
  top_positive: FundingRateSummaryItem[];
  top_negative: FundingRateSummaryItem[];
  items?: FundingRateSummaryItem[];
}

export interface CompareItemState {
  symbol: string;
  color: string;
  visible: boolean;
  exchange?: 'bybit' | 'bingx' | 'binance' | 'hyperliquid' | string;
}

export interface CompareSeriesItem {
  symbol: string;
  color: string;
  visible: boolean;
  data: FundingRatePoint[];
  loading: boolean;
  latestPct?: number;
  latestApr?: number;
  exchange?: 'bybit' | 'bingx' | 'binance' | 'hyperliquid' | string;
}

export interface ArbitrageLeg {
  exchange: string;
  symbol: string;
  last_price?: number | null;
  live_funding_rate_pct: number;
  live_annualized_apr_pct: number;
  settled_funding_rate_pct?: number | null;
  settled_annualized_apr_pct?: number | null;
  avg_30d_pct?: number | null;
  next_funding_time?: string | null;
}

export interface ArbitrageSpreadPoint {
  time: number;
  timestamp_iso: string;
  bybit_rate_pct?: number | null;
  bingx_rate_pct?: number | null;
  spread_pct: number;
  spread_apr_pct: number;
}

export interface FundingArbitrageResponse {
  base_asset: string;
  bybit_symbol: string;
  bingx_symbol: string;
  bybit_leg: ArbitrageLeg;
  bingx_leg: ArbitrageLeg;
  live_spread_pct: number;
  live_spread_apr_pct: number;
  recommended_strategy: string;
  historical_spread: ArbitrageSpreadPoint[];
}

export type ActiveTabMode = 'chart' | 'compare' | 'scanner' | 'dividends' | 'backtest' | 'arbitrage';

export interface GridBacktestRequest {
  symbol: string;
  exchange?: string;
  category?: BybitCategory;
  interval?: string;
  start_date?: string | null;
  end_date?: string | null;
  min_price: number;
  max_price: number;
  grid_levels: number;
  grid_type?: 'arithmetic' | 'geometric';
  usd_balance: number;
  maker_fee?: number;
  taker_fee?: number;
}

export interface GridTradeItem {
  time: number;
  timestamp_iso: string;
  trade_type: 'buy' | 'sell';
  grid_level: number;
  price: number;
  amount_usd: number;
  qty_coin: number;
  fee_usd: number;
  profit_usd?: number | null;
  cumulative_profit_usd: number;
}

export interface GridEquityPoint {
  time: number;
  timestamp_iso: string;
  equity_usd: number;
  hodl_equity_usd: number;
  price: number;
}

export interface GridBacktestSummary {
  initial_balance: number;
  final_balance: number;
  total_net_profit: number;
  total_net_profit_pct: number;
  grid_realized_profit: number;
  floating_pnl: number;
  hodl_profit: number;
  hodl_profit_pct: number;
  alpha_vs_hodl_pct: number;
  apr_pct: number;
  max_drawdown_pct: number;
  win_rate_pct: number;
  total_trades: number;
  buy_trades: number;
  sell_trades: number;
  total_fees: number;
  start_price: number;
  end_price: number;
  candles_evaluated: number;
  duration_days: number;
}

export interface GridBacktestResponse {
  symbol: string;
  exchange: string;
  interval: string;
  summary: GridBacktestSummary;
  grid_prices: number[];
  trades: GridTradeItem[];
  equity_curve: GridEquityPoint[];
  candles: KlinePoint[];
}

export type ScreenerColumnId =
  | 'symbol'
  | 'exchange'
  | 'last_price'
  | 'price_24h_pct'
  | 'live_rate'
  | 'settled_rate'
  | 'funding_interval'
  | 'turnover_24h'
  | 'volume_24h'
  | 'open_interest_value'
  | 'oi_vol_ratio'
  | 'sum_7d'
  | 'sum_30d'
  | 'sum_90d'
  | 'sum_180d'
  | 'sum_1y'
  | 'sum_total'
  | 'avg_7d'
  | 'avg_30d'
  | 'avg_90d'
  | 'avg_180d'
  | 'avg_1y'
  | 'avg_total'
  | 'pos_ratio'
  | 'history_days'
  | 'stability_score'
  | 'break_even_days'
  | 'carry_score'
  | 'funding_trend'
  | 'median_7d'
  | 'breakeven_hours'
  | 'status'
  | 'actions';

export interface CustomWatchlist {
  id: number;
  name: string;
  is_default: boolean;
  color?: string | null;
  created_at: string;
  updated_at: string;
  symbols: string[];
  count: number;
}

export interface ArbitrageItem {
  symbol: string;
  asset_name: string;
  exchange: 'bingx' | 'bybit' | 'hyperliquid';
  perp_symbol: string;
  qf_symbol: string;
  perp_bid: number;
  perp_ask: number;
  perp_last: number;
  qf_bid: number;
  qf_ask: number;
  qf_last: number;
  funding_rate_pct: number;
  next_funding_time_ms?: number | null;
  funding_countdown: string;
  funding_interval_hours: number;
  spread_in_usd: number;
  spread_out_usd: number;
  spread_total_usd: number;
  spread_total_pct: number;
  fee_exchange_pct: number;
  fee_total_usd: number;
  funding_1c_usd: number;
  net_1c_usd: number;
  net_1c_pct: number;
  funding_3c_usd: number;
  net_3c_usd: number;
  net_3c_pct: number;
  breakeven_cycles: number;
  is_profitable_1c: boolean;
  is_profitable_3c: boolean;
  category?: string;
  strategy_direction?: string;
  direction_label?: string;
  capital_usd: number;
  units: number;
  total_funding_1c_usd?: number;
  total_net_1c_usd: number;
  total_net_3c_usd: number;

  // Predictive & Carry Health Fields
  median_7d_pct?: number | null;
  funding_trend?: string | null;
  trend_label?: string | null;
  projected_net_3c_usd?: number | null;
}

export interface ArbitrageResponse {
  items: ArbitrageItem[];
  capital_usd: number;
  referral_discount_pct: number;
  category?: string;
  stock_market_status?: string;
  is_stock_market_open?: boolean;
  total_catalog_pairs?: number;
  qf_source?: string;
  updated_at: string;
}

export type ExecutionMode = 'market' | 'limit';

export interface CrossArbitrageLeg {
  exchange: 'bybit' | 'bingx' | 'hyperliquid' | 'binance' | 'quantfury' | string;
  action: 'LONG' | 'SHORT';
  symbol: string;
  price_in: number;
  price_out: number;
  bid: number;
  ask: number;
  last_price: number;
  funding_rate_pct: number;
  funding_interval_hours: number;
  next_funding_time_ms?: number | null;
  funding_countdown: string;
  fee_rate_pct: number;
  margin_usd: number;
  notional_usd: number;
  liq_price?: number | null;
}

export interface CrossArbitrageItem {
  id: string;
  canonical_symbol: string;
  asset_name: string;
  category: string;
  execution_mode: ExecutionMode;

  long_leg: CrossArbitrageLeg;
  short_leg: CrossArbitrageLeg;
  direction_label: string;

  ref_price: number;
  basis_in_pct: number;
  spread_total_pct: number;
  spread_total_usd: number;

  funding_spread_8h_pct: number;
  funding_spread_24h_pct: number;
  funding_spread_apr_pct: number;

  fee_total_usd: number;
  fee_total_pct: number;

  net_8h_usd: number;
  net_8h_pct: number;
  net_24h_usd: number;
  net_24h_pct: number;
  net_72h_usd: number;
  net_72h_pct: number;

  capital_usd: number;
  leverage: number;
  units: number;
  total_net_8h_usd: number;
  total_net_24h_usd: number;
  total_net_72h_usd: number;

  breakeven_hours: number;
  breakeven_cycles_8h: number;
  is_profitable_8h: boolean;
  is_profitable_24h: boolean;

  safety_buffer_pct: number;

  median_7d_pct?: number | null;
  funding_trend?: string | null;
  trend_label?: string | null;

  has_upcoming_dividend?: boolean;
  dividend_amount?: number | null;
  ex_dividend_date?: string | null;
}

export interface CrossArbitrageResponse {
  items: CrossArbitrageItem[];
  capital_usd: number;
  leverage: number;
  execution_mode: ExecutionMode;
  exchange_pair: string;
  excluded_exchanges: string[];
  category: string;
  referral_discount_pct: number;
  total_opportunities: number;
  best_apr?: number | null;
  best_net_24h_usd?: number | null;
  stock_market_status?: string;
  is_stock_market_open?: boolean;
  updated_at: string;
}

