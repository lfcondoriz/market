import React, { useState, useEffect, useMemo, useCallback } from 'react';
import './dividends.css';
import {
  fetchDividendCalendar,
  syncDividendsMonth,
  syncQuantfuryDividends,
} from '../../services/dividendApi';
import { MONTH_NAMES } from './constants';
import { DividendTopBar } from './DividendTopBar';
import { DividendSidebar } from './DividendSidebar';
import { DividendSearchBanner } from './DividendSearchBanner';
import { DividendGrid } from './DividendGrid';
import { DividendDayInspector } from './DividendDayInspector';
import { DividendHistoryModal } from './DividendHistoryModal';
import { DividendColumnSettingsModal } from './DividendColumnSettingsModal';
import { EconomicCalendarView } from './EconomicCalendarView';
import { EarningsCalendarView } from './EarningsCalendarView';
import { DollarSign, TrendingUp, Globe, Zap } from 'lucide-react';
import {
  DIVIDEND_COLUMNS,
  DEFAULT_DIVIDEND_COLUMNS,
} from './dividendColumns';
import { useBybitMultiTickers } from '../../hooks/useBybitMultiTickers';
import { useBingXMultiTickers } from '../../hooks/useBingXMultiTickers';
import type {
  DividendCalendarResponse,
  DividendItem,
  DividendViewMode,
  DividendScopeFilter,
  DividendExchange,
  DividendColumnId,
  DividendSortConfig,
  InsightsSubTab,
} from '../../types/dividend';
import type { CalendarDayData } from './DividendDayCell';

