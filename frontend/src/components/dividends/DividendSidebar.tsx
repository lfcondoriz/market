import React from 'react';
import { Filter, TrendingUp, DollarSign, Layers } from 'lucide-react';
import type {
  DividendItem,
  DividendScopeFilter,
  DividendExchange,
  DividendCalendarResponse,
} from '../../types/dividend';

export interface DividendMonthStats {
  total: number;
  bybitCount: number;
  bingxCount: number;
  bingxActiveCount: number;
  bingxPausedCount: number;
  quantfuryCount: number;
  projectedCount: number;
  avgAmount: number;
  topDividend: DividendItem | null;
}

interface DividendSidebarProps {
  filterCash: boolean;
  onFilterCashChange: (checked: boolean) => void;
  filterETF: boolean;
  onFilterETFChange: (checked: boolean) => void;
  filterSpecial: boolean;
  onFilterSpecialChange: (checked: boolean) => void;
  filterProjected: boolean;
  onFilterProjectedChange: (checked: boolean) => void;
  filterHidePaused: boolean;
  onFilterHidePausedChange: (checked: boolean) => void;
  stats: DividendMonthStats;
  scopeFilter?: DividendScopeFilter;
  comboExchanges?: DividendExchange[];
  onToggleComboExchange?: (exchange: DividendExchange) => void;
  onSetComboExchanges?: (exchanges: DividendExchange[]) => void;
  calendarData?: DividendCalendarResponse | null;
}

export const DividendSidebar: React.FC<DividendSidebarProps> = ({
  filterCash,
  onFilterCashChange,
  filterETF,
  onFilterETFChange,
  filterSpecial,
  onFilterSpecialChange,
  filterProjected,
  onFilterProjectedChange,
  filterHidePaused,
  onFilterHidePausedChange,
  stats,
  scopeFilter = 'all',
  comboExchanges = ['bybit', 'bingx', 'quantfury'],
  onToggleComboExchange,
  onSetComboExchanges,
  calendarData,
}) => {
  return (
    <aside className="dividend-sidebar">
      {/* Event Types Checklist */}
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
              onChange={(e) => onFilterCashChange(e.target.checked)}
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
              onChange={(e) => onFilterETFChange(e.target.checked)}
            />
            <span className="check-badge badge-etf">$$</span>
            <span className="check-label">Distribuciones ETFs</span>
          </label>

          <label className="checklist-item">
            <input
              type="checkbox"
              checked={filterSpecial}
              onChange={(e) => onFilterSpecialChange(e.target.checked)}
            />
            <span className="check-badge badge-special">★</span>
            <span className="check-label">Dividendos Especiales</span>
          </label>

          <label className="checklist-item">
            <input
              type="checkbox"
              checked={filterProjected}
              onChange={(e) => onFilterProjectedChange(e.target.checked)}
            />
            <span className="check-badge badge-projected">~P</span>
            <span className="check-label">Estimados / Proyectados</span>
          </label>

          <label className="checklist-item" title="Ocultar activos que solo tienen contratos pausados/cerrados en BingX (status 25)">
            <input
              type="checkbox"
              checked={filterHidePaused}
              onChange={(e) => onFilterHidePausedChange(e.target.checked)}
            />
            <span className="check-badge badge-paused">⏸</span>
            <span className="check-label">Ocultar Pausados BingX</span>
          </label>
        </div>
      </div>

      {/* Scope Combination Selector when in 'Todos' */}
      {scopeFilter === 'all' && onToggleComboExchange && (
        <div className="dividend-sidebar-section">
          <div className="sidebar-section-title">
            <Layers size={13} />
            <span>Exchanges en Todos</span>
          </div>

          <div className="dividend-checklist">
            <label className="checklist-item" title="Incluir activos con contratos en Bybit">
              <input
                type="checkbox"
                checked={comboExchanges.includes('bybit')}
                onChange={() => onToggleComboExchange('bybit')}
              />
              <span className="live-exchange-pill bybit">BYB</span>
              <span className="check-label">
                Bybit ({calendarData?.bybit_events_count ?? stats.bybitCount})
              </span>
            </label>

            <label className="checklist-item" title="Incluir activos con contratos en BingX">
              <input
                type="checkbox"
                checked={comboExchanges.includes('bingx')}
                onChange={() => onToggleComboExchange('bingx')}
              />
              <span className="live-exchange-pill bingx">BNG</span>
              <span className="check-label">
                BingX ({calendarData?.bingx_events_count ?? stats.bingxCount})
              </span>
            </label>

            <label className="checklist-item" title="Incluir activos disponibles en Quantfury">
              <input
                type="checkbox"
                checked={comboExchanges.includes('quantfury')}
                onChange={() => onToggleComboExchange('quantfury')}
              />
              <span className="live-exchange-pill quantfury">QF</span>
              <span className="check-label">
                Quantfury ({calendarData?.quantfury_events_count ?? stats.quantfuryCount})
              </span>
            </label>
          </div>

          <div className="combo-quick-presets">
            <button
              type="button"
              className={`preset-btn ${comboExchanges.length === 3 ? 'active' : ''}`}
              onClick={() => onSetComboExchanges && onSetComboExchanges(['bybit', 'bingx', 'quantfury'])}
              title="Incluir todos los exchanges (Bybit + BingX + Quantfury)"
            >
              Todos (3)
            </button>
            <button
              type="button"
              className={`preset-btn ${
                comboExchanges.length === 2 &&
                comboExchanges.includes('bybit') &&
                comboExchanges.includes('bingx')
                  ? 'active'
                  : ''
              }`}
              onClick={() => onSetComboExchanges && onSetComboExchanges(['bybit', 'bingx'])}
              title="Combinar solo Bybit y BingX (sin Quantfury)"
            >
              Bybit + BingX
            </button>
          </div>
        </div>
      )}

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
            <span className="stat-name">Activos en BingX:</span>
            <div className="stat-val-stacked">
              <span className="stat-val font-mono font-bold" style={{ color: '#60A5FA' }}>
                {stats.bingxCount}
              </span>
              {stats.bingxPausedCount > 0 && (
                <span className="stat-subval-tag" title={`${stats.bingxActiveCount} operables activos, ${stats.bingxPausedCount} pausados/cerrados por BingX`}>
                  {stats.bingxActiveCount} act · {stats.bingxPausedCount} paus
                </span>
              )}
            </div>
          </div>
          <div className="stat-row">
            <span className="stat-name">Activos en Quantfury:</span>
            <span className="stat-val font-mono font-bold" style={{ color: '#F59E0B' }}>
              {stats.quantfuryCount}
            </span>
          </div>
          <div className="stat-row">
            <span className="stat-name">Proyectados (Est.):</span>
            <span className="stat-val font-mono font-bold" style={{ color: '#F59E0B' }}>
              {stats.projectedCount}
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
                <span className="featured-amt font-mono font-bold text-green">
                  ${typeof stats.topDividend.amount === 'number' ? stats.topDividend.amount.toFixed(2) : '-'}
                </span>
              </div>
              <span className="featured-sub">
                Ex-Date: {stats.topDividend.ex_dividend_date}
              </span>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
