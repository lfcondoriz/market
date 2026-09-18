import React, { useMemo } from 'react';
import {
  Plus,
  ExternalLink,
  TrendingUp,
  SlidersHorizontal,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
} from 'lucide-react';
import { useMarket } from '../../context/MarketContext';
import { DIVIDEND_COLUMNS } from './dividendColumns';
import type {
  DividendItem,
  DividendViewMode,
  DividendColumnId,
  DividendSortConfig,
} from '../../types/dividend';

interface DividendDayInspectorProps {
  events: DividendItem[];
  selectedDay: string | null;
  onCloseDay: () => void;
  onOpenHistory: (symbol: string) => void;
  viewMode: DividendViewMode;
  currentMonthName: string;
  currentYear: number;
  visibleColumns: DividendColumnId[];
  columnOrder: DividendColumnId[];
  sortConfig: DividendSortConfig;
  onSortChange: (field: DividendColumnId) => void;
  onOpenColumnSettings: () => void;
}

export const DividendDayInspector: React.FC<DividendDayInspectorProps> = ({
  events,
  selectedDay,
  onCloseDay,
  onOpenHistory,
  viewMode,
  currentMonthName,
  currentYear,
  visibleColumns,
  columnOrder,
  sortConfig,
  onSortChange,
  onOpenColumnSettings,
}) => {
  const { setActiveSymbol, addCompareSymbol, setActiveTab } = useMarket();

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  // Filter columns based on order and visibility
  const activeColumns = useMemo(() => {
    return columnOrder.filter((colId) => visibleColumns.includes(colId));
  }, [columnOrder, visibleColumns]);

  // Sort events
  const sortedEvents = useMemo(() => {
    const list = [...events];
    const { field, direction } = sortConfig;
    const factor = direction === 'asc' ? 1 : -1;

    list.sort((a, b) => {
      let valA: any = null;
      let valB: any = null;

      switch (field) {
        case 'symbol':
          valA = a.symbol || '';
          valB = b.symbol || '';
          return factor * valA.localeCompare(valB);

        case 'company_name':
          valA = a.company_name || '';
          valB = b.company_name || '';
          return factor * valA.localeCompare(valB);

        case 'amount':
          valA = typeof a.amount === 'number' ? a.amount : 0;
          valB = typeof b.amount === 'number' ? b.amount : 0;
          return factor * (valA - valB);

        case 'dividend_yield_pct':
          valA = a.dividend_yield_pct != null ? a.dividend_yield_pct : (a.indicated_annual_dividend || 0);
          valB = b.dividend_yield_pct != null ? b.dividend_yield_pct : (b.indicated_annual_dividend || 0);
          return factor * (valA - valB);

        case 'indicated_annual_dividend':
          valA = a.indicated_annual_dividend || 0;
          valB = b.indicated_annual_dividend || 0;
          return factor * (valA - valB);

        case 'ex_dividend_date':
          valA = a.ex_dividend_date || '';
          valB = b.ex_dividend_date || '';
          return factor * valA.localeCompare(valB);

        case 'announcement_date':
          valA = a.announcement_date || '';
          valB = b.announcement_date || '';
          return factor * valA.localeCompare(valB);

        case 'record_date':
          valA = a.record_date || '';
          valB = b.record_date || '';
          return factor * valA.localeCompare(valB);

        case 'payment_date':
          valA = a.payment_date || '';
          valB = b.payment_date || '';
          return factor * valA.localeCompare(valB);

        case 'frequency':
          valA = a.frequency || '';
          valB = b.frequency || '';
          return factor * valA.localeCompare(valB);

        case 'asset_type':
          valA = a.asset_type || '';
          valB = b.asset_type || '';
          return factor * valA.localeCompare(valB);

        case 'dividend_type':
          valA = a.dividend_type || '';
          valB = b.dividend_type || '';
          return factor * valA.localeCompare(valB);

        default:
          return 0;
      }
    });

    return list;
  }, [events, sortConfig]);

  const colDefMap = useMemo(() => {
    return new Map(DIVIDEND_COLUMNS.map((c) => [c.id, c]));
  }, []);

  const renderCellContent = (item: DividendItem, colId: DividendColumnId, isTodayRow: boolean) => {
    switch (colId) {
      case 'symbol':
        return (
          <td key={colId} className="symbol-cell">
            <div className="symbol-name-col">
              <div className="sym-line">
                <span className="sym-code font-bold">{item.symbol}</span>
                <span
                  className={`badge-tag ${
                    item.asset_type === 'etf' ? 'badge-etf' : 'badge-cat'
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
        );

      case 'company_name':
        return (
          <td key={colId} className="text-secondary font-medium">
            {item.company_name || '-'}
          </td>
        );

      case 'amount':
        return (
          <td key={colId} className="font-mono font-bold text-green">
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
        );

      case 'dividend_yield_pct':
        return (
          <td key={colId} className="font-mono text-yellow font-bold">
            {item.dividend_yield_pct != null
              ? `${Number(item.dividend_yield_pct).toFixed(2)}%`
              : item.indicated_annual_dividend != null
              ? `$${Number(item.indicated_annual_dividend).toFixed(2)} / año`
              : '-'}
          </td>
        );

      case 'indicated_annual_dividend':
        return (
          <td key={colId} className="font-mono text-yellow">
            {item.indicated_annual_dividend != null
              ? `$${Number(item.indicated_annual_dividend).toFixed(2)}`
              : '-'}
          </td>
        );

      case 'announcement_date':
        return (
          <td key={colId} className="font-mono text-muted">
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
        );

      case 'ex_dividend_date':
        return (
          <td key={colId} className="font-mono font-bold highlight">
            <div className="ex-date-box">
              <span>{item.ex_dividend_date}</span>
              {isTodayRow && <span className="today-badge-chip">HOY</span>}
            </div>
          </td>
        );

      case 'record_date':
        return (
          <td key={colId} className="font-mono text-muted">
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
        );

      case 'payment_date':
        return (
          <td key={colId} className="font-mono text-muted">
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
        );

      case 'frequency':
        return (
          <td key={colId}>
            <span className="badge-tag badge-frequency">
              {item.frequency || 'Trimestral'}
            </span>
          </td>
        );

      case 'asset_type':
        return (
          <td key={colId}>
            <span className={`badge-tag ${item.asset_type === 'etf' ? 'badge-etf' : 'badge-cat'}`}>
              {(item.asset_type || 'stock').toUpperCase()}
            </span>
          </td>
        );

      case 'dividend_type':
        return (
          <td key={colId} className="text-secondary text-capitalize">
            {item.dividend_type || 'Cash'}
          </td>
        );

      case 'exchanges':
        return (
          <td key={colId}>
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
        );

      case 'actions':
        return (
          <td key={colId} className="text-right">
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
        );

      default:
        return <td key={colId}>-</td>;
    }
  };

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
          <span className="table-count-badge">({sortedEvents.length} eventos)</span>
        </div>

        <div className="table-header-actions">
          {/* Column Settings Modal Trigger */}
          <button
            className="chip-btn"
            onClick={onOpenColumnSettings}
            title="Personalizar columnas visibles y orden"
          >
            <SlidersHorizontal size={13} />
            <span>Columnas ({activeColumns.length})</span>
          </button>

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
      </div>

      {sortedEvents.length === 0 ? (
        <div className="empty-state-message">
          No hay dividendos programados para este periodo o filtro.
        </div>
      ) : (
        <div className="dividend-table-wrapper">
          <table className="dividend-data-table main-table">
            <thead>
              <tr>
                {activeColumns.map((colId) => {
                  const colDef = colDefMap.get(colId);
                  if (!colDef) return null;
                  const isSorted = sortConfig.field === colId;

                  return (
                    <th
                      key={colId}
                      className={`${colDef.sortable ? 'sortable-th' : ''} ${
                        isSorted ? 'active-sort' : ''
                      } ${colId === 'actions' ? 'text-right' : ''}`}
                      onClick={() => colDef.sortable && onSortChange(colId)}
                      title={
                        colDef.sortable
                          ? `Ordenar por ${colDef.label} (${
                              isSorted && sortConfig.direction === 'asc'
                                ? 'descendente'
                                : 'ascendente'
                            })`
                          : undefined
                      }
                    >
                      <div
                        className={`th-content ${
                          colId === 'actions' ? 'justify-end' : ''
                        }`}
                      >
                        <span>{colDef.label}</span>
                        {colDef.sortable && (
                          <span className="sort-icon-box">
                            {isSorted ? (
                              sortConfig.direction === 'asc' ? (
                                <ArrowUp size={12} color="var(--accent-blue)" />
                              ) : (
                                <ArrowDown size={12} color="var(--accent-blue)" />
                              )
                            ) : (
                              <ArrowUpDown size={11} className="sort-idle" />
                            )}
                          </span>
                        )}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {sortedEvents.map((item) => {
                const isTodayRow = item.ex_dividend_date === todayStr;
                return (
                  <tr
                    key={item.id}
                    className={`dividend-row ${isTodayRow ? 'is-today-row' : ''}`}
                    onClick={() => onOpenHistory(item.symbol)}
                  >
                    {activeColumns.map((colId) =>
                      renderCellContent(item, colId, isTodayRow)
                    )}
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
