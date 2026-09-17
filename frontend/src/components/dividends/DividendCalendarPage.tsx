import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Search,
  RefreshCw,
  DollarSign,
  Filter,
  TrendingUp,
  ExternalLink,
  Plus,
  Globe,
  Info,
} from 'lucide-react';
import { useMarket } from '../../context/MarketContext';
import {
  fetchDividendCalendar,
  syncDividendsMonth,
} from '../../services/dividendApi';
import { DividendHistoryModal } from './DividendHistoryModal';
import type {
  DividendCalendarResponse,
  DividendItem,
  DividendViewMode,
  DividendScopeFilter,
} from '../../types/dividend';

const MONTH_NAMES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const WEEKDAY_NAMES = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
];

export const DividendCalendarPage: React.FC = () => {
  const {
    setActiveSymbol,
    addCompareSymbol,
    setActiveTab,
  } = useMarket();

  // Current selected month
  const [currentDate, setCurrentDate] = useState<Date>(() => {
    // Default to current date (2026-09)
    return new Date();
  });

  const [viewMode, setViewMode] = useState<DividendViewMode>('month');
  const [scopeFilter, setScopeFilter] = useState<DividendScopeFilter>('bybit');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  // Dividend type filters (Checklist like Thinkorswim)
  const [filterCash, setFilterCash] = useState(true);
  const [filterETF, setFilterETF] = useState(true);
  const [filterSpecial, setFilterSpecial] = useState(true);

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
        only_bybit: scopeFilter === 'bybit',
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
    setCurrentDate(new Date());
    setSelectedDay(null);
  };

  // Filter events based on checkboxes
  const filteredEvents = useMemo(() => {
    if (!calendarData?.events) return [];

    return calendarData.events.filter((item) => {
      const typeLower = (item.dividend_type || 'cash').toLowerCase();
      const assetLower = (item.asset_type || 'stock').toLowerCase();

      if (assetLower === 'etf' && !filterETF) return false;
      if (typeLower.includes('special') && !filterSpecial) return false;
      if (!typeLower.includes('special') && assetLower !== 'etf' && !filterCash) return false;

      return true;
    });
  }, [calendarData, filterCash, filterETF, filterSpecial]);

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
  const calendarDays = useMemo(() => {
    const firstDayIndex = new Date(year, month - 1, 1).getDay(); // 0 = Sun
    const totalDays = new Date(year, month, 0).getDate();
    const prevMonthDays = new Date(year, month - 1, 0).getDate();

    const days: {
      dateStr: string;
      dayNumber: number;
      isCurrentMonth: boolean;
      events: DividendItem[];
    }[] = [];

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

    // Trailing days to fill 35 or 42 grid slots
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

  // Summary statistics for sidebar
  const stats = useMemo<{
    total: number;
    bybitCount: number;
    avgAmount: number;
    topDividend: DividendItem | null;
  }>(() => {
    const total = filteredEvents.length;
    const bybitCount = filteredEvents.filter((e) => !!e.bybit_symbol).length;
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

    return { total, bybitCount, avgAmount, topDividend };
  }, [filteredEvents]);

  return (
    <div className="dividend-page-container">
      {/* Top Header Controls Bar (Thinkorswim Style) */}
      <div className="dividend-topbar">
        <div className="dividend-topbar-left">
          {/* Watchlist / Scope Selector */}
          <div className="dividend-scope-selector">
            <button
              className={`scope-btn ${scopeFilter === 'bybit' ? 'active' : ''}`}
              onClick={() => setScopeFilter('bybit')}
              title="Mostrar solo activos disponibles en Bybit (Perpetuos)"
            >
              <DollarSign size={13} color="#10B981" />
              <span>Bybit Stocks</span>
              {calendarData && (
                <span className="count-pill">{calendarData.bybit_events_count}</span>
              )}
            </button>

            <button
              className={`scope-btn ${scopeFilter === 'all' ? 'active' : ''}`}
              onClick={() => setScopeFilter('all')}
              title="Mostrar todos los activos de Wall Street (Acciones y ETFs de EE.UU.)"
            >
              <Globe size={13} color="var(--accent-blue)" />
              <span>Todo el Mercado</span>
              {calendarData && (
                <span className="count-pill">{calendarData.total_events}</span>
              )}
            </button>
          </div>

          <div className="topbar-divider" />

          {/* Month Navigation */}
          <div className="dividend-month-nav">
            <button className="icon-btn" onClick={handlePrevYear} title="Año anterior">
              <ChevronsLeft size={15} />
            </button>
            <button className="icon-btn" onClick={handlePrevMonth} title="Mes anterior">
              <ChevronLeft size={15} />
            </button>

            <button className="dividend-today-btn" onClick={handleToday} title="Ir a hoy">
              Hoy
            </button>

            <span className="dividend-current-month">
              {MONTH_NAMES[month - 1]} {year}
            </span>

            <button className="icon-btn" onClick={handleNextMonth} title="Mes siguiente">
              <ChevronRight size={15} />
            </button>
            <button className="icon-btn" onClick={handleNextYear} title="Año siguiente">
              <ChevronsRight size={15} />
            </button>
          </div>
        </div>

        {/* Topbar Right: Search + View Modes + Sync */}
        <div className="dividend-topbar-right">
          {/* Search box */}
          <div className="dividend-search-box">
            <Search size={13} color="var(--text-secondary)" />
            <input
              type="text"
              className="dividend-search-input"
              placeholder="Buscar símbolo (ej. AAPL, AVGO, META)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button className="icon-btn" onClick={() => setSearchQuery('')}>
                ✕
              </button>
            )}
          </div>

          {/* View Modes */}
          <div className="dividend-view-tabs">
            <button
              className={`view-tab-btn ${viewMode === 'month' ? 'active' : ''}`}
              onClick={() => setViewMode('month')}
            >
              Mes
            </button>
            <button
              className={`view-tab-btn ${viewMode === 'list' ? 'active' : ''}`}
              onClick={() => setViewMode('list')}
            >
              Lista
            </button>
          </div>

          {/* Manual Sync Button */}
          <button
            className={`dividend-sync-btn ${syncing ? 'syncing' : ''}`}
            onClick={handleSyncMonth}
            disabled={syncing}
            title="Sincronizar eventos de este mes desde Nasdaq"
          >
            <RefreshCw size={13} className={syncing ? 'spin' : ''} />
            <span>{syncing ? 'Sincronizando...' : 'Sincronizar Mes'}</span>
          </button>
        </div>
      </div>

      {/* Main Split Layout: Left Sidebar + Central Calendar/Table */}
      <div className="dividend-main-layout">
        {/* Left Sidebar: Checklist & Stats (Thinkorswim Style) */}
        <aside className="dividend-sidebar">
          <div className="dividend-sidebar-section">
            <div className="sidebar-section-title">
              <Filter size={13} />
              <span>Tipos de Eventos</span>
            </div>

            <div className="dividend-checklist">
              <label className="checklist-item">
                <input
                  type="checkbox"
                  checked={filterCash}
                  onChange={(e) => setFilterCash(e.target.checked)}
                />
                <span className="check-badge badge-dividend">
                  <DollarSign size={12} />
                </span>
                <span className="check-label">Dividendos Ordinarios</span>
              </label>

              <label className="checklist-item">
                <input
                  type="checkbox"
                  checked={filterETF}
                  onChange={(e) => setFilterETF(e.target.checked)}
                />
                <span className="check-badge badge-etf">$$</span>
                <span className="check-label">Distribuciones ETFs</span>
              </label>

              <label className="checklist-item">
                <input
                  type="checkbox"
                  checked={filterSpecial}
                  onChange={(e) => setFilterSpecial(e.target.checked)}
                />
                <span className="check-badge badge-special">★</span>
                <span className="check-label">Dividendos Especiales</span>
              </label>
            </div>
          </div>

          {/* Month Summary Card */}
          <div className="dividend-sidebar-section">
            <div className="sidebar-section-title">
              <TrendingUp size={13} />
              <span>Resumen del Mes</span>
            </div>

            <div className="dividend-sidebar-stats">
              <div className="stat-row">
                <span className="stat-name">Total Eventos:</span>
                <span className="stat-val font-mono">{stats.total}</span>
              </div>
              <div className="stat-row">
                <span className="stat-name">Activos en Bybit:</span>
                <span className="stat-val font-mono text-green font-bold">
                  {stats.bybitCount}
                </span>
              </div>
              <div className="stat-row">
                <span className="stat-name">Monto Promedio:</span>
                <span className="stat-val font-mono">
                  ${stats.avgAmount.toFixed(2)}
                </span>
              </div>
              {stats.topDividend && (
                <div className="stat-card-featured">
                  <span className="featured-label">Mayor Dividendo Anunciado</span>
                  <div className="featured-sym-row">
                    <span className="featured-sym font-bold">
                      {stats.topDividend.symbol}
                    </span>
                    <span className="featured-amt font-mono text-green">
                      ${typeof stats.topDividend.amount === 'number' ? stats.topDividend.amount.toFixed(2) : '0.00'}
                    </span>
                  </div>
                  <span className="featured-date text-muted">
                    Ex-Date: {stats.topDividend.ex_dividend_date}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Quick instructions / Help */}
          <div className="dividend-sidebar-section hint">
            <div className="hint-header">
              <Info size={13} color="var(--accent-cyan)" />
              <span>Impacto en Trading</span>
            </div>
            <p className="hint-text">
              En la fecha <strong>Ex-Dividendo</strong>, el precio spot de la acción descuenta el monto del dividendo.
              En futuros perpetuos de Bybit, se ajusta el contrato para preservar el valor económico.
            </p>
          </div>
        </aside>

        {/* Central Content Area: Calendar Grid + Detailed Table */}
        <div className="dividend-content-area">
          {loading ? (
            <div className="state-center" style={{ gap: '10px' }}>
              <div className="spinner" />
              <span style={{ fontWeight: 600, color: 'var(--text-bright)' }}>
                {isSlowLoading
                  ? 'Sincronizando mes desde Nasdaq y guardando en base de datos local...'
                  : 'Cargando calendario institucional de dividendos...'}
              </span>
              {isSlowLoading && (
                <span className="text-muted" style={{ fontSize: '11px', maxWidth: '420px', textAlign: 'center' }}>
                  La primera descarga de un mes nuevo toma unos segundos para registrar todos los eventos en TimescaleDB. Los accesos siguientes se cargarán al instante.
                </span>
              )}
            </div>
          ) : error ? (
            <div className="state-center text-error">
              <p>{error}</p>
              <button className="chip-btn active" onClick={loadData}>
                Reintentar
              </button>
            </div>
          ) : (
            <>
              {/* Calendar Grid Mode */}
              {viewMode === 'month' && (
                <div className="dividend-calendar-wrapper">
                  {/* Day Headers (Sun - Sat) */}
                  <div className="dividend-calendar-header-row">
                    {WEEKDAY_NAMES.map((name) => (
                      <div key={name} className="calendar-col-header">
                        {name}
                      </div>
                    ))}
                  </div>

                  {/* Calendar Matrix Grid */}
                  <div className="dividend-calendar-grid">
                    {calendarDays.map((cell, idx) => {
                      const isSelected = selectedDay === cell.dateStr;
                      const hasEvents = cell.events.length > 0;
                      const isToday =
                        cell.dateStr === new Date().toISOString().substring(0, 10);

                      return (
                        <div
                          key={idx}
                          className={`calendar-day-cell ${
                            !cell.isCurrentMonth ? 'faded' : ''
                          } ${isSelected ? 'selected' : ''} ${
                            isToday ? 'today' : ''
                          } ${hasEvents ? 'has-events' : ''}`}
                          onClick={() => {
                            if (isSelected) {
                              setSelectedDay(null);
                            } else {
                              setSelectedDay(cell.dateStr);
                            }
                          }}
                        >
                          <div className="day-cell-header">
                            <span className="day-number">{cell.dayNumber}</span>
                            {hasEvents && (
                              <span className="day-event-count">
                                {cell.events.length}
                              </span>
                            )}
                          </div>

                          {/* Event Badges inside Cell */}
                          <div className="day-cell-events">
                            {cell.events.slice(0, 5).map((ev) => (
                              <div
                                key={ev.id}
                                className={`event-badge ${
                                  ev.bybit_symbol ? 'is-bybit' : ''
                                }`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setModalSymbol(ev.symbol);
                                }}
                                title={`${ev.symbol} (${ev.company_name || 'Stock'})\nMonto: $${
                                  typeof ev.amount === 'number' ? ev.amount.toFixed(3) : '-'
                                }\nEx-Date: ${ev.ex_dividend_date}\nPay Date: ${
                                  ev.payment_date || '-'
                                }${ev.bybit_symbol ? '\nOperable en Bybit: ' + ev.bybit_symbol : ''}`}
                              >
                                <span className="badge-dollar-icon">$</span>
                                <span className="badge-sym-text">{ev.symbol}</span>
                              </div>
                            ))}

                            {cell.events.length > 5 && (
                              <div
                                className="event-badge-more"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedDay(cell.dateStr);
                                }}
                              >
                                +{cell.events.length - 5} más
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Bottom Table: Thinkorswim Details Table */}
              <div className="dividend-table-section">
                <div className="dividend-table-header-row">
                  <div className="table-title-box">
                    <span className="table-title">
                      {selectedDay
                        ? `Eventos del Día: ${selectedDay}`
                        : `Todos los Dividendos de ${MONTH_NAMES[month - 1]} ${year}`}
                    </span>
                    <span className="table-count-badge">
                      ({tableEvents.length} eventos)
                    </span>
                  </div>

                  {selectedDay && (
                    <button
                      className="chip-btn"
                      onClick={() => setSelectedDay(null)}
                      title="Ver todos los dividendos del mes"
                    >
                      Ver todo el mes
                    </button>
                  )}
                </div>

                {tableEvents.length === 0 ? (
                  <div className="empty-state-message">
                    No hay dividendos programados para este periodo o filtro.
                  </div>
                ) : (
                  <div className="dividend-table-wrapper">
                    <table className="dividend-data-table main-table">
                      <thead>
                        <tr>
                          <th>Símbolo</th>
                          <th>Monto Dividendo</th>
                          <th>Fecha Anuncio</th>
                          <th>Fecha Ex-Div</th>
                          <th>Fecha Registro</th>
                          <th>Fecha Pago</th>
                          <th>Yield Est.</th>
                          <th>Bybit Perp</th>
                          <th className="text-right">Acciones</th>
                        </tr>
                      </thead>
                      <tbody>
                        {tableEvents.map((item) => (
                          <tr
                            key={item.id}
                            className="dividend-row"
                            onClick={() => setModalSymbol(item.symbol)}
                          >
                            <td className="symbol-cell">
                              <div className="symbol-name-col">
                                <div className="sym-line">
                                  <span className="sym-code font-bold">
                                    {item.symbol}
                                  </span>
                                  <span
                                    className={`badge-tag ${
                                      item.asset_type === 'etf'
                                        ? 'badge-etf'
                                        : 'badge-cat'
                                    }`}
                                  >
                                    {item.asset_type.toUpperCase()}
                                  </span>
                                </div>
                                <span className="comp-name text-muted">
                                  {item.company_name || '-'}
                                </span>
                              </div>
                            </td>

                            <td className="font-mono font-bold text-green">
                              ${typeof item.amount === 'number' ? item.amount.toFixed(4) : '-'}
                            </td>

                            <td className="font-mono text-muted">
                              {item.announcement_date || '-'}
                            </td>

                            <td className="font-mono font-bold highlight">
                              {item.ex_dividend_date}
                            </td>

                            <td className="font-mono text-muted">
                              {item.record_date || '-'}
                            </td>

                            <td className="font-mono text-muted">
                              {item.payment_date || '-'}
                            </td>

                            <td className="font-mono text-yellow">
                              {item.dividend_yield_pct != null
                                ? `${Number(item.dividend_yield_pct).toFixed(2)}%`
                                : item.indicated_annual_dividend != null
                                ? `$${Number(item.indicated_annual_dividend).toFixed(2)} / año`
                                : '-'}
                            </td>

                            <td>
                              {item.bybit_symbol ? (
                                <span className="badge-bybit-live">
                                  {item.bybit_symbol}
                                </span>
                              ) : (
                                <span className="text-muted">-</span>
                              )}
                            </td>

                            <td className="text-right">
                              <div
                                className="row-actions"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {item.bybit_symbol ? (
                                  <>
                                    <button
                                      className="watchlist-action-mini-btn"
                                      onClick={() =>
                                        addCompareSymbol(item.bybit_symbol!)
                                      }
                                      title="Agregar al Comparador de Funding"
                                    >
                                      <Plus size={12} />
                                    </button>
                                    <button
                                      className="watchlist-action-mini-btn"
                                      onClick={() => {
                                        setActiveSymbol(item.bybit_symbol!);
                                        setActiveTab('chart');
                                      }}
                                      title="Ver gráfico interactivo"
                                    >
                                      <ExternalLink size={12} />
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    className="watchlist-action-mini-btn"
                                    onClick={() => setModalSymbol(item.symbol)}
                                    title="Ver historial de dividendos"
                                  >
                                    <TrendingUp size={12} />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Symbol Historical Dividend Detail Modal */}
      <DividendHistoryModal
        symbol={modalSymbol}
        onClose={() => setModalSymbol(null)}
      />
    </div>
  );
};
