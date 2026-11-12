import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Search,
  RefreshCw,
  DollarSign,
  Globe,
} from 'lucide-react';
import { MONTH_NAMES } from './constants';
import type {
  DividendCalendarResponse,
  DividendScopeFilter,
  DividendViewMode,
  DividendExchange,
} from '../../types/dividend';

interface DividendTopBarProps {
  scopeFilter: DividendScopeFilter;
  onScopeChange: (scope: DividendScopeFilter) => void;
  calendarData: DividendCalendarResponse | null;
  comboExchanges?: DividendExchange[];
  onToggleComboExchange?: (exchange: DividendExchange) => void;
  comboTotalCount?: number;
  currentYear: number;
  currentMonth: number;
  onPrevYear: () => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onNextYear: () => void;
  onToday: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  viewMode: DividendViewMode;
  onViewModeChange: (mode: DividendViewMode) => void;
  syncing: boolean;
  onSyncMonth: () => void;
  selectedDay?: string | null;
  onPrevDay?: () => void;
  onNextDay?: () => void;
}

export const DividendTopBar: React.FC<DividendTopBarProps> = ({
  scopeFilter,
  onScopeChange,
  calendarData,
  comboExchanges = ['bybit', 'bingx', 'quantfury'],
  onToggleComboExchange,
  comboTotalCount,
  currentYear,
  currentMonth,
  onPrevYear,
  onPrevMonth,
  onNextMonth,
  onNextYear,
  onToday,
  searchQuery,
  onSearchChange,
  viewMode,
  onViewModeChange,
  syncing,
  onSyncMonth,
  selectedDay,
  onPrevDay,
  onNextDay,
}) => {
  return (
    <div className="dividend-topbar">
      <div className="dividend-topbar-left">
        {/* Watchlist / Scope Selector */}
        <div className="dividend-scope-selector">
          <button
            className={`scope-btn ${scopeFilter === 'bybit' ? 'active' : ''}`}
            onClick={() => onScopeChange('bybit')}
            title="Mostrar solo activos disponibles en Bybit (Perpetuos)"
          >
            <DollarSign size={13} color="#10B981" />
            <span>Bybit</span>
            {calendarData && (
              <span className="count-pill">{calendarData.bybit_events_count}</span>
            )}
          </button>

          <button
            className={`scope-btn ${scopeFilter === 'bingx' ? 'active' : ''}`}
            onClick={() => onScopeChange('bingx')}
            title="Mostrar solo activos disponibles en BingX (Swap TradFi)"
          >
            <DollarSign size={13} color="#60A5FA" />
            <span>BingX</span>
            {calendarData && (
              <span className="count-pill">{calendarData.bingx_events_count}</span>
            )}
          </button>

          <button
            className={`scope-btn ${scopeFilter === 'quantfury' ? 'active' : ''}`}
            onClick={() => onScopeChange('quantfury')}
            title="Mostrar solo activos disponibles en Quantfury (Acciones y ETFs al contado NYSE/NASDAQ)"
          >
            <DollarSign size={13} color="#F59E0B" />
            <span>Quantfury</span>
            {calendarData && (
              <span className="count-pill">{calendarData.quantfury_events_count ?? 0}</span>
            )}
          </button>

          <button
            className={`scope-btn ${scopeFilter === 'all' ? 'active' : ''}`}
            onClick={() => onScopeChange('all')}
            title="Mostrar combinación de exchanges configurada"
          >
            <Globe size={13} color="var(--accent-blue)" />
            <span>Todos</span>
            {calendarData && (
              <span className="count-pill">
                {scopeFilter === 'all' && comboExchanges.length < 3 && comboTotalCount !== undefined
                  ? comboTotalCount
                  : calendarData.total_events}
              </span>
            )}
          </button>

          {scopeFilter === 'all' && onToggleComboExchange && (
            <div className="dividend-combo-pills" title="Elige qué exchanges combinar en 'Todos'">
              <button
                type="button"
                className={`combo-pill bybit ${comboExchanges.includes('bybit') ? 'active' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleComboExchange('bybit');
                }}
                title={
                  comboExchanges.includes('bybit')
                    ? 'Bybit ACTIVO en Todos (clic para desactivar)'
                    : 'Bybit DESACTIVADO (clic para activar)'
                }
              >
                <span className="combo-dot" /> BYB
              </button>
              <button
                type="button"
                className={`combo-pill bingx ${comboExchanges.includes('bingx') ? 'active' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleComboExchange('bingx');
                }}
                title={
                  comboExchanges.includes('bingx')
                    ? 'BingX ACTIVO en Todos (clic para desactivar)'
                    : 'BingX DESACTIVADO (clic para activar)'
                }
              >
                <span className="combo-dot" /> BNG
              </button>
              <button
                type="button"
                className={`combo-pill quantfury ${comboExchanges.includes('quantfury') ? 'active' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleComboExchange('quantfury');
                }}
                title={
                  comboExchanges.includes('quantfury')
                    ? 'Quantfury ACTIVO en Todos (clic para desactivar)'
                    : 'Quantfury DESACTIVADO (clic para activar)'
                }
              >
                <span className="combo-dot" /> QF
              </button>
            </div>
          )}
        </div>

        <div className="topbar-divider" />

        {/* Month Navigation */}
        <div className="dividend-month-nav">
          <button className="icon-btn" onClick={onPrevYear} title="Año anterior">
            <ChevronsLeft size={15} />
          </button>
          <button className="icon-btn" onClick={onPrevMonth} title="Mes anterior">
            <ChevronLeft size={15} />
          </button>

          <button className="dividend-today-btn" onClick={onToday} title="Ir a hoy">
            Hoy
          </button>

          <span className="dividend-current-month">
            {MONTH_NAMES[currentMonth - 1]} {currentYear}
          </span>

          <button className="icon-btn" onClick={onNextMonth} title="Mes siguiente">
            <ChevronRight size={15} />
          </button>
          <button className="icon-btn" onClick={onNextYear} title="Año siguiente">
            <ChevronsRight size={15} />
          </button>
        </div>

        {selectedDay && onPrevDay && onNextDay && (
          <div className="dividend-day-nav-topbar">
            <div className="topbar-divider" />
            <button className="icon-btn day-step-topbar-btn" onClick={onPrevDay} title="Día anterior (←)">
              <ChevronLeft size={14} />
            </button>
            <span className="dividend-current-day-pill" title={`Día seleccionado: ${selectedDay}`}>
              Día {parseInt(selectedDay.slice(8), 10)}
            </span>
            <button className="icon-btn day-step-topbar-btn" onClick={onNextDay} title="Día siguiente (→)">
              <ChevronRight size={14} />
            </button>
          </div>
        )}

        {calendarData && (
          <div
            className={`wallstreet-session-badge ${calendarData.is_stock_market_open ? 'open' : 'closed'}`}
            title={`Horario de Wall Street (NYSE/NASDAQ):\n${calendarData.stock_market_hours || '09:30 - 16:00 EST (11:30 - 18:00 hs ART)'}\n${calendarData.stock_market_status || ''}`}
          >
            <span className="session-status-dot" />
            <span className="session-title">Wall St:</span>
            <span className="session-label">
              {calendarData.is_stock_market_open ? 'Abierto' : 'Cerrado'}
            </span>
            {calendarData.stock_market_countdown && (
              <span className="session-countdown">
                ({calendarData.stock_market_countdown})
              </span>
            )}
          </div>
        )}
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
            onChange={(e) => onSearchChange(e.target.value)}
          />
          {searchQuery && (
            <button className="icon-btn" onClick={() => onSearchChange('')}>
              ✕
            </button>
          )}
        </div>

        {/* View Modes */}
        <div className="dividend-view-tabs">
          <button
            className={`view-tab-btn ${viewMode === 'month' ? 'active' : ''}`}
            onClick={() => onViewModeChange('month')}
          >
            Mes
          </button>
          <button
            className={`view-tab-btn ${viewMode === 'list' ? 'active' : ''}`}
            onClick={() => onViewModeChange('list')}
          >
            Lista
          </button>
        </div>

        {/* Manual Sync Button */}
        <button
          className={`dividend-sync-btn ${syncing ? 'syncing' : ''}`}
          onClick={onSyncMonth}
          disabled={syncing}
          title="Sincronizar eventos de este mes desde Nasdaq"
        >
          <RefreshCw size={13} className={syncing ? 'spin' : ''} />
          <span>{syncing ? 'Sincronizando...' : 'Sincronizar Mes'}</span>
        </button>
      </div>
    </div>
  );
};
