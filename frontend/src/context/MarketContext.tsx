import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import {
  fetchInstruments,
  fetchInstrumentDetail,
  fetchMarketSummary,
  fetchWatchlists,
  createWatchlist as apiCreateWatchlist,
  updateWatchlist as apiUpdateWatchlist,
  deleteWatchlist as apiDeleteWatchlist,
  addSymbolToWatchlist as apiAddSymbol,
  addSymbolsBatchToWatchlist as apiAddSymbolsBatch,
  removeSymbolFromWatchlist as apiRemoveSymbol,
} from '../services/api';
import { EXCHANGE_COLORS, assignCompareColors } from '../constants/theme';
import type { AssetCategoryFilter } from '../constants/categories';
import type {
  ActiveTabMode,
  BybitCategory,
  CompareItemState,
  CustomWatchlist,
  InstrumentItem,
  Timeframe,
} from '../types';

export interface MarketPriceSnapshot {
  last_price?: number;
  price_24h_pct?: number;
}

interface MarketContextType {
  // Active Navigation & Market
  activeSymbol: string;
  activeExchange: string;
  category: BybitCategory;
  timeframe: Timeframe;
  activeTab: ActiveTabMode;
  activeInstrument: InstrumentItem | null;
  instruments: InstrumentItem[];
  loadingInstruments: boolean;
  marketPriceMap: Map<string, MarketPriceSnapshot>;

  // Custom Watchlists (Database Backed)
  customWatchlists: CustomWatchlist[];
  activeWatchlistId: string; // 'all' or watchlist ID as string
  loadingWatchlists: boolean;
  setActiveWatchlistId: (id: string) => void;
  createCustomWatchlist: (name: string, symbols?: string[], color?: string) => Promise<CustomWatchlist>;
  updateCustomWatchlist: (id: number, name?: string, color?: string) => Promise<CustomWatchlist>;
  deleteCustomWatchlist: (id: number) => Promise<void>;
  addSymbolToCustomWatchlist: (id: number, symbol: string) => Promise<void>;
  addSymbolsBatchToCustomWatchlist: (id: number, symbols: string[]) => Promise<void>;
  removeSymbolFromCustomWatchlist: (id: number, symbol: string) => Promise<void>;
  toggleFavorite: (symbol: string) => Promise<void>;
  isFavorite: (symbol: string) => boolean;
  refreshWatchlists: () => Promise<void>;

  // UI Panels & Preferences
  showSubChart: boolean;
  subChartHeight: number;
  showWatchlist: boolean;
  isSearchOpen: boolean;
  chartTimezone: 'UTC' | 'ARG';

  // Actions
  setActiveSymbol: (symbol: string, exchange?: string) => void;
  setActiveExchange: (exchange: string) => void;
  setTimeframe: (tf: Timeframe) => void;
  setActiveTab: (tab: ActiveTabMode) => void;
  setShowSubChart: React.Dispatch<React.SetStateAction<boolean>>;
  toggleSubChart: () => void;
  setSubChartHeight: (height: number) => void;
  setShowWatchlist: React.Dispatch<React.SetStateAction<boolean>>;
  toggleWatchlist: () => void;
  openSearch: () => void;
  closeSearch: () => void;
  setChartTimezone: (tz: 'UTC' | 'ARG') => void;
  toggleChartTimezone: () => void;

  // Filter Catalog Helper
  filterInstruments: (query: string, filterType: AssetCategoryFilter) => InstrumentItem[];

  // Comparison State & Actions
  compareItems: CompareItemState[];
  previousComparison: CompareItemState[] | null;
  restorePreviousComparison: () => void;
  focusedSymbol: string | null;
  setFocusedSymbol: (symbol: string | null) => void;
  soloSymbol: string | null;
  toggleSoloSymbol: (symbol: string, exchange?: string) => void;
  addCompareSymbol: (symbol: string, exchange?: string) => void;
  removeCompareSymbol: (symbol: string, exchange?: string) => void;
  toggleCompareVisibility: (symbol: string, exchange?: string) => void;
  setAllCompareVisibility: (visible: boolean) => void;
  applyCategoryPreset: (category: 'crypto' | 'stock' | 'etf' | 'all') => void;
  applySymbolsPreset: (symbols: string[]) => void;
  loadWatchlistToCompare: (watchlistId: number | string) => void;
  clearCompare: () => void;
}

