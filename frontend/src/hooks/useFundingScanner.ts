import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useMarket } from '../context/MarketContext';
import { fetchMarketSummary } from '../services/api';
import { useBybitMultiTickers } from './useBybitMultiTickers';
import { useBingXMultiTickers } from './useBingXMultiTickers';
import { DEFAULT_VISIBLE_COLUMNS } from '../constants/screenerColumns';
import type { AssetCategoryFilter } from '../constants/categories';
import type { ExchangeId, MarketSummaryResponse, ScreenerColumnId } from '../types';

export type StrategyFilter = 'all' | 'high_positive' | 'negative' | 'neutral';
export type SortDirection = 'asc' | 'desc';

export function useFundingScanner() {
  const { customWatchlists } = useMarket();

  const [summary, setSummary] = useState<MarketSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Column Customization State with localStorage persistence
  const [visibleColumns, setVisibleColumns] = useState<ScreenerColumnId[]>(() => {
    try {
      const saved = localStorage.getItem('market_screener_cols_v2');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          if (!parsed.includes('funding_interval')) {
            const idx = parsed.indexOf('settled_rate');
            if (idx !== -1) {
              parsed.splice(idx + 1, 0, 'funding_interval');
            } else {
              parsed.push('funding_interval');
            }
          }
          return parsed;
        }
      }
    } catch (e) {
      console.warn('Failed to parse saved columns:', e);
    }
    return DEFAULT_VISIBLE_COLUMNS;
  });

  const [isColumnModalOpen, setIsColumnModalOpen] = useState(false);

  // Filters & Sorting state with F5 Persistence
  const [categoryFilter, setCategoryFilterState] = useState<AssetCategoryFilter>(() => {
    try {
      const saved = localStorage.getItem('market_scanner_cat_filter') as AssetCategoryFilter;
      if (saved) return saved;
    } catch (e) {}
    return 'all';
  });

  const [strategyFilter, setStrategyFilterState] = useState<StrategyFilter>(() => {
    try {
      const saved = localStorage.getItem('market_scanner_strat_filter') as StrategyFilter;
      if (saved) return saved;
    } catch (e) {}
    return 'all';
  });

  const [searchQuery, setSearchQuery] = useState('');

  const [sortColumn, setSortColumnState] = useState<ScreenerColumnId>(() => {
    try {
      const saved = localStorage.getItem('market_scanner_sort_col') as ScreenerColumnId;
      if (saved) return saved;
    } catch (e) {}
    return 'live_rate';
  });

  const [sortDirection, setSortDirectionState] = useState<SortDirection>(() => {
    try {
      const saved = localStorage.getItem('market_scanner_sort_dir') as SortDirection;
      if (saved) return saved;
    } catch (e) {}
    return 'desc';
  });

  const setCategoryFilter = (cat: AssetCategoryFilter) => {
    // If user selects non-crypto category ('stock', 'etf', 'commodity') while filtered on crypto-only exchanges
    if (cat !== 'all' && cat !== 'crypto' && (exchangeFilter === 'hyperliquid' || exchangeFilter === 'binance')) {
      setExchangeFilterState('all');
      try {
        localStorage.setItem('market_scanner_exchange_filter', 'all');
      } catch (e) {}
    }
    setCategoryFilterState(cat);
    try {
      localStorage.setItem('market_scanner_cat_filter', cat);
    } catch (e) {}
  };

  const setStrategyFilter = (strat: StrategyFilter) => {
    setStrategyFilterState(strat);
    try {
      localStorage.setItem('market_scanner_strat_filter', strat);
    } catch (e) {}
  };

  // Exchange Filter state with F5 Persistence
  const [exchangeFilter, setExchangeFilterState] = useState<ExchangeId>(() => {
    try {
      const saved = localStorage.getItem('market_scanner_exchange_filter') as ExchangeId;
      if (saved && ['all', 'bybit', 'bingx', 'binance', 'hyperliquid'].includes(saved)) return saved;
    } catch (e) {}
    return 'all';
  });

  const setExchangeFilter = (ex: ExchangeId) => {
    // If switching to crypto-only exchange while non-crypto category is selected, reset category to 'all'
    if ((ex === 'hyperliquid' || ex === 'binance') && (categoryFilter === 'stock' || categoryFilter === 'etf' || categoryFilter === 'commodity')) {
      setCategoryFilterState('all');
      try {
        localStorage.setItem('market_scanner_cat_filter', 'all');
      } catch (e) {}
    }
    setExchangeFilterState(ex);
    try {
      localStorage.setItem('market_scanner_exchange_filter', ex);
    } catch (e) {}
  };

  const [selectedWatchlistFilter, setSelectedWatchlistFilterState] = useState<string>(() => {
    try {
      return localStorage.getItem('market_scanner_wl_filter') || 'all';
    } catch (e) {
      return 'all';
    }
  });

  const [addToListSymbol, setAddToListSymbol] = useState<string | null>(null);

  const setSelectedWatchlistFilter = (wlId: string) => {
    setSelectedWatchlistFilterState(wlId);
    try {
      localStorage.setItem('market_scanner_wl_filter', wlId);
    } catch (e) {}
  };

  const updateVisibleColumns = (newCols: ScreenerColumnId[]) => {
    setVisibleColumns(newCols);
    try {
      localStorage.setItem('market_screener_cols_v2', JSON.stringify(newCols));
    } catch (e) {
      console.warn('Failed to save columns to localStorage:', e);
    }
  };

  const toggleColumn = (colId: ScreenerColumnId) => {
    if (visibleColumns.includes(colId)) {
      updateVisibleColumns(visibleColumns.filter((c) => c !== colId));
    } else {
      updateVisibleColumns([...visibleColumns, colId]);
    }
  };

  const loadData = async (isBackground = false) => {
    try {
      if (!isBackground) setLoading(true);
      setError(null);
      const data = await fetchMarketSummary('linear', exchangeFilter);
      setSummary(data);
    } catch (err: any) {
      if (!isBackground) setError(err.message || 'Error cargando resumen de funding');
    } finally {
      if (!isBackground) setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const interval = window.setInterval(() => {
      loadData(true);
    }, 45000);
    return () => window.clearInterval(interval);
  }, [exchangeFilter]);

  // Filter items based on category, watchlist, and search
  const filteredBaseItems = useMemo(() => {
    if (!summary?.items) return [];

    const q = searchQuery.toLowerCase().trim();

    // Custom watchlist filter check
    const targetWl =
      selectedWatchlistFilter === 'all'
        ? null
        : customWatchlists.find((w) => w.id === parseInt(selectedWatchlistFilter, 10));
    const targetSymSet = targetWl
      ? new Set(targetWl.symbols.map((s) => s.toUpperCase()))
      : null;

    return summary.items.filter((item) => {
      // 0. Exchange Filter
      if (exchangeFilter !== 'all') {
        const itemExchange = item.exchange || (item.symbol.includes('-') ? 'bingx' : 'bybit');
        if (itemExchange !== exchangeFilter) {
          return false;
        }
      }

      // 1. Custom Watchlist Filter
      if (targetSymSet && !targetSymSet.has(item.symbol.toUpperCase())) {
        return false;
      }

      // 2. Category Filter
      const symType = item.symbol_type?.toLowerCase() || '';
      if (categoryFilter === 'crypto') {
        if (symType && symType !== 'crypto' && symType !== 'uncategorized' && symType !== 'innovation' && symType !== 'adventure') return false;
      } else if (categoryFilter === 'stock') {
        if (symType !== 'stock' && symType !== 'xstocks') return false;
      } else if (categoryFilter === 'etf') {
        if (symType !== 'etf') return false;
      } else if (categoryFilter === 'commodity') {
        if (symType !== 'commodity') return false;
      }

      // 3. Search Query
      if (
        q &&
        !item.symbol.toLowerCase().includes(q) &&
        (!item.display_name || !item.display_name.toLowerCase().includes(q))
      ) {
        return false;
      }

      return true;
    });
  }, [summary, exchangeFilter, categoryFilter, searchQuery, selectedWatchlistFilter, customWatchlists]);

  // Stable sorting and strategy filtering computed on snapshot
  const sortedItems = useMemo(() => {
    return filteredBaseItems
      .filter((item) => {
        const effectiveApr = item.live_annualized_apr_pct ?? item.annualized_apr_pct ?? 0;
        if (strategyFilter === 'high_positive') {
          if (effectiveApr < 15) return false;
        } else if (strategyFilter === 'negative') {
          if (effectiveApr >= 0) return false;
        } else if (strategyFilter === 'neutral') {
          if (effectiveApr < 0 || effectiveApr > 10) return false;
        }
        return true;
      })
      .sort((a, b) => {
        let valA = 0;
        let valB = 0;

        switch (sortColumn) {
          case 'symbol':
            return sortDirection === 'desc'
              ? -a.symbol.localeCompare(b.symbol)
              : a.symbol.localeCompare(b.symbol);

          case 'exchange': {
            const exA = a.exchange || (a.symbol.includes('-') ? 'bingx' : 'bybit');
            const exB = b.exchange || (b.symbol.includes('-') ? 'bingx' : 'bybit');
            return sortDirection === 'desc' ? -exA.localeCompare(exB) : exA.localeCompare(exB);
          }

          case 'last_price':
            valA = a.last_price ?? 0;
            valB = b.last_price ?? 0;
            break;

          case 'price_24h_pct':
            valA = a.price_24h_pct ?? 0;
            valB = b.price_24h_pct ?? 0;
            break;

          case 'live_rate':
            valA = a.live_funding_rate_pct ?? a.latest_funding_rate_pct ?? 0;
            valB = b.live_funding_rate_pct ?? b.latest_funding_rate_pct ?? 0;
            break;

          case 'settled_rate':
            valA = a.settled_funding_rate_pct ?? a.latest_funding_rate_pct ?? 0;
            valB = b.settled_funding_rate_pct ?? b.latest_funding_rate_pct ?? 0;
            break;

          case 'funding_interval':
            valA = a.funding_interval ?? 480;
            valB = b.funding_interval ?? 480;
            break;

          case 'turnover_24h':
            valA = a.turnover_24h ?? 0;
            valB = b.turnover_24h ?? 0;
            break;

          case 'volume_24h':
            valA = a.volume_24h ?? 0;
            valB = b.volume_24h ?? 0;
            break;

          case 'open_interest_value':
            valA = a.open_interest_value ?? 0;
            valB = b.open_interest_value ?? 0;
            break;

          case 'oi_vol_ratio':
            valA = a.oi_vol_ratio ?? 0;
            valB = b.oi_vol_ratio ?? 0;
            break;

          case 'sum_7d':
            valA = a.sum_7d_pct ?? 0;
            valB = b.sum_7d_pct ?? 0;
            break;

          case 'sum_30d':
            valA = a.sum_30d_pct ?? 0;
            valB = b.sum_30d_pct ?? 0;
            break;

          case 'sum_90d':
            valA = a.sum_90d_pct ?? 0;
            valB = b.sum_90d_pct ?? 0;
            break;

          case 'sum_180d':
            valA = a.sum_180d_pct ?? 0;
            valB = b.sum_180d_pct ?? 0;
            break;

          case 'sum_1y':
            valA = a.sum_1y_pct ?? 0;
            valB = b.sum_1y_pct ?? 0;
            break;

          case 'sum_total':
            valA = a.sum_total_pct ?? 0;
            valB = b.sum_total_pct ?? 0;
            break;

          case 'avg_7d':
            valA = a.avg_7d_pct ?? a.live_funding_rate_pct ?? 0;
            valB = b.avg_7d_pct ?? b.live_funding_rate_pct ?? 0;
            break;

          case 'avg_30d':
            valA = a.avg_30d_pct ?? a.live_funding_rate_pct ?? 0;
            valB = b.avg_30d_pct ?? b.live_funding_rate_pct ?? 0;
            break;

          case 'avg_90d':
            valA = a.avg_90d_pct ?? a.live_funding_rate_pct ?? 0;
            valB = b.avg_90d_pct ?? b.live_funding_rate_pct ?? 0;
            break;

          case 'avg_180d':
            valA = a.avg_180d_pct ?? a.live_funding_rate_pct ?? 0;
            valB = b.avg_180d_pct ?? b.live_funding_rate_pct ?? 0;
            break;

          case 'avg_1y':
            valA = a.avg_1y_pct ?? a.live_funding_rate_pct ?? 0;
            valB = b.avg_1y_pct ?? b.live_funding_rate_pct ?? 0;
            break;

          case 'avg_total':
            valA = a.avg_total_pct ?? a.live_funding_rate_pct ?? 0;
            valB = b.avg_total_pct ?? b.live_funding_rate_pct ?? 0;
            break;

          case 'history_days':
            valA = a.history_days ?? 0;
            valB = b.history_days ?? 0;
            break;

          case 'pos_ratio':
            valA = a.pos_ratio_pct ?? 0;
            valB = b.pos_ratio_pct ?? 0;
            break;

          case 'stability_score':
            valA = a.stability_score ?? -999;
            valB = b.stability_score ?? -999;
            break;

          case 'break_even_days':
            valA = a.break_even_days ?? 9999;
            valB = b.break_even_days ?? 9999;
            break;

          case 'carry_score':
            valA = a.carry_quality_score ?? 0;
            valB = b.carry_quality_score ?? 0;
            break;

          case 'funding_trend': {
            const trendRank = (t?: string) => {
              if (t === 'ACCELERATING') return 4;
              if (t === 'STEADY') return 3;
              if (t === 'DECAYING') return 2;
              if (t === 'REVERSAL_RISK') return 1;
              return 0;
            };
            valA = trendRank(a.funding_trend);
            valB = trendRank(b.funding_trend);
            break;
          }

          case 'median_7d':
            valA = a.median_7d_pct ?? 0;
            valB = b.median_7d_pct ?? 0;
            break;

          case 'breakeven_hours':
            valA = a.breakeven_hours ?? 9999;
            valB = b.breakeven_hours ?? 9999;
            break;

          default:
            valA = a.live_funding_rate_pct ?? 0;
            valB = b.live_funding_rate_pct ?? 0;
        }

        let comp = valA - valB;
        if (comp === 0) {
          comp = a.symbol.localeCompare(b.symbol);
        }

        return sortDirection === 'desc' ? -comp : comp;
      });
  }, [filteredBaseItems, strategyFilter, sortColumn, sortDirection]);

  // Viewport-Aware Lazy WebSocket Subscriptions
  const [scrollIndex, setScrollIndex] = useState(0);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const scrollTimeoutRef = useRef<number | null>(null);

  const handleTableScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const target = e.currentTarget;
    if (scrollTimeoutRef.current) {
      window.clearTimeout(scrollTimeoutRef.current);
    }
    scrollTimeoutRef.current = window.setTimeout(() => {
      const rowHeight = 48;
      const newIndex = Math.floor(target.scrollTop / rowHeight);
      setScrollIndex((prev) => {
        if (Math.abs(prev - newIndex) >= 4) {
          return newIndex;
        }
        return prev;
      });
    }, 100);
  }, []);

  const WINDOW_SIZE = 35;
  const visibleItemsSlice = useMemo(() => {
    if (sortedItems.length === 0) return [];
    if (sortedItems.length <= WINDOW_SIZE) {
      return sortedItems;
    }
    const start = Math.max(0, scrollIndex - 5);
    const end = Math.min(sortedItems.length, start + WINDOW_SIZE);
    return sortedItems.slice(start, end);
  }, [sortedItems, scrollIndex]);

  const bybitSymbols = useMemo(() => {
    return visibleItemsSlice
      .filter((i) => (i.exchange || '').toLowerCase() === 'bybit')
      .map((i) => i.symbol);
  }, [visibleItemsSlice]);

  const bingxSymbols = useMemo(() => {
    return visibleItemsSlice
      .filter((i) => (i.exchange || '').toLowerCase() === 'bingx')
      .map((i) => i.api_symbol || (i.symbol.includes('-') ? i.symbol : `${i.symbol.replace(/USDT$/, '')}-USDT`));
  }, [visibleItemsSlice]);

  const { isConnected: isBybitConnected, tickerMap: bybitTickerMap, countdown } = useBybitMultiTickers({
    symbols: bybitSymbols,
    enabled: true,
  });

  const { isConnected: isBingXConnected, tickerMap: bingxTickerMap } = useBingXMultiTickers({
    symbols: bingxSymbols,
    enabled: true,
  });

  const isConnected = isBybitConnected || isBingXConnected;

  const handleSort = (col: ScreenerColumnId) => {
    if (sortColumn === col) {
      const nextDir = sortDirection === 'desc' ? 'asc' : 'desc';
      setSortDirectionState(nextDir);
      try {
        localStorage.setItem('market_scanner_sort_dir', nextDir);
      } catch (e) {}
    } else {
      setSortColumnState(col);
      const defaultDir = col === 'symbol' || col === 'break_even_days' || col === 'breakeven_hours' || col === 'funding_interval' ? 'asc' : 'desc';
      setSortDirectionState(defaultDir);
      try {
        localStorage.setItem('market_scanner_sort_col', col);
        localStorage.setItem('market_scanner_sort_dir', defaultDir);
      } catch (e) {}
    }
    tableScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    setScrollIndex(0);
  };

  return {
    summary,
    loading,
    error,
    loadData,
    visibleColumns,
    setVisibleColumns,
    updateVisibleColumns,
    toggleColumn,
    isColumnModalOpen,
    setIsColumnModalOpen,
    categoryFilter,
    setCategoryFilter,
    strategyFilter,
    setStrategyFilter,
    exchangeFilter,
    setExchangeFilter,
    searchQuery,
    setSearchQuery,
    sortColumn,
    sortDirection,
    handleSort,
    selectedWatchlistFilter,
    setSelectedWatchlistFilter,
    addToListSymbol,
    setAddToListSymbol,
    sortedItems,
    visibleItemsSlice,
    scrollIndex,
    tableScrollRef,
    handleTableScroll,
    bybitTickerMap,
    bingxTickerMap,
    isConnected,
    countdown,
  };
}
