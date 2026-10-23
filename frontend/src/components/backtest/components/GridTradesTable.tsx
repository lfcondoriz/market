import React, { useState, useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Filter,
  Bot,
} from 'lucide-react';
import type { GridTradeItem } from '../../../types';
import { formatPrice } from '../../../utils/formatters';

interface GridTradesTableProps {
  trades: GridTradeItem[];
}

export const GridTradesTable: React.FC<GridTradesTableProps> = ({ trades }) => {
  // Trades Table Pagination & Filter State (DataViewer style)
  const [pageSize, setPageSize] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('market_grid_trades_pagesize');
      return saved ? Number(saved) : 50;
    } catch {
      return 50;
    }
  });
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [tradeFilter, setTradeFilter] = useState<'all' | 'buy' | 'sell' | 'init'>('all');

  const handlePageSizeChange = (newSize: number) => {
    setPageSize(newSize);
    setCurrentPage(1);
    try {
      localStorage.setItem('market_grid_trades_pagesize', String(newSize));
    } catch (e) {}
  };

  const handleTradeFilterChange = (filter: 'all' | 'buy' | 'sell' | 'init') => {
    setTradeFilter(filter);
    setCurrentPage(1);
  };

  // Filtered and Paginated Trades (Optimized for instant 60 FPS rendering)
  const filteredTrades = useMemo(() => {
    if (!trades || trades.length === 0) return [];
    if (tradeFilter === 'all') return trades;
    if (tradeFilter === 'init') return trades.filter((t) => t.grid_level === 0);
    if (tradeFilter === 'buy') return trades.filter((t) => t.trade_type === 'buy' && t.grid_level !== 0);
    if (tradeFilter === 'sell') return trades.filter((t) => t.trade_type === 'sell');
    return trades;
  }, [trades, tradeFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredTrades.length / pageSize));
  const validPage = Math.min(Math.max(1, currentPage), totalPages);

  const visibleTrades = useMemo(() => {
    const start = (validPage - 1) * pageSize;
    return filteredTrades.slice(start, start + pageSize);
  }, [filteredTrades, validPage, pageSize]);

  if (!trades || trades.length === 0) {
    return (
      <div className="grid-trades-container">
        <div className="grid-empty-state">
          <Bot size={36} style={{ opacity: 0.5 }} />
          <span>No hay operaciones registradas en el período seleccionado.</span>
        </div>
      </div>
    );
  }

  return (
    <div className="grid-trades-container">
      {/* Top Pagination & Filter Bar */}
      <div className="grid-trades-toolbar">
        {/* Filter Group */}
        <div className="grid-trades-filter-group">
          <span className="grid-trades-filter-label">
            <Filter size={12} />
            <span>Filtrar:</span>
          </span>
          {[
            { id: 'all', label: `Todas (${trades.length})` },
            {
              id: 'buy',
              label: `BUY (${trades.filter((t) => t.trade_type === 'buy' && t.grid_level !== 0).length})`,
            },
            {
              id: 'sell',
              label: `SELL (${trades.filter((t) => t.trade_type === 'sell').length})`,
            },
            {
              id: 'init',
              label: `Inicial (${trades.filter((t) => t.grid_level === 0).length})`,
            },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              className={`grid-trades-filter-btn ${tradeFilter === f.id ? 'active' : ''}`}
              onClick={() => handleTradeFilterChange(f.id as any)}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Page Size Selector */}
        <div className="grid-trades-pagesize-group">
          <span className="grid-trades-filter-label">Filas:</span>
          {[10, 25, 50, 100].map((size) => (
            <button
              key={size}
              type="button"
              className={`grid-trades-pagesize-btn ${pageSize === size ? 'active' : ''}`}
              onClick={() => handlePageSizeChange(size)}
            >
              {size}
            </button>
          ))}
        </div>

        {/* Page Range Info & Navigation Controls */}
        <div className="grid-trades-nav-group">
          <span className="grid-trades-nav-info">
            Mostrando{' '}
            <strong>
              {filteredTrades.length === 0 ? 0 : (validPage - 1) * pageSize + 1} -{' '}
              {Math.min(validPage * pageSize, filteredTrades.length)}
            </strong>{' '}
            de <strong>{filteredTrades.length.toLocaleString()}</strong>
          </span>

          <div className="grid-pagination-controls">
            <button
              type="button"
              className="grid-pagination-btn"
              disabled={validPage <= 1}
              onClick={() => setCurrentPage(1)}
              title="Primera página"
            >
              <ChevronsLeft size={14} />
            </button>
            <button
              type="button"
              className="grid-pagination-btn"
              disabled={validPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              title="Página anterior"
            >
              <ChevronLeft size={14} />
            </button>

            <div className="grid-pagination-page-indicator">
              <span>Página</span>
              <input
                type="number"
                min={1}
                max={totalPages}
                value={validPage}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  if (!isNaN(v) && v >= 1 && v <= totalPages) {
                    setCurrentPage(v);
                  }
                }}
                className="grid-pagination-input"
              />
              <span>de {totalPages}</span>
            </div>

            <button
              type="button"
              className="grid-pagination-btn"
              disabled={validPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              title="Página siguiente"
            >
              <ChevronRight size={14} />
            </button>
            <button
              type="button"
              className="grid-pagination-btn"
              disabled={validPage >= totalPages}
              onClick={() => setCurrentPage(totalPages)}
              title="Última página"
            >
              <ChevronsRight size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Table Wrapper with Sticky Header */}
      <div className="grid-trades-table-wrap">
        <table className="grid-trades-table">
          <thead>
            <tr>
              <th style={{ width: '45px' }}>#</th>
              <th>Fecha y Hora (UTC)</th>
              <th>Operación</th>
              <th>Nivel</th>
              <th style={{ textAlign: 'right' }}>Precio</th>
              <th style={{ textAlign: 'right' }}>Cantidad</th>
              <th style={{ textAlign: 'right' }}>Monto ($)</th>
              <th style={{ textAlign: 'right' }}>Comisión</th>
              <th style={{ textAlign: 'right' }}>Beneficio Ciclo</th>
              <th style={{ textAlign: 'right' }}>Beneficio Acumulado</th>
            </tr>
          </thead>
          <tbody>
            {visibleTrades.map((t, idx) => {
              const globalIdx = (validPage - 1) * pageSize + idx + 1;
              return (
                <tr key={`${globalIdx}_${t.time}`}>
                  <td style={{ color: 'var(--text-muted, #787b86)', fontSize: '10.5px' }}>
                    {globalIdx}
                  </td>
                  <td style={{ color: 'var(--text-muted, #787b86)' }}>
                    {t.timestamp_iso.replace('T', ' ').replace('Z', '')}
                  </td>
                  <td>
                    <span
                      className={
                        t.grid_level === 0
                          ? 'grid-badge-init'
                          : t.trade_type === 'buy'
                          ? 'grid-badge-buy'
                          : 'grid-badge-sell'
                      }
                    >
                      {t.grid_level === 0 ? 'COMPRA INICIAL' : t.trade_type.toUpperCase()}
                    </span>
                  </td>
                  <td
                    style={{
                      color: t.grid_level === 0 ? '#38bdf8' : 'var(--text-muted, #787b86)',
                      fontWeight: t.grid_level === 0 ? 600 : 400,
                    }}
                  >
                    {t.grid_level === 0 ? 'MERCADO' : `G${t.grid_level}`}
                  </td>
                  <td style={{ textAlign: 'right', color: '#ffffff', fontWeight: 600 }}>
                    ${formatPrice(t.price)}
                  </td>
                  <td style={{ textAlign: 'right', color: 'var(--text-muted, #787b86)' }}>
                    {t.qty_coin}
                  </td>
                  <td style={{ textAlign: 'right' }}>${t.amount_usd.toLocaleString()}</td>
                  <td style={{ textAlign: 'right', color: 'var(--text-muted, #787b86)' }}>
                    ${t.fee_usd}
                  </td>
                  <td
                    style={{
                      textAlign: 'right',
                      fontWeight: 700,
                      color:
                        t.profit_usd == null
                          ? 'var(--text-muted, #787b86)'
                          : t.profit_usd >= 0
                          ? '#10b981'
                          : '#ef4444',
                    }}
                  >
                    {t.profit_usd != null ? `${t.profit_usd >= 0 ? '+' : ''}$${t.profit_usd}` : '-'}
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: '#38bdf8' }}>
                    +${t.cumulative_profit_usd.toLocaleString()}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Bottom Pagination Footer */}
      <div className="grid-trades-footer">
        <span className="grid-trades-nav-info">
          Mostrando{' '}
          <strong>
            {filteredTrades.length === 0 ? 0 : (validPage - 1) * pageSize + 1} -{' '}
            {Math.min(validPage * pageSize, filteredTrades.length)}
          </strong>{' '}
          de <strong>{filteredTrades.length.toLocaleString()}</strong> órdenes
        </span>

        <div className="grid-pagination-controls">
          <button
            type="button"
            className="grid-pagination-btn"
            disabled={validPage <= 1}
            onClick={() => setCurrentPage(1)}
            title="Primera página"
          >
            <ChevronsLeft size={14} />
          </button>
          <button
            type="button"
            className="grid-pagination-btn"
            disabled={validPage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            title="Página anterior"
          >
            <ChevronLeft size={14} />
          </button>

          <div className="grid-pagination-page-indicator">
            <span>Página</span>
            <input
              type="number"
              min={1}
              max={totalPages}
              value={validPage}
              onChange={(e) => {
                const v = parseInt(e.target.value, 10);
                if (!isNaN(v) && v >= 1 && v <= totalPages) {
                  setCurrentPage(v);
                }
              }}
              className="grid-pagination-input"
            />
            <span>de {totalPages}</span>
          </div>

          <button
            type="button"
            className="grid-pagination-btn"
            disabled={validPage >= totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            title="Página siguiente"
          >
            <ChevronRight size={14} />
          </button>
          <button
            type="button"
            className="grid-pagination-btn"
            disabled={validPage >= totalPages}
            onClick={() => setCurrentPage(totalPages)}
            title="Última página"
          >
            <ChevronsRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
};
