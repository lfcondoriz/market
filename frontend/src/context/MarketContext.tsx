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
import { fetchInstruments, fetchInstrumentDetail } from '../services/api';
import { OVERLAY_LINE_COLORS } from '../constants/theme';
import type { AssetCategoryFilter } from '../constants/categories';
import type {
  ActiveTabMode,
  BybitCategory,
  CompareItemState,
  InstrumentItem,
  Timeframe,
} from '../types';

interface MarketContextType {
  // Active Navigation & Market
  activeSymbol: string;
  category: BybitCategory;
  timeframe: Timeframe;
  activeTab: ActiveTabMode;
  activeInstrument: InstrumentItem | null;
  instruments: InstrumentItem[];
  loadingInstruments: boolean;

  // UI Panels
  showSubChart: boolean;
  subChartHeight: number;
  showWatchlist: boolean;
  isSearchOpen: boolean;

  // Actions
  setActiveSymbol: (symbol: string) => void;
  setTimeframe: (tf: Timeframe) => void;
  setActiveTab: (tab: ActiveTabMode) => void;
  setShowSubChart: React.Dispatch<React.SetStateAction<boolean>>;
  toggleSubChart: () => void;
  setSubChartHeight: (height: number) => void;
  setShowWatchlist: React.Dispatch<React.SetStateAction<boolean>>;
  toggleWatchlist: () => void;
  openSearch: () => void;
  closeSearch: () => void;

  // Filter Catalog Helper
  filterInstruments: (query: string, filterType: AssetCategoryFilter) => InstrumentItem[];

  // Comparison State & Actions
  compareItems: CompareItemState[];
  focusedSymbol: string | null;
  setFocusedSymbol: (symbol: string | null) => void;
  soloSymbol: string | null;
  toggleSoloSymbol: (symbol: string) => void;
  addCompareSymbol: (symbol: string) => void;
  removeCompareSymbol: (symbol: string) => void;
  toggleCompareVisibility: (symbol: string) => void;
  setAllCompareVisibility: (visible: boolean) => void;
  applyCategoryPreset: (category: 'crypto' | 'stock' | 'etf' | 'all') => void;
  clearCompare: () => void;
}

