import React from 'react';
import { Plus, ExternalLink, TrendingUp } from 'lucide-react';
import { useMarket } from '../../context/MarketContext';
import type { DividendItem, DividendViewMode } from '../../types/dividend';

interface DividendDayInspectorProps {
  events: DividendItem[];
  selectedDay: string | null;
  onCloseDay: () => void;
  onOpenHistory: (symbol: string) => void;
  viewMode: DividendViewMode;
  currentMonthName: string;
  currentYear: number;
}

export const DividendDayInspector: React.FC<DividendDayInspectorProps> = ({
  events,
  selectedDay,
  onCloseDay,
  onOpenHistory,
  viewMode,
  currentMonthName,
  currentYear,
}) => {
  const { setActiveSymbol, addCompareSymbol, setActiveTab } = useMarket();

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  return (
    <div
      className={`dividend-table-section ${
        viewMode === 'month' ? 'day-inspector' : 'full-list'
      }`}
    >
      <div className="dividend-table-header-row">
        <div className="table-title-box">
          <span className="table-title">
            {selectedDay
              ? selectedDay === todayStr
                ? `Detalle de Hoy (${selectedDay})`
                : `Detalle del Día: ${selectedDay}`
              : `Todos los Dividendos de ${currentMonthName} ${currentYear}`}
          </span>
          {selectedDay === todayStr && (
            <span className="today-badge-chip">HOY</span>
          )}
          <span className="table-count-badge">({events.length} eventos)</span>
        </div>

        {selectedDay && (
          <button
            className="chip-btn"
            onClick={onCloseDay}
            title="Cerrar detalle del día y expandir calendario completo"
          >
            ✕ Cerrar Detalle
          </button>
        )}
      </div>

      {events.length === 0 ? (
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
                <th>Exchanges</th>
                <th className="text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {events.map((item) => {
                const isTodayRow = item.ex_dividend_date === todayStr;
                return (
                  <tr
                    key={item.id}
                    className={`dividend-row ${isTodayRow ? 'is-today-row' : ''}`}
                    onClick={() => onOpenHistory(item.symbol)}
                  >
                    <td className="symbol-cell">
                      <div className="symbol-name-col">
                        <div className="sym-line">
                          <span className="sym-code font-bold">{item.symbol}</span>
                          <span
                            className={`badge-tag ${
                              item.asset_type === 'etf'
                                ? 'badge-etf'
                                : 'badge-cat'
                            }`}
                          >
                            {item.asset_type.toUpperCase()}
                          </span>
                          {item.is_projected && (
                            <span className="badge-tag badge-projected-tag">
                              PROYECTADO
                            </span>
                          )}
                        </div>
                        <span className="comp-name text-muted">
                          {item.company_name || '-'}
                        </span>
                      </div>
                    </td>

                    <td className="font-mono font-bold text-green">
                      ${typeof item.amount === 'number' ? item.amount.toFixed(4) : '-'}
                      {item.is_projected && (
                        <span
                          className="badge-projected-pill"
                          title="Monto y fecha proyectados según periodicidad histórica del fondo"
                        >
                          Est.
                        </span>
                      )}
                    </td>

                    <td className="font-mono text-muted">
                      {item.announcement_date ? (
                        item.announcement_date
                      ) : item.is_projected ? (
                        <span
                          className="badge-pending-announcement"
                          title="Pendiente de reunión de directorio y declaración formal ante la SEC"
                        >
                          Por Anunciar
                        </span>
                      ) : (
                        '-'
                      )}
                    </td>

                    <td className="font-mono font-bold highlight">
                      <div className="ex-date-box">
                        <span>{item.ex_dividend_date}</span>
                        {isTodayRow && <span className="today-badge-chip">HOY</span>}
                      </div>
                    </td>

                    <td className="font-mono text-muted">
                      {item.record_date ? (
                        <div className="record-date-box">
                          <span>{item.record_date}</span>
                          {item.is_projected && (
                            <span
                              className="badge-projected-pill"
                              title="Fecha de corte estimada (regla T+1)"
                            >
                              Est.
                            </span>
                          )}
                        </div>
                      ) : (
                        '-'
                      )}
                    </td>

                    <td className="font-mono text-muted">
                      {item.payment_date ? (
                        <div className="payment-date-box">
                          <span>{item.payment_date}</span>
                          {item.is_projected && (
                            <span
                              className="badge-projected-pill"
                              title="Fecha de pago estimada según ciclos de liquidación"
                            >
                              Est.
                            </span>
                          )}
                        </div>
                      ) : (
                        '-'
                      )}
                    </td>

                    <td className="font-mono text-yellow">
                      {item.dividend_yield_pct != null
                        ? `${Number(item.dividend_yield_pct).toFixed(2)}%`
                        : item.indicated_annual_dividend != null
                        ? `$${Number(item.indicated_annual_dividend).toFixed(2)} / año`
                        : '-'}
                    </td>

                  <td>
                    <div className="exchange-badges-col">
                      {item.bybit_symbol && (
                        <span
                          className="badge-bybit-live"
                          title={`Bybit: ${item.bybit_symbol}`}
                        >
                          {item.bybit_symbol}
                        </span>
                      )}
                      {item.bingx_symbol && (
                        <span
                          className="badge-bingx-live"
                          title={`BingX: ${item.bingx_symbol}`}
                        >
                          {item.bingx_symbol}
                        </span>
                      )}
                      {!item.bybit_symbol && !item.bingx_symbol && (
                        <span className="text-muted">-</span>
                      )}
                    </div>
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
                            onClick={() => addCompareSymbol(item.bybit_symbol!)}
                            title="Agregar a comparador"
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
                          onClick={() => onOpenHistory(item.symbol)}
                          title="Ver historial de dividendos"
                        >
                          <TrendingUp size={12} />
                        </button>
                      )}
                    </div>
                  </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