const DEFAULT_COMPARE_LIST: CompareItemState[] = assignCompareColors([
  { symbol: 'BTCUSDT', color: '', visible: true, exchange: 'bybit' },
  { symbol: 'ETHUSDT', color: '', visible: true, exchange: 'bybit' },
  { symbol: 'MARAUSDT', color: '', visible: true, exchange: 'bybit' },
  { symbol: 'BITOUSDT', color: '', visible: true, exchange: 'bybit' },
]);

const MarketContext = createContext<MarketContextType | null>(null);

export const MarketProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // 1. Active Asset & Navigation with F5 Persistence
  const [activeSymbol, setActiveSymbolState] = useState<string>(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const fromUrl = urlParams.get('symbol');
      if (fromUrl) return fromUrl.toUpperCase();
      const saved = localStorage.getItem('market_active_symbol');
      if (saved) return saved.toUpperCase();
    } catch (e) {}
    return 'BTCUSDT';
  });

  const [activeExchange, setActiveExchangeState] = useState<string>(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const fromUrl = urlParams.get('exchange');
      if (fromUrl) return fromUrl.toLowerCase();
      const saved = localStorage.getItem('market_active_exchange');
      if (saved) return saved.toLowerCase();
    } catch (e) {}
    return 'bybit';
  });

  const [category] = useState<BybitCategory>('linear');

  const [timeframe, setTimeframeState] = useState<Timeframe>(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const fromUrl = urlParams.get('tf') as Timeframe;
      if (fromUrl) return fromUrl;
      const saved = localStorage.getItem('market_timeframe') as Timeframe;
      if (saved) return saved;
    } catch (e) {}
    return '60';
  });

  const [activeTab, setActiveTabState] = useState<ActiveTabMode>(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const fromUrl = urlParams.get('tab') as ActiveTabMode;
      if (fromUrl && ['chart', 'compare', 'scanner', 'dividends', 'backtest', 'arbitrage'].includes(fromUrl)) return fromUrl;
      const saved = localStorage.getItem('market_active_tab') as ActiveTabMode;
      if (saved && ['chart', 'compare', 'scanner', 'dividends', 'backtest', 'arbitrage'].includes(saved)) return saved;
    } catch (e) {}
    return 'chart';
  });

  // 2. Custom Watchlists (Database-backed) State
  const [customWatchlists, setCustomWatchlists] = useState<CustomWatchlist[]>([]);
  const [loadingWatchlists, setLoadingWatchlists] = useState<boolean>(true);

  const [activeWatchlistId, setActiveWatchlistIdState] = useState<string>(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const fromUrl = urlParams.get('list');
      if (fromUrl) return fromUrl;
      const saved = localStorage.getItem('market_active_watchlist_id');
      if (saved) return saved;
    } catch (e) {}
    return 'all';
  });

  const setActiveWatchlistId = useCallback((id: string) => {
    setActiveWatchlistIdState(id);
    try {
      localStorage.setItem('market_active_watchlist_id', id);
      const url = new URL(window.location.href);
      if (id === 'all') {
        url.searchParams.delete('list');
      } else {
        url.searchParams.set('list', id);
      }
      window.history.replaceState({}, '', url.toString());
    } catch (e) {}
  }, []);

  // Fetch watchlists from backend
  const refreshWatchlists = useCallback(async () => {
    try {
      setLoadingWatchlists(true);
      const lists = await fetchWatchlists();
      setCustomWatchlists(lists);
    } catch (err) {
      console.error('Error loading custom watchlists:', err);
    } finally {
      setLoadingWatchlists(false);
    }
  }, []);

  useEffect(() => {
    refreshWatchlists();
  }, [refreshWatchlists]);

  // Watchlist Actions
  const createCustomWatchlist = useCallback(
    async (name: string, symbols: string[] = [], color?: string) => {
      const created = await apiCreateWatchlist(name, symbols, color);
      setCustomWatchlists((prev) => [...prev, created]);
      return created;
    },
    []
  );

  const updateCustomWatchlist = useCallback(
    async (id: number, name?: string, color?: string) => {
      const updated = await apiUpdateWatchlist(id, name, color);
      setCustomWatchlists((prev) => prev.map((w) => (w.id === id ? updated : w)));
      return updated;
    },
    []
  );

  const deleteCustomWatchlist = useCallback(
    async (id: number) => {
      await apiDeleteWatchlist(id);
      setCustomWatchlists((prev) => prev.filter((w) => w.id !== id));
      if (activeWatchlistId === String(id)) {
        setActiveWatchlistId('all');
      }
    },
    [activeWatchlistId, setActiveWatchlistId]
  );

  const addSymbolToCustomWatchlist = useCallback(
    async (id: number, symbol: string) => {
      const updated = await apiAddSymbol(id, symbol);
      setCustomWatchlists((prev) => prev.map((w) => (w.id === id ? updated : w)));
    },
    []
  );

  const addSymbolsBatchToCustomWatchlist = useCallback(
    async (id: number, symbols: string[]) => {
      const updated = await apiAddSymbolsBatch(id, symbols);
      setCustomWatchlists((prev) => prev.map((w) => (w.id === id ? updated : w)));
    },
    []
  );

  const removeSymbolFromCustomWatchlist = useCallback(
    async (id: number, symbol: string) => {
      const updated = await apiRemoveSymbol(id, symbol);
      setCustomWatchlists((prev) => prev.map((w) => (w.id === id ? updated : w)));
    },
    []
  );

  // Quick Favorite Helper
  const defaultWatchlist = useMemo(
    () => customWatchlists.find((w) => w.is_default),
    [customWatchlists]
  );

  const isFavorite = useCallback(
    (symbol: string): boolean => {
      if (!defaultWatchlist) return false;
      const s = symbol.toUpperCase();
      return defaultWatchlist.symbols.some((sym) => sym.toUpperCase() === s);
    },
    [defaultWatchlist]
  );

  const toggleFavorite = useCallback(
    async (symbol: string) => {
      if (!defaultWatchlist) return;
      const s = symbol.toUpperCase();
      const isFav = defaultWatchlist.symbols.some((sym) => sym.toUpperCase() === s);
      if (isFav) {
        await removeSymbolFromCustomWatchlist(defaultWatchlist.id, s);
      } else {
        await addSymbolToCustomWatchlist(defaultWatchlist.id, s);
      }
    },
    [defaultWatchlist, addSymbolToCustomWatchlist, removeSymbolFromCustomWatchlist]
  );

  // 3. UI Panels with F5 Persistence
  const [showSubChart, setShowSubChartState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('market_show_subchart');
      if (saved !== null) return saved === 'true';
    } catch (e) {}
    return true;
  });

  const [subChartHeight, setSubChartHeightState] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('market_subchart_height');
      if (saved) return parseInt(saved, 10) || 190;
    } catch (e) {}
    return 190;
  });

  const [showWatchlist, setShowWatchlistState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('market_show_watchlist');
      if (saved !== null) return saved === 'true';
    } catch (e) {}
    return true;
  });

  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);

  // Timezone Preference (UTC vs ARG UTC-3)
  const [chartTimezone, setChartTimezoneState] = useState<'UTC' | 'ARG'>(() => {
    try {
      const saved = localStorage.getItem('market_chart_timezone');
      if (saved === 'ARG' || saved === 'UTC') return saved;
    } catch (e) {}
    return 'UTC';
  });

  const setChartTimezone = useCallback((tz: 'UTC' | 'ARG') => {
    setChartTimezoneState(tz);
    try {
      localStorage.setItem('market_chart_timezone', tz);
    } catch (e) {}
  }, []);

  const toggleChartTimezone = useCallback(() => {
    setChartTimezoneState((prev) => {
      const next = prev === 'UTC' ? 'ARG' : 'UTC';
      try {
        localStorage.setItem('market_chart_timezone', next);
      } catch (e) {}
      return next;
    });
  }, []);

  // Sync state to URL and localStorage
  const syncToStorageAndUrl = useCallback(
    (sym: string, tab: ActiveTabMode, tf: Timeframe, exch?: string) => {
      try {
        const effectiveExch = (exch || activeExchange || 'bybit').toLowerCase();
        localStorage.setItem('market_active_symbol', sym);
        localStorage.setItem('market_active_tab', tab);
        localStorage.setItem('market_timeframe', tf);
        localStorage.setItem('market_active_exchange', effectiveExch);

        const url = new URL(window.location.href);
        url.searchParams.set('tab', tab);
        url.searchParams.set('symbol', sym);
        url.searchParams.set('tf', tf);
        url.searchParams.set('exchange', effectiveExch);
        window.history.replaceState({}, '', url.toString());
      } catch (e) {}
    },
    [activeExchange]
  );

  const setActiveSymbol = useCallback(
    (symbol: string, exchange?: string) => {
      const sym = symbol.toUpperCase();
      const exch = (exchange || activeExchange || 'bybit').toLowerCase();
      setActiveSymbolState(sym);
      setActiveExchangeState(exch);
      setFocusedSymbol(sym);
      setSoloSymbol(null);

      let nextTab = activeTab;
      if (activeTab === 'compare') {
        setCompareItems((prev) => {
          if (prev.length > 1) {
            setPreviousComparison(prev);
          }
          const primaryColor =
            exch === 'binance'
              ? EXCHANGE_COLORS.binance
              : exch === 'bingx'
              ? EXCHANGE_COLORS.bingx
              : EXCHANGE_COLORS.bybit;
          const singleItem: CompareItemState[] = [
            { symbol: sym, color: primaryColor, visible: true, exchange: exch },
          ];
          try {
            localStorage.setItem('market_compare_items', JSON.stringify(singleItem));
          } catch (e) {}
          return singleItem;
        });
      } else if (activeTab === 'scanner') {
        nextTab = 'chart';
        setActiveTabState('chart');
      }

      syncToStorageAndUrl(sym, nextTab, timeframe, exch);
    },
    [activeTab, activeExchange, timeframe, syncToStorageAndUrl]
  );

  const setActiveExchange = useCallback(
    (exch: string) => {
      const cleanEx = exch.toLowerCase();
      setActiveExchangeState(cleanEx);
      syncToStorageAndUrl(activeSymbol, activeTab, timeframe, cleanEx);
    },
    [activeSymbol, activeTab, timeframe, syncToStorageAndUrl]
  );

  const setActiveTab = useCallback(
    (tab: ActiveTabMode) => {
      setActiveTabState(tab);
      syncToStorageAndUrl(activeSymbol, tab, timeframe, activeExchange);
    },
    [activeSymbol, activeExchange, timeframe, syncToStorageAndUrl]
  );

  const setTimeframe = useCallback(
    (tf: Timeframe) => {
      setTimeframeState(tf);
      syncToStorageAndUrl(activeSymbol, activeTab, tf, activeExchange);
    },
    [activeSymbol, activeExchange, activeTab, syncToStorageAndUrl]
  );

  const setShowSubChart: React.Dispatch<React.SetStateAction<boolean>> = useCallback((val) => {
    setShowSubChartState((prev) => {
      const next = typeof val === 'function' ? val(prev) : val;
      try {
        localStorage.setItem('market_show_subchart', String(next));
      } catch (e) {}
      return next;
    });
  }, []);

  const setSubChartHeight = useCallback((height: number) => {
    setSubChartHeightState(height);
    try {
      localStorage.setItem('market_subchart_height', String(height));
    } catch (e) {}
  }, []);

  const setShowWatchlist: React.Dispatch<React.SetStateAction<boolean>> = useCallback((val) => {
    setShowWatchlistState((prev) => {
      const next = typeof val === 'function' ? val(prev) : val;
      try {
        localStorage.setItem('market_show_watchlist', String(next));
      } catch (e) {}
      return next;
    });
  }, []);

  // Focused & Solo Symbol in Comparison View
  const [focusedSymbol, setFocusedSymbol] = useState<string | null>(activeSymbol);
  const [soloSymbol, setSoloSymbol] = useState<string | null>(null);
  const prevVisibilityStateRef = useRef<Map<string, boolean> | null>(null);

  // Catalog State
  const [instruments, setInstruments] = useState<InstrumentItem[]>([]);
  const [activeInstrument, setActiveInstrument] = useState<InstrumentItem | null>(null);
  const [loadingInstruments, setLoadingInstruments] = useState<boolean>(true);
  const [marketPriceMap, setMarketPriceMap] = useState<Map<string, MarketPriceSnapshot>>(new Map());

  // Persistent Comparison State
  const [compareItems, setCompareItems] = useState<CompareItemState[]>(() => {
    try {
      const saved = localStorage.getItem('market_compare_items');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.error('Error reading saved compare items:', e);
    }
    return DEFAULT_COMPARE_LIST;
  });

  const [previousComparison, setPreviousComparison] = useState<CompareItemState[] | null>(null);

  const persistCompareItems = (items: CompareItemState[]) => {
    setCompareItems(items);
    try {
      localStorage.setItem('market_compare_items', JSON.stringify(items));
    } catch (e) {
      console.error('Error persisting compare items:', e);
    }
  };

  const restorePreviousComparison = useCallback(() => {
    if (previousComparison && previousComparison.length > 0) {
      persistCompareItems(previousComparison);
      setPreviousComparison(null);
    }
  }, [previousComparison]);

  // Load instruments catalog and baseline market summary prices
  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      try {
        setLoadingInstruments(true);
        const [instrumentsRes, summaryRes] = await Promise.allSettled([
          fetchInstruments(category, undefined, undefined, 4000),
          fetchMarketSummary(category, 'all'),
        ]);

        if (isMounted) {
          if (instrumentsRes.status === 'fulfilled') {
            setInstruments(instrumentsRes.value);
          }
          if (summaryRes.status === 'fulfilled' && summaryRes.value?.items) {
            const priceMap = new Map<string, MarketPriceSnapshot>();
            for (const item of summaryRes.value.items) {
              if (item.symbol) {
                const sym = item.symbol.toUpperCase();
                const snap: MarketPriceSnapshot = {
                  last_price: item.last_price,
                  price_24h_pct: item.price_24h_pct,
                };
                priceMap.set(sym, snap);
                if (item.exchange) {
                  priceMap.set(`${item.exchange.toLowerCase()}_${sym}`, snap);
                }
              }
            }
            setMarketPriceMap(priceMap);
          }
        }
      } catch (err) {
        console.error('Error loading instruments/prices:', err);
      } finally {
        if (isMounted) setLoadingInstruments(false);
      }
    };
    load();
    return () => {
      isMounted = false;
    };
  }, [category]);

  // Load active instrument detail
  useEffect(() => {
    let isMounted = true;
    const loadDetail = async () => {
      const detail = await fetchInstrumentDetail(activeSymbol, activeExchange);
      if (isMounted) setActiveInstrument(detail);
    };
    loadDetail();
    return () => {
      isMounted = false;
    };
  }, [activeSymbol, activeExchange]);

  const toggleSubChart = useCallback(() => {
    setShowSubChart((prev) => !prev);
  }, [setShowSubChart]);

  const toggleWatchlist = useCallback(() => {
    setShowWatchlist((prev) => !prev);
  }, [setShowWatchlist]);

  const openSearch = useCallback(() => setIsSearchOpen(true), []);
  const closeSearch = useCallback(() => setIsSearchOpen(false), []);

  // Filter Catalog Helper (Aware of active custom watchlist!)
  const filterInstruments = useCallback(
    (query: string, filterType: AssetCategoryFilter): InstrumentItem[] => {
      const q = query.toLowerCase().trim();

      // 1. Determine base pool of instruments
      let baseList = instruments;
      if (activeWatchlistId !== 'all') {
        const targetId = parseInt(activeWatchlistId, 10);
        const selectedWl = customWatchlists.find((w) => w.id === targetId);
        if (selectedWl) {
          const instMap = new Map<string, InstrumentItem>();
          instruments.forEach((inst) => instMap.set(inst.symbol.toUpperCase(), inst));

          baseList = [];
          selectedWl.symbols.forEach((sym) => {
            const upper = sym.toUpperCase();
            const found = instMap.get(upper);
            if (found) {
              baseList.push(found);
            } else {
              // Synthetic minimal item if not in memory cache yet
              baseList.push({
                symbol: upper,
                category: 'linear',
                contract_type: 'LinearPerpetual',
                status: 'Trading',
                base_coin: upper.replace('USDT', ''),
                quote_coin: 'USDT',
              });
            }
          });
        }
      }

      // 2. Apply query and category filters
      return baseList.filter((item) => {
        const matchesQuery =
          !q ||
          item.symbol.toLowerCase().includes(q) ||
          (item.base_coin && item.base_coin.toLowerCase().includes(q)) ||
          (item.display_name && item.display_name.toLowerCase().includes(q));

        if (!matchesQuery) return false;

        // If inside a custom watchlist and filter is 'all', show everything in that watchlist
        if (activeWatchlistId !== 'all' && filterType === 'all') return true;

        const symType = item.symbol_type?.toLowerCase() || '';
        switch (filterType) {
          case 'crypto':
            return !symType || symType === 'uncategorized' || symType === 'innovation';
          case 'stock':
            return symType === 'stock';
          case 'etf':
            return symType === 'etf';
          case 'commodity':
            return symType === 'commodity';
          case 'all':
          default:
            return true;
        }
      });
    },
    [instruments, activeWatchlistId, customWatchlists]
  );

  // Solo Mode Toggle
  const toggleSoloSymbol = useCallback(
    (symbol: string, exchange?: string) => {
      const sym = symbol.toUpperCase();
      const exch = exchange?.toLowerCase();
      const soloTarget = exch ? `${exch}_${sym}` : sym;

      if (soloSymbol === soloTarget || soloSymbol === sym) {
        if (prevVisibilityStateRef.current) {
          const restored = compareItems.map((item) => {
            const key = `${(item.exchange || 'bybit').toLowerCase()}_${item.symbol}`;
            return {
              ...item,
              visible:
                prevVisibilityStateRef.current?.get(key) ??
                prevVisibilityStateRef.current?.get(item.symbol) ??
                true,
            };
          });
          persistCompareItems(restored);
        } else {
          persistCompareItems(compareItems.map((item) => ({ ...item, visible: true })));
        }
        setSoloSymbol(null);
      } else {
        const currentVisMap = new Map<string, boolean>();
        compareItems.forEach((i) => {
          const key = `${(i.exchange || 'bybit').toLowerCase()}_${i.symbol}`;
          currentVisMap.set(key, i.visible);
          currentVisMap.set(i.symbol, i.visible);
        });
        prevVisibilityStateRef.current = currentVisMap;

        const soloed = compareItems.map((item) => {
          const isMatch = exch
            ? item.symbol === sym && (item.exchange || 'bybit').toLowerCase() === exch
            : item.symbol === sym;
          return {
            ...item,
            visible: isMatch,
          };
        });
        persistCompareItems(soloed);
        setSoloSymbol(soloTarget);
        setFocusedSymbol(sym);
      }
    },
    [compareItems, soloSymbol]
  );

  // Comparison Actions (Superimpose / Multi-Asset)
  const addCompareSymbol = useCallback(
    (symbol: string, exchange?: string) => {
      const sym = symbol.toUpperCase();
      const exch = (exchange || (sym.includes('-') ? 'bingx' : 'bybit')).toLowerCase();
      setFocusedSymbol(sym);
      setSoloSymbol(null);
      setCompareItems((prev) => {
        const existingIdx = prev.findIndex(
          (item) =>
            item.symbol === sym &&
            (item.exchange || 'bybit').toLowerCase() === exch
        );
        let updated: CompareItemState[];
        if (existingIdx >= 0) {
          updated = prev.map((item, idx) =>
            idx === existingIdx ? { ...item, visible: true } : item
          );
        } else {
          updated = [
            ...prev,
            { symbol: sym, color: '', visible: true, exchange: exch },
          ];
        }
        const colored = assignCompareColors(updated);
        try {
          localStorage.setItem('market_compare_items', JSON.stringify(colored));
        } catch (e) {}
        return colored;
      });
    },
    []
  );

  const removeCompareSymbol = useCallback(
    (symbol: string, exchange?: string) => {
      const sym = symbol.toUpperCase();
      const exch = exchange?.toLowerCase();
      const remaining = compareItems.filter((item) => {
        if (exch) {
          return !(
            item.symbol === sym &&
            (item.exchange || 'bybit').toLowerCase() === exch
          );
        }
        return item.symbol !== sym;
      });
      const colored = assignCompareColors(remaining);
      persistCompareItems(colored);
      setFocusedSymbol((prev) => (prev === sym ? null : prev));
      if (soloSymbol === sym || (exch && soloSymbol === `${exch}_${sym}`)) {
        setSoloSymbol(null);
      }
    },
    [compareItems, soloSymbol]
  );

  const toggleCompareVisibility = useCallback(
    (symbol: string, exchange?: string) => {
      setSoloSymbol(null);
      const sym = symbol.toUpperCase();
      const exch = exchange?.toLowerCase();
      persistCompareItems(
        compareItems.map((item) => {
          const isMatch = exch
            ? item.symbol === sym && (item.exchange || 'bybit').toLowerCase() === exch
            : item.symbol === sym;
          return isMatch ? { ...item, visible: !item.visible } : item;
        })
      );
    },
    [compareItems]
  );

  const setAllCompareVisibility = useCallback(
    (visible: boolean) => {
      setSoloSymbol(null);
      persistCompareItems(compareItems.map((item) => ({ ...item, visible })));
    },
    [compareItems]
  );

  const applyCategoryPreset = useCallback(
    (group: 'crypto' | 'stock' | 'etf' | 'all') => {
      setSoloSymbol(null);
      const filtered = instruments.filter((item) => {
        const symType = item.symbol_type?.toLowerCase() || '';
        switch (group) {
          case 'crypto':
            return !symType || symType === 'uncategorized' || symType === 'innovation';
          case 'stock':
            return symType === 'stock';
          case 'etf':
            return symType === 'etf';
          case 'all':
          default:
            return true;
        }
      });

      const selected = assignCompareColors(
        filtered.slice(0, 15).map((inst) => ({
          symbol: inst.symbol,
          color: '',
          visible: true,
          exchange: inst.exchange || 'bybit',
        }))
      );

      persistCompareItems(selected);
      setFocusedSymbol(selected.length > 0 ? selected[0].symbol : null);
    },
    [instruments]
  );

  const applySymbolsPreset = useCallback((symbols: string[]) => {
    setSoloSymbol(null);
    const selected = assignCompareColors(
      symbols.slice(0, 15).map((sym) => {
        const cleanSym = sym.toUpperCase();
        const exch = cleanSym.includes('-') ? 'bingx' : 'bybit';
        return {
          symbol: cleanSym,
          color: '',
          visible: true,
          exchange: exch,
        };
      })
    );
    persistCompareItems(selected);
    setFocusedSymbol(selected.length > 0 ? selected[0].symbol : null);
  }, []);

  const loadWatchlistToCompare = useCallback(
    (watchlistId: number | string) => {
      let targetSymbols: string[] = [];

      if (watchlistId === 'all') {
        targetSymbols = instruments.slice(0, 10).map((i) => i.symbol);
      } else {
        const idNum = typeof watchlistId === 'string' ? parseInt(watchlistId, 10) : watchlistId;
        const wl = customWatchlists.find((w) => w.id === idNum);
        if (wl && wl.symbols) {
          targetSymbols = wl.symbols;
        }
      }

      if (targetSymbols.length === 0) return;

      const symSlice = targetSymbols.slice(0, 12);
      const instMap = new Map<string, InstrumentItem>();
      instruments.forEach((inst) => {
        instMap.set(inst.symbol.toUpperCase(), inst);
        instMap.set(`${(inst.exchange || 'bybit').toLowerCase()}_${inst.symbol.toUpperCase()}`, inst);
      });

      const newItems: CompareItemState[] = symSlice.map((rawSym) => {
        const sym = rawSym.toUpperCase();
        const inst = instMap.get(sym);
        return {
          symbol: sym,
          color: '',
          visible: true,
          exchange: inst?.exchange || (sym.includes('-') ? 'bingx' : 'bybit'),
        };
      });

      const colored = assignCompareColors(newItems);
      persistCompareItems(colored);
      setSoloSymbol(null);
      setFocusedSymbol(colored[0]?.symbol || null);
      setActiveTabState('compare');
      syncToStorageAndUrl(colored[0]?.symbol || activeSymbol, 'compare', timeframe, colored[0]?.exchange || activeExchange);
    },
    [instruments, customWatchlists, activeSymbol, activeExchange, timeframe, syncToStorageAndUrl]
  );

  const clearCompare = useCallback(() => {
    persistCompareItems([]);
    setFocusedSymbol(null);
    setSoloSymbol(null);
  }, []);

  const value = useMemo(
    () => ({
      activeSymbol,
      activeExchange,
      category,
      timeframe,
      activeTab,
      activeInstrument,
      instruments,
      loadingInstruments,
      marketPriceMap,

      // Custom Watchlists
      customWatchlists,
      activeWatchlistId,
      loadingWatchlists,
      setActiveWatchlistId,
      createCustomWatchlist,
      updateCustomWatchlist,
      deleteCustomWatchlist,
      addSymbolToCustomWatchlist,
      addSymbolsBatchToCustomWatchlist,
      removeSymbolFromCustomWatchlist,
      toggleFavorite,
      isFavorite,
      refreshWatchlists,

      showSubChart,
      subChartHeight,
      showWatchlist,
      isSearchOpen,
      chartTimezone,

      setActiveSymbol,
      setActiveExchange,
      setTimeframe,
      setActiveTab,
      setShowSubChart,
      toggleSubChart,
      setSubChartHeight,
      setShowWatchlist,
      toggleWatchlist,
      openSearch,
      closeSearch,
      setChartTimezone,
      toggleChartTimezone,

      filterInstruments,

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
      applyCategoryPreset,
      applySymbolsPreset,
      loadWatchlistToCompare,
      clearCompare,
    }),
    [
      activeSymbol,
      activeExchange,
      category,
      timeframe,
      activeTab,
      activeInstrument,
      instruments,
      loadingInstruments,
      marketPriceMap,
      customWatchlists,
      activeWatchlistId,
      loadingWatchlists,
      setActiveWatchlistId,
      createCustomWatchlist,
      updateCustomWatchlist,
      deleteCustomWatchlist,
      addSymbolToCustomWatchlist,
      addSymbolsBatchToCustomWatchlist,
      removeSymbolFromCustomWatchlist,
      toggleFavorite,
      isFavorite,
      refreshWatchlists,
      showSubChart,
      subChartHeight,
      showWatchlist,
      isSearchOpen,
      chartTimezone,
      setActiveSymbol,
      setActiveExchange,
      setTimeframe,
      setActiveTab,
      setShowSubChart,
      toggleSubChart,
      setSubChartHeight,
      setShowWatchlist,
      toggleWatchlist,
      openSearch,
      closeSearch,
      setChartTimezone,
      toggleChartTimezone,
      filterInstruments,
      compareItems,
      previousComparison,
      restorePreviousComparison,
      focusedSymbol,
      soloSymbol,
      toggleSoloSymbol,
      addCompareSymbol,
      removeCompareSymbol,
      toggleCompareVisibility,
      setAllCompareVisibility,
      applyCategoryPreset,
      applySymbolsPreset,
      loadWatchlistToCompare,
      clearCompare,
    ]
  );

  return <MarketContext.Provider value={value}>{children}</MarketContext.Provider>;
};

export function useMarket(): MarketContextType {
  const context = useContext(MarketContext);
  if (!context) {
    throw new Error('useMarket must be used within a MarketProvider');
  }
  return context;
}