export const DividendCalendarPage: React.FC = () => {
  const [activeSubTab, setActiveSubTab] = useState<InsightsSubTab>('dividends');
  const [quantfurySyncing, setQuantfurySyncing] = useState(false);

  // Current selected month
  const [currentDate, setCurrentDate] = useState<Date>(() => new Date());
  const [viewMode, setViewMode] = useState<DividendViewMode>('month');
  const [scopeFilter, setScopeFilter] = useState<DividendScopeFilter>(() => {
    const saved = localStorage.getItem('dividend_scope_filter');
    return (saved === 'bybit' || saved === 'bingx' || saved === 'all')
      ? (saved as DividendScopeFilter)
      : 'all';
  });

  const handleScopeChange = (newScope: DividendScopeFilter) => {
    setScopeFilter(newScope);
    localStorage.setItem('dividend_scope_filter', newScope);
  };

  // Active exchanges to combine when in 'all' ("Todos") mode
  const [comboExchanges, setComboExchanges] = useState<DividendExchange[]>(() => {
    try {
      const saved = localStorage.getItem('dividend_combo_exchanges');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (e) {}
    return ['bybit', 'bingx', 'quantfury'];
  });

  const handleToggleComboExchange = useCallback((ex: DividendExchange) => {
    setComboExchanges((prev) => {
      let next: DividendExchange[];
      if (prev.includes(ex)) {
        if (prev.length === 1) return prev; // Keep at least one active
        next = prev.filter((item) => item !== ex);
      } else {
        next = [...prev, ex];
      }
      localStorage.setItem('dividend_combo_exchanges', JSON.stringify(next));
      return next;
    });
  }, []);

  const handleSetComboExchanges = useCallback((exchanges: DividendExchange[]) => {
    if (exchanges.length === 0) return;
    setComboExchanges(exchanges);
    localStorage.setItem('dividend_combo_exchanges', JSON.stringify(exchanges));
  }, []);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  // Column customization and sorting state (Persisted in localStorage)
  const [visibleColumns, setVisibleColumns] = useState<DividendColumnId[]>(() => {
    const saved = localStorage.getItem('dividend_visible_columns');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          let cols = [...parsed];
          if (!cols.includes('current_price')) {
            cols.push('current_price');
          }
          if (!cols.includes('volume_24h')) {
            const priceIdx = cols.indexOf('current_price');
            if (priceIdx !== -1) {
              cols.splice(priceIdx + 1, 0, 'volume_24h');
            } else {
              cols.push('volume_24h');
            }
          }
          if (!cols.includes('payout_per_investment')) {
            const volIdx = cols.indexOf('volume_24h');
            if (volIdx !== -1) {
              cols.splice(volIdx + 1, 0, 'payout_per_investment');
            } else {
              cols.push('payout_per_investment');
            }
          }
          return cols;
        }
      } catch (e) {}
    }
    return DEFAULT_DIVIDEND_COLUMNS;
  });

  const [columnOrder, setColumnOrder] = useState<DividendColumnId[]>(() => {
    const saved = localStorage.getItem('dividend_column_order');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          let cols = [...parsed];
          if (!cols.includes('current_price')) {
            const symIdx = cols.indexOf('symbol');
            if (symIdx !== -1) {
              cols.splice(symIdx + 1, 0, 'current_price');
            } else {
              cols.push('current_price');
            }
          }
          if (!cols.includes('volume_24h')) {
            const priceIdx = cols.indexOf('current_price');
            if (priceIdx !== -1) {
              cols.splice(priceIdx + 1, 0, 'volume_24h');
            } else {
              cols.push('volume_24h');
            }
          }
          if (!cols.includes('payout_per_investment')) {
            const volIdx = cols.indexOf('volume_24h');
            if (volIdx !== -1) {
              cols.splice(volIdx + 1, 0, 'payout_per_investment');
            } else {
              cols.push('payout_per_investment');
            }
          }
          return cols;
        }
      } catch (e) {}
    }
    return DIVIDEND_COLUMNS.map((c) => c.id);
  });

  const [sortConfig, setSortConfig] = useState<DividendSortConfig>(() => {
    const saved = localStorage.getItem('dividend_sort_config');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed?.field) return parsed;
      } catch (e) {}
    }
    return { field: 'ex_dividend_date', direction: 'asc' };
  });

  const [isColumnModalOpen, setIsColumnModalOpen] = useState(false);

  const handleToggleColumn = (colId: DividendColumnId) => {
    const updated = visibleColumns.includes(colId)
      ? visibleColumns.filter((c) => c !== colId)
      : [...visibleColumns, colId];
    setVisibleColumns(updated);
    localStorage.setItem('dividend_visible_columns', JSON.stringify(updated));
  };

  const handleSetVisibleColumns = (cols: DividendColumnId[]) => {
    setVisibleColumns(cols);
    localStorage.setItem('dividend_visible_columns', JSON.stringify(cols));
  };

  const handleSetColumnOrder = (order: DividendColumnId[]) => {
    setColumnOrder(order);
    localStorage.setItem('dividend_column_order', JSON.stringify(order));
  };

  const handleSortChange = (field: DividendColumnId) => {
    setSortConfig((prev) => {
      let nextDir: 'asc' | 'desc' = 'asc';
      if (prev.field === field) {
        nextDir = prev.direction === 'asc' ? 'desc' : 'asc';
      } else if (['current_price', 'volume_24h', 'payout_per_investment', 'amount', 'dividend_yield_pct', 'indicated_annual_dividend'].includes(field)) {
        nextDir = 'desc';
      }
      const newConfig: DividendSortConfig = { field, direction: nextDir };
      localStorage.setItem('dividend_sort_config', JSON.stringify(newConfig));
      return newConfig;
    });
  };

  // Dividend type filters (Checklist like Thinkorswim)
  const [filterCash, setFilterCash] = useState(true);
  const [filterETF, setFilterETF] = useState(true);
  const [filterSpecial, setFilterSpecial] = useState(true);
  const [filterProjected, setFilterProjected] = useState(true);
  const [filterHidePaused, setFilterHidePaused] = useState(false);

  // Data states
  const [calendarData, setCalendarData] = useState<DividendCalendarResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSlowLoading, setIsSlowLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // History modal state
  const [modalSymbol, setModalSymbol] = useState<string | null>(null);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth() + 1;
  const monthString = `${year}-${String(month).padStart(2, '0')}`;

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetchDividendCalendar({
        month: monthString,
        exchange: scopeFilter,
        search: searchQuery,
      });
      setCalendarData(res);
    } catch (err: any) {
      setError(err.message || 'Error cargando calendario de dividendos');
    } finally {
      setLoading(false);
    }
  }, [monthString, scopeFilter, searchQuery]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    let timer: number | null = null;
    if (loading) {
      timer = window.setTimeout(() => setIsSlowLoading(true), 1200);
    } else {
      setIsSlowLoading(false);
    }
    return () => {
      if (timer) window.clearTimeout(timer);
    };
  }, [loading]);

  const handleSyncMonth = async () => {
    try {
      setSyncing(true);
      await syncDividendsMonth(monthString);
      await loadData();
    } catch (err: any) {
      alert(`Error al sincronizar mes: ${err.message}`);
    } finally {
      setSyncing(false);
    }
  };

  const handleSyncQuantfury = async () => {
    try {
      setQuantfurySyncing(true);
      await syncQuantfuryDividends(monthString);
      await loadData();
    } catch (err: any) {
      alert(`Error al sincronizar Quantfury: ${err.message}`);
    } finally {
      setQuantfurySyncing(false);
    }
  };

  // Month navigation helpers
  const handlePrevMonth = () => {
    setCurrentDate((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
    setSelectedDay(null);
  };

  const handleNextMonth = () => {
    setCurrentDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
    setSelectedDay(null);
  };

  const handlePrevYear = () => {
    setCurrentDate((prev) => new Date(prev.getFullYear() - 1, prev.getMonth(), 1));
    setSelectedDay(null);
  };

  const handleNextYear = () => {
    setCurrentDate((prev) => new Date(prev.getFullYear() + 1, prev.getMonth(), 1));
    setSelectedDay(null);
  };

  const handleToday = () => {
    const now = new Date();
    setCurrentDate(now);
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    setSelectedDay(todayStr);
  };

  // Day navigation helpers (step backward/forward day-by-day, syncing month when crossing boundaries)
  const handlePrevDay = useCallback(() => {
    const currentBase = selectedDay
      ? new Date(Number(selectedDay.slice(0, 4)), Number(selectedDay.slice(5, 7)) - 1, Number(selectedDay.slice(8, 10)))
      : new Date(year, month - 1, 1);
    currentBase.setDate(currentBase.getDate() - 1);
    const newY = currentBase.getFullYear();
    const newM = currentBase.getMonth() + 1;
    const newD = currentBase.getDate();
    const newDayStr = `${newY}-${String(newM).padStart(2, '0')}-${String(newD).padStart(2, '0')}`;

    if (newM !== month || newY !== year) {
      setCurrentDate(new Date(newY, newM - 1, 1));
    }
    setSelectedDay(newDayStr);
  }, [selectedDay, year, month]);

  const handleNextDay = useCallback(() => {
    const currentBase = selectedDay
      ? new Date(Number(selectedDay.slice(0, 4)), Number(selectedDay.slice(5, 7)) - 1, Number(selectedDay.slice(8, 10)))
      : new Date(year, month - 1, 1);
    currentBase.setDate(currentBase.getDate() + 1);
    const newY = currentBase.getFullYear();
    const newM = currentBase.getMonth() + 1;
    const newD = currentBase.getDate();
    const newDayStr = `${newY}-${String(newM).padStart(2, '0')}-${String(newD).padStart(2, '0')}`;

    if (newM !== month || newY !== year) {
      setCurrentDate(new Date(newY, newM - 1, 1));
    }
    setSelectedDay(newDayStr);
  }, [selectedDay, year, month]);

  // Total events matching active combo when in 'all' ("Todos") scope
  const comboTotalCount = useMemo(() => {
    if (!calendarData?.events) return 0;
    return calendarData.events.filter((item) =>
      (comboExchanges.includes('bybit') && !!item.bybit_symbol) ||
      (comboExchanges.includes('bingx') && !!item.bingx_symbol) ||
      (comboExchanges.includes('quantfury') && !!item.quantfury_symbol)
    ).length;
  }, [calendarData, comboExchanges]);

  // Filter events based on checklist checkboxes and active combo scope
  const filteredEvents = useMemo(() => {
    if (!calendarData?.events) return [];

    return calendarData.events.filter((item) => {
      if (item.is_projected && !filterProjected) return false;
      const typeLower = (item.dividend_type || 'cash').toLowerCase();
      const assetLower = (item.asset_type || 'stock').toLowerCase();

      if (assetLower === 'etf' && !filterETF) return false;
      if (typeLower.includes('special') && !filterSpecial) return false;
      if (!typeLower.includes('special') && !item.is_projected && assetLower !== 'etf' && !filterCash) return false;

      // Exchange scope filter
      if (scopeFilter === 'bybit' && !item.bybit_symbol) return false;
      if (scopeFilter === 'bingx' && !item.bingx_symbol) return false;
      if (scopeFilter === 'quantfury' && !item.quantfury_symbol) return false;
      if (scopeFilter === 'all') {
        const inCombo =
          (comboExchanges.includes('bybit') && !!item.bybit_symbol) ||
          (comboExchanges.includes('bingx') && !!item.bingx_symbol) ||
          (comboExchanges.includes('quantfury') && !!item.quantfury_symbol);
        if (!inCombo) return false;
      }

      // If user chooses to hide paused or delisted contracts
      if (filterHidePaused) {
        const bxInactive = item.bingx_status === 'Closed' || item.bingx_status === 'Suspended' || item.bingx_status === 'Delisted';
        if (scopeFilter === 'bingx' && bxInactive) {
          return false;
        }
        if (scopeFilter === 'all' && bxInactive && !item.bybit_symbol && !item.quantfury_symbol) {
          return false;
        }
      }

      return true;
    });
  }, [calendarData, filterCash, filterETF, filterSpecial, filterProjected, filterHidePaused, scopeFilter, comboExchanges]);

  // Group filtered events by date
  const eventsByDate = useMemo(() => {
    const map = new Map<string, DividendItem[]>();
    filteredEvents.forEach((ev) => {
      const d = ev.ex_dividend_date;
      if (!map.has(d)) map.set(d, []);
      map.get(d)!.push(ev);
    });
    return map;
  }, [filteredEvents]);

  // Build calendar matrix (Sunday to Saturday)
  const calendarDays = useMemo<CalendarDayData[]>(() => {
    const firstDayIndex = new Date(year, month - 1, 1).getDay(); // 0 = Sun
    const totalDays = new Date(year, month, 0).getDate();
    const prevMonthDays = new Date(year, month - 1, 0).getDate();

    const days: CalendarDayData[] = [];

    // Preceding days from previous month
    for (let i = firstDayIndex - 1; i >= 0; i--) {
      const dNum = prevMonthDays - i;
      const prevM = month === 1 ? 12 : month - 1;
      const prevY = month === 1 ? year - 1 : year;
      const dateStr = `${prevY}-${String(prevM).padStart(2, '0')}-${String(dNum).padStart(2, '0')}`;
      days.push({
        dateStr,
        dayNumber: dNum,
        isCurrentMonth: false,
        events: eventsByDate.get(dateStr) || [],
      });
    }

    // Days of current month
    for (let i = 1; i <= totalDays; i++) {
      const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
      days.push({
        dateStr,
        dayNumber: i,
        isCurrentMonth: true,
        events: eventsByDate.get(dateStr) || [],
      });
    }

    // Trailing days to fill grid slots
    const remaining = (7 - (days.length % 7)) % 7;
    for (let i = 1; i <= remaining; i++) {
      const nextM = month === 12 ? 1 : month + 1;
      const nextY = month === 12 ? year + 1 : year;
      const dateStr = `${nextY}-${String(nextM).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
      days.push({
        dateStr,
        dayNumber: i,
        isCurrentMonth: false,
        events: eventsByDate.get(dateStr) || [],
      });
    }

    return days;
  }, [year, month, eventsByDate]);

  // Events for table view: if day selected, show that day; otherwise show all month events
  const tableEvents = useMemo(() => {
    if (selectedDay) {
      return eventsByDate.get(selectedDay) || [];
    }
    return filteredEvents;
  }, [selectedDay, eventsByDate, filteredEvents]);

  // Extract symbols for Bybit and BingX WebSocket subscriptions
  const bybitSymbolsToSubscribe = useMemo(() => {
    const set = new Set<string>();
    tableEvents.forEach((item) => {
      if (item.bybit_symbol) set.add(item.bybit_symbol.toUpperCase());
    });
    return Array.from(set);
  }, [tableEvents]);

  const bingxSymbolsToSubscribe = useMemo(() => {
    const set = new Set<string>();
    tableEvents.forEach((item) => {
      if (item.bingx_symbol) set.add(item.bingx_symbol.toUpperCase());
    });
    return Array.from(set);
  }, [tableEvents]);

  const { isConnected: isBybitWsConnected, tickerMap: bybitTickerMap } = useBybitMultiTickers({
    symbols: bybitSymbolsToSubscribe,
    enabled: true,
  });

  const { isConnected: isBingXWsConnected, tickerMap: bingxTickerMap } = useBingXMultiTickers({
    symbols: bingxSymbolsToSubscribe,
    enabled: true,
  });

  // Summary statistics for sidebar
  const stats = useMemo(() => {
    const total = filteredEvents.length;
    const bybitCount = filteredEvents.filter((e) => !!e.bybit_symbol).length;
    const bingxCount = filteredEvents.filter((e) => !!e.bingx_symbol).length;
    const bingxActiveCount = filteredEvents.filter(
      (e) => !!e.bingx_symbol && e.bingx_status === 'Trading'
    ).length;
    const bingxPausedCount = filteredEvents.filter(
      (e) => !!e.bingx_symbol && (e.bingx_status === 'Closed' || e.bingx_status === 'Suspended')
    ).length;
    const quantfuryCount = filteredEvents.filter((e) => !!e.quantfury_symbol).length;
    const projectedCount = filteredEvents.filter((e) => !!e.is_projected).length;
    const sumAmount = filteredEvents.reduce(
      (acc, e) => acc + (typeof e.amount === 'number' && !isNaN(e.amount) ? e.amount : 0),
      0
    );
    const avgAmount = total > 0 ? sumAmount / total : 0;

    let topDividend: DividendItem | null = null;
    filteredEvents.forEach((e) => {
      const eAmt = typeof e.amount === 'number' && !isNaN(e.amount) ? e.amount : 0;
      const topAmt =
        topDividend && typeof topDividend.amount === 'number' && !isNaN(topDividend.amount)
          ? topDividend.amount
          : -1;
      if (!topDividend || eAmt > topAmt) {
        topDividend = e;
      }
    });

    return {
      total,
      bybitCount,
      bingxCount,
      bingxActiveCount,
      bingxPausedCount,
      quantfuryCount,
      projectedCount,
      avgAmount,
      topDividend,
    };
  }, [filteredEvents]);

  return (
    <div className="dividend-page-container">
      {/* Sub-Navigation: Dividendos | Resultados (Earnings) | Datos Económicos Globales */}
      <div className="insights-subnav-bar">
        <div className="insights-subnav-tabs">
          <button
            className={`insights-subtab-btn ${activeSubTab === 'dividends' ? 'active' : ''}`}
            onClick={() => setActiveSubTab('dividends')}
          >
            <DollarSign size={14} color={activeSubTab === 'dividends' ? 'var(--accent-blue)' : 'var(--text-secondary)'} />
            <span>Calendario de Dividendos</span>
          </button>

          <button
            className={`insights-subtab-btn ${activeSubTab === 'earnings' ? 'active' : ''}`}
            onClick={() => setActiveSubTab('earnings')}
          >
            <TrendingUp size={14} color={activeSubTab === 'earnings' ? 'var(--accent-blue)' : 'var(--text-secondary)'} />
            <span>Resultados Corporativos (Earnings)</span>
          </button>

          <button
            className={`insights-subtab-btn ${activeSubTab === 'economic' ? 'active' : ''}`}
            onClick={() => setActiveSubTab('economic')}
          >
            <Globe size={14} color={activeSubTab === 'economic' ? 'var(--accent-blue)' : 'var(--text-secondary)'} />
            <span>Datos Económicos Globales</span>
          </button>
        </div>

        {activeSubTab === 'dividends' && (
          <div className="insights-subnav-actions">
            <button
              className="chip-btn"
              onClick={handleSyncQuantfury}
              disabled={quantfurySyncing}
              title="Sincronizar dividendos oficiales desde Quantfury (Acciones y ETFs)"
            >
              <Zap size={13} color="#f59e0b" className={quantfurySyncing ? 'animate-spin' : ''} />
              <span>{quantfurySyncing ? 'Sincronizando...' : 'Sincronizar Quantfury'}</span>
            </button>
          </div>
        )}
      </div>

      {activeSubTab === 'earnings' && <EarningsCalendarView />}
      {activeSubTab === 'economic' && <EconomicCalendarView />}

      {activeSubTab === 'dividends' && (
        <>
          {/* Top Header Controls Bar */}
          <DividendTopBar
            scopeFilter={scopeFilter}
            onScopeChange={handleScopeChange}
            calendarData={calendarData}
            comboExchanges={comboExchanges}
            onToggleComboExchange={handleToggleComboExchange}
            comboTotalCount={comboTotalCount}
            currentYear={year}
            currentMonth={month}
            onPrevYear={handlePrevYear}
            onPrevMonth={handlePrevMonth}
            onNextMonth={handleNextMonth}
            onNextYear={handleNextYear}
            onToday={handleToday}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            syncing={syncing}
            onSyncMonth={handleSyncMonth}
            selectedDay={selectedDay}
            onPrevDay={handlePrevDay}
            onNextDay={handleNextDay}
          />

          {/* Main Split Layout: Left Sidebar + Central Calendar/Table */}
          <div className="dividend-main-layout">
            <DividendSidebar
              filterCash={filterCash}
              onFilterCashChange={setFilterCash}
              filterETF={filterETF}
              onFilterETFChange={setFilterETF}
              filterSpecial={filterSpecial}
              onFilterSpecialChange={setFilterSpecial}
              filterProjected={filterProjected}
              onFilterProjectedChange={setFilterProjected}
              filterHidePaused={filterHidePaused}
              onFilterHidePausedChange={setFilterHidePaused}
              stats={stats}
              scopeFilter={scopeFilter}
              comboExchanges={comboExchanges}
              onToggleComboExchange={handleToggleComboExchange}
              onSetComboExchanges={handleSetComboExchanges}
              calendarData={calendarData}
            />

            {/* Central Content Area */}
            <main className="dividend-main-content">
              {loading && !calendarData ? (
                <div className="dividend-loading-box">
                  <div className="spinner-large" />
                  <span>
                    {isSlowLoading
                      ? 'Sincronizando mes desde Nasdaq y guardando en base de datos local...'
                      : 'Cargando calendario institucional de dividendos...'}
                  </span>
                </div>
              ) : error ? (
                <div className="dividend-loading-box text-error">
                  <p>{error}</p>
                  <button className="chip-btn active" onClick={loadData}>
                    Reintentar
                  </button>
                </div>
              ) : (
                <>
                  {/* Searched Asset Summary Card */}
                  {calendarData?.search_asset_summary && (
                    <DividendSearchBanner
                      summary={calendarData.search_asset_summary}
                      onOpenHistory={(sym) => setModalSymbol(sym)}
                    />
                  )}

                  {/* Calendar Grid View */}
                  {viewMode === 'month' && (
                    <DividendGrid
                      days={calendarDays}
                      selectedDay={selectedDay}
                      onSelectDay={(dayStr) => setSelectedDay(dayStr || null)}
                      onOpenHistory={(sym) => setModalSymbol(sym)}
                    />
                  )}

                  {/* Bottom Table: Thinkorswim Details Table */}
                  {viewMode === 'list' || selectedDay ? (
                    <DividendDayInspector
                      events={tableEvents}
                      selectedDay={selectedDay}
                      onCloseDay={() => setSelectedDay(null)}
                      onOpenHistory={(sym) => setModalSymbol(sym)}
                      viewMode={viewMode}
                      currentMonthName={MONTH_NAMES[month - 1]}
                      currentYear={year}
                      visibleColumns={visibleColumns}
                      columnOrder={columnOrder}
                      sortConfig={sortConfig}
                      onSortChange={handleSortChange}
                      onOpenColumnSettings={() => setIsColumnModalOpen(true)}
                      bybitTickerMap={bybitTickerMap}
                      bingxTickerMap={bingxTickerMap}
                      isWsConnected={isBybitWsConnected || isBingXWsConnected}
                      scopeFilter={scopeFilter}
                      onPrevDay={handlePrevDay}
                      onNextDay={handleNextDay}
                    />
                  ) : (
                    <div className="dividend-calendar-hint-bar">
                      <span>💡 Haz clic en cualquier día del calendario para ver el detalle de sus dividendos.</span>
                      <button className="text-link-btn" onClick={() => setViewMode('list')}>
                        Ver los {filteredEvents.length} eventos en vista Lista completa →
                      </button>
                    </div>
                  )}
                </>
              )}
            </main>
          </div>
        </>
      )}

      {/* Symbol Historical Dividend Detail Modal */}
      <DividendHistoryModal
        symbol={modalSymbol}
        onClose={() => setModalSymbol(null)}
      />

      {/* Column Customization and Reordering Modal */}
      <DividendColumnSettingsModal
        isOpen={isColumnModalOpen}
        onClose={() => setIsColumnModalOpen(false)}
        columnOrder={columnOrder}
        onSetColumnOrder={handleSetColumnOrder}
        visibleColumns={visibleColumns}
        onToggleColumn={handleToggleColumn}
        onSetVisibleColumns={handleSetVisibleColumns}
      />
    </div>
  );
};