const DEFAULT_COMPARE_LIST: CompareItemState[] = [
  { symbol: 'BTCUSDT', color: OVERLAY_LINE_COLORS[0], visible: true },
  { symbol: 'ETHUSDT', color: OVERLAY_LINE_COLORS[1], visible: true },
  { symbol: 'MARAUSDT', color: OVERLAY_LINE_COLORS[2], visible: true },
  { symbol: 'BITOUSDT', color: OVERLAY_LINE_COLORS[3], visible: true },
];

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
      if (fromUrl && ['chart', 'compare', 'scanner'].includes(fromUrl)) return fromUrl;
      const saved = localStorage.getItem('market_active_tab') as ActiveTabMode;
      if (saved && ['chart', 'compare', 'scanner'].includes(saved)) return saved;
    } catch (e) {}
    return 'chart';
  });

  // 2. UI Panels with F5 Persistence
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

  // Sync state to URL and localStorage
  const syncToStorageAndUrl = useCallback(
    (sym: string, tab: ActiveTabMode, tf: Timeframe) => {
      try {
        localStorage.setItem('market_active_symbol', sym);
        localStorage.setItem('market_active_tab', tab);
        localStorage.setItem('market_timeframe', tf);

        const url = new URL(window.location.href);
        url.searchParams.set('tab', tab);
        url.searchParams.set('symbol', sym);
        url.searchParams.set('tf', tf);
        window.history.replaceState({}, '', url.toString());
      } catch (e) {}
    },
    []
  );

  const setActiveSymbol = useCallback(
    (symbol: string) => {
      const sym = symbol.toUpperCase();
      setActiveSymbolState(sym);
      setFocusedSymbol(sym);
      setSoloSymbol(null);

      let nextTab = activeTab;
      if (activeTab === 'compare') {
        const singleList: CompareItemState[] = [
          { symbol: sym, color: OVERLAY_LINE_COLORS[0], visible: true },
        ];
        persistCompareItems(singleList);
      } else if (activeTab === 'scanner') {
        nextTab = 'chart';
        setActiveTabState('chart');
      }

      syncToStorageAndUrl(sym, nextTab, timeframe);
    },
    [activeTab, timeframe, syncToStorageAndUrl]
  );

  const setActiveTab = useCallback(
    (tab: ActiveTabMode) => {
      setActiveTabState(tab);
      syncToStorageAndUrl(activeSymbol, tab, timeframe);
    },
    [activeSymbol, timeframe, syncToStorageAndUrl]
  );

  const setTimeframe = useCallback(
    (tf: Timeframe) => {
      setTimeframeState(tf);
      syncToStorageAndUrl(activeSymbol, activeTab, tf);
    },
    [activeSymbol, activeTab, syncToStorageAndUrl]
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

  const persistCompareItems = (items: CompareItemState[]) => {
    setCompareItems(items);
    try {
      localStorage.setItem('market_compare_items', JSON.stringify(items));
    } catch (e) {
      console.error('Error persisting compare items:', e);
    }
  };

  // Load instruments catalog
  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      try {
        setLoadingInstruments(true);
        const list = await fetchInstruments(category, undefined, undefined, 2000);
        if (isMounted) setInstruments(list);
      } catch (err) {
        console.error('Error loading instruments:', err);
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
      const detail = await fetchInstrumentDetail(activeSymbol);
      if (isMounted) setActiveInstrument(detail);
    };
    loadDetail();
    return () => {
      isMounted = false;
    };
  }, [activeSymbol]);

  const toggleSubChart = useCallback(() => {
    setShowSubChart((prev) => !prev);
  }, [setShowSubChart]);

  const toggleWatchlist = useCallback(() => {
    setShowWatchlist((prev) => !prev);
  }, [setShowWatchlist]);

  const openSearch = useCallback(() => setIsSearchOpen(true), []);
  const closeSearch = useCallback(() => setIsSearchOpen(false), []);

  // Filter Catalog Helper
  const filterInstruments = useCallback(
    (query: string, filterType: AssetCategoryFilter): InstrumentItem[] => {
      const q = query.toLowerCase().trim();

      return instruments.filter((item) => {
        const matchesQuery =
          !q ||
          item.symbol.toLowerCase().includes(q) ||
          (item.base_coin && item.base_coin.toLowerCase().includes(q)) ||
          (item.display_name && item.display_name.toLowerCase().includes(q));

        if (!matchesQuery) return false;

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
    [instruments]
  );

  // Solo Mode Toggle
  const toggleSoloSymbol = useCallback(
    (symbol: string) => {
      const sym = symbol.toUpperCase();

      if (soloSymbol === sym) {
        if (prevVisibilityStateRef.current) {
          const restored = compareItems.map((item) => ({
            ...item,
            visible: prevVisibilityStateRef.current?.get(item.symbol) ?? true,
          }));
          persistCompareItems(restored);
        } else {
          persistCompareItems(compareItems.map((item) => ({ ...item, visible: true })));
        }
        setSoloSymbol(null);
      } else {
        const currentVisMap = new Map<string, boolean>();
        compareItems.forEach((i) => currentVisMap.set(i.symbol, i.visible));
        prevVisibilityStateRef.current = currentVisMap;

        const soloed = compareItems.map((item) => ({
          ...item,
          visible: item.symbol === sym,
        }));
        persistCompareItems(soloed);
        setSoloSymbol(sym);
        setFocusedSymbol(sym);
      }
    },
    [compareItems, soloSymbol]
  );

  // Comparison Actions (Superimpose / Multi-Asset)
  const addCompareSymbol = useCallback(
    (symbol: string) => {
      const sym = symbol.toUpperCase();
      setFocusedSymbol(sym);
      setSoloSymbol(null);
      setCompareItems((prev) => {
        let updated: CompareItemState[];
        if (prev.some((item) => item.symbol === sym)) {
          updated = prev.map((item) =>
            item.symbol === sym ? { ...item, visible: true } : item
          );
        } else {
          const nextColor =
            OVERLAY_LINE_COLORS[prev.length % OVERLAY_LINE_COLORS.length];
          updated = [...prev, { symbol: sym, color: nextColor, visible: true }];
        }
        try {
          localStorage.setItem('market_compare_items', JSON.stringify(updated));
        } catch (e) {}
        return updated;
      });
    },
    []
  );

  const removeCompareSymbol = useCallback(
    (symbol: string) => {
      const sym = symbol.toUpperCase();
      persistCompareItems(compareItems.filter((item) => item.symbol !== sym));
      setFocusedSymbol((prev) => (prev === sym ? null : prev));
      if (soloSymbol === sym) setSoloSymbol(null);
    },
    [compareItems, soloSymbol]
  );

  const toggleCompareVisibility = useCallback(
    (symbol: string) => {
      setSoloSymbol(null);
      persistCompareItems(
        compareItems.map((item) =>
          item.symbol === symbol.toUpperCase()
            ? { ...item, visible: !item.visible }
            : item
        )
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

      const selected = filtered.slice(0, 15).map((inst, index) => ({
        symbol: inst.symbol,
        color: OVERLAY_LINE_COLORS[index % OVERLAY_LINE_COLORS.length],
        visible: true,
      }));

      persistCompareItems(selected);
      setFocusedSymbol(selected.length > 0 ? selected[0].symbol : null);
    },
    [instruments]
  );

  const clearCompare = useCallback(() => {
    persistCompareItems([]);
    setFocusedSymbol(null);
    setSoloSymbol(null);
  }, []);

  const value = useMemo(
    () => ({
      activeSymbol,
      category,
      timeframe,
      activeTab,
      activeInstrument,
      instruments,
      loadingInstruments,

      showSubChart,
      subChartHeight,
      showWatchlist,
      isSearchOpen,

      setActiveSymbol,
      setTimeframe,
      setActiveTab,
      setShowSubChart,
      toggleSubChart,
      setSubChartHeight,
      setShowWatchlist,
      toggleWatchlist,
      openSearch,
      closeSearch,

      filterInstruments,

      compareItems,
      focusedSymbol,
      setFocusedSymbol,
      soloSymbol,
      toggleSoloSymbol,
      addCompareSymbol,
      removeCompareSymbol,
      toggleCompareVisibility,
      setAllCompareVisibility,
      applyCategoryPreset,
      clearCompare,
    }),
    [
      activeSymbol,
      category,
      timeframe,
      activeTab,
      activeInstrument,
      instruments,
      loadingInstruments,
      showSubChart,
      subChartHeight,
      showWatchlist,
      isSearchOpen,
      setActiveSymbol,
      setTimeframe,
      setActiveTab,
      setShowSubChart,
      toggleSubChart,
      setSubChartHeight,
      setShowWatchlist,
      toggleWatchlist,
      openSearch,
      closeSearch,
      filterInstruments,
      compareItems,
      focusedSymbol,
      soloSymbol,
      toggleSoloSymbol,
      addCompareSymbol,
      removeCompareSymbol,
      toggleCompareVisibility,
      setAllCompareVisibility,
      applyCategoryPreset,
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
