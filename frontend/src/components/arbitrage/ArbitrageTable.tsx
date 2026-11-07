import React from 'react';
import { RefreshCw, AlertCircle, ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react';
import type { CrossArbitrageItem, ExecutionMode } from '../../types';
import { ArbitrageTableRow } from './ArbitrageTableRow';

export type SortField =
  | 'symbol'
  | 'funding_spread'
  | 'basis'
  | 'fee'
  | 'net_24h'
  | 'net_72h'
  | 'breakeven';

interface ArbitrageTableProps {
  items: CrossArbitrageItem[];
  loading: boolean;
  hasData: boolean;
  error: string | null;
  sortField: SortField | null;
  sortDirection: 'asc' | 'desc';
  onSort: (field: SortField) => void;
  showDetailedSpreads: boolean;
  selectedItemId: string | null;
  onToggleExpand: (item: CrossArbitrageItem) => void;
  capital: number;
  leverage: number;
  mode: ExecutionMode;
}

export const ArbitrageTable: React.FC<ArbitrageTableProps> = ({
  items,
  loading,
  hasData,
  error,
  sortField,
  sortDirection,
  onSort,
  showDetailedSpreads,
  selectedItemId,
  onToggleExpand,
  capital,
  leverage,
  mode,
}) => {
  const totalColSpan = showDetailedSpreads ? 11 : 9;

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown size={12} className="sort-icon-inactive" />;
    }
    return sortDirection === 'asc' ? (
      <ArrowUp size={12} className="sort-icon-active" />
    ) : (
      <ArrowDown size={12} className="sort-icon-active" />
    );
  };

  return (
    <div className="arbitrage-table-wrapper">
      {error ? (
        <div className="arbitrage-error-box">
          <AlertCircle size={20} color="#ef4444" />
          <span>{error}</span>
        </div>
      ) : (
        <table className="arbitrage-table">
          <thead>
            <tr>
              <th className="text-left sortable-th" onClick={() => onSort('symbol')}>
                <div className="th-content left">
                  <span>Activo</span>
                  {renderSortIcon('symbol')}
                </div>
              </th>
              <th className="text-left">Estrategia (Piernas)</th>
              <th className="text-right sortable-th" onClick={() => onSort('funding_spread')}>
                <div className="th-content right">
                  <span>Spread Funding</span>
                  {renderSortIcon('funding_spread')}
                </div>
              </th>
              <th className="text-right sortable-th" onClick={() => onSort('basis')}>
                <div className="th-content right">
                  <span>Precios & Basis</span>
                  {renderSortIcon('basis')}
                </div>
              </th>
              {showDetailedSpreads && (
                <>
                  <th className="text-right">Precio Long In</th>
                  <th className="text-right">Precio Short In</th>
                </>
              )}
              <th className="text-right sortable-th" onClick={() => onSort('fee')}>
                <div className="th-content right">
                  <span>Comisiones Round-Trip</span>
                  {renderSortIcon('fee')}
                </div>
              </th>
              <th className="text-right sortable-th" onClick={() => onSort('net_24h')}>
                <div className="th-content right">
                  <span>★ Ganancia Neta 24h</span>
                  {renderSortIcon('net_24h')}
                </div>
              </th>
              <th className="text-center sortable-th" onClick={() => onSort('breakeven')}>
                <div className="th-content center">
                  <span>Breakeven</span>
                  {renderSortIcon('breakeven')}
                </div>
              </th>
              <th className="text-center">Riesgo Liq. Short</th>
              <th className="text-center">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {loading && !hasData ? (
              <tr>
                <td colSpan={totalColSpan} className="empty-cell">
                  <RefreshCw size={18} className="animate-spin inline mr-2 text-amber-400" />
                  Cargando cotizaciones y funding en tiempo real...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={totalColSpan} className="empty-cell">
                  {loading ? (
                    <div className="flex items-center justify-center gap-2">
                      <RefreshCw size={16} className="animate-spin text-amber-400" />
                      <span>Actualizando oportunidades en tiempo real...</span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-1">
                      <span>No hay oportunidades que coincidan con los filtros seleccionados.</span>
                      <span className="text-xs text-slate-500">Prueba habilitar más exchanges o cambiar a "Todas" las categorías.</span>
                    </div>
                  )}
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <ArbitrageTableRow
                  key={item.id}
                  item={item}
                  showDetailedSpreads={showDetailedSpreads}
                  isExpanded={selectedItemId === item.id}
                  onToggleExpand={() => onToggleExpand(item)}
                  capital={capital}
                  leverage={leverage}
                  mode={mode}
                  totalColSpan={totalColSpan}
                />
              ))
            )}
          </tbody>
        </table>
      )}
    </div>
  );
};
