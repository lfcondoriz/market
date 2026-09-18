import React, { useState, useMemo, useCallback } from 'react';
import {
  Plus,
  ExternalLink,
  TrendingUp,
  SlidersHorizontal,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  Calculator,
} from 'lucide-react';
import { useMarket } from '../../context/MarketContext';
import { formatUsdCompact } from '../../utils/formatters';
import { DIVIDEND_COLUMNS } from './dividendColumns';
import type {
  DividendItem,
  DividendViewMode,
  DividendScopeFilter,
  DividendColumnId,
  DividendSortConfig,
} from '../../types/dividend';
import type { LiveTickerData } from '../../hooks/useBybitWebSocket';
import type { BingXLiveTickerData } from '../../hooks/useBingXMultiTickers';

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
  bybitTickerMap?: Map<string, LiveTickerData>;
  bingxTickerMap?: Map<string, BingXLiveTickerData>;
  isWsConnected?: boolean;
  scopeFilter?: DividendScopeFilter;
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
  bybitTickerMap,
  bingxTickerMap,
  isWsConnected,
  scopeFilter = 'all',
}) => {
  const { setActiveSymbol, addCompareSymbol, setActiveTab } = useMarket();

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  // Capital simulation base (persisted, default $10,000 USD)
  const [investmentCapital, setInvestmentCapital] = useState<number>(() => {
    const saved = localStorage.getItem('dividend_sim_capital');
    return saved ? Math.max(1, Number(saved)) || 10000 : 10000;
  });

  const handleCapitalChange = (val: number) => {
    const clean = Math.max(1, val);
    setInvestmentCapital(clean);
    localStorage.setItem('dividend_sim_capital', String(clean));
  };

  // Get target single exchange and live price according to active scope or asset exchange
  const getTargetExchangeAndPrice = useCallback(
    (item: DividendItem) => {
      // Resolve Bybit price & volume: live WebSocket tick takes priority, then backend snapshot
      const bybitLive = item.bybit_symbol && bybitTickerMap ? bybitTickerMap.get(item.bybit_symbol) : undefined;
      const rawBybitPrice = bybitLive?.lastPrice ?? item.bybit_price;
      const bybitPrice = rawBybitPrice != null && !isNaN(rawBybitPrice) ? rawBybitPrice : undefined;
      const rawBybitPnl = bybitLive?.price24hPct ?? item.bybit_pnl_pct;
      const bybitPnl = rawBybitPnl != null && !isNaN(rawBybitPnl) ? rawBybitPnl : undefined;
      const rawBybitVol = bybitLive?.turnover24h ?? item.bybit_volume_24h;
      const bybitVolume = rawBybitVol != null && !isNaN(rawBybitVol) ? rawBybitVol : undefined;

      // Resolve BingX price & volume: live WebSocket tick takes priority, then backend snapshot
      const bingxLive = item.bingx_symbol && bingxTickerMap ? bingxTickerMap.get(item.bingx_symbol) : undefined;
      const rawBingxPrice = bingxLive?.lastPrice ?? item.bingx_price;
      const bingxPrice = rawBingxPrice != null && !isNaN(rawBingxPrice) ? rawBingxPrice : undefined;
      const rawBingxPnl = bingxLive?.price24hPct ?? item.bingx_pnl_pct;
      const bingxPnl = rawBingxPnl != null && !isNaN(rawBingxPnl) ? rawBingxPnl : undefined;
      const rawBingxVol = bingxLive?.turnover ?? item.bingx_volume_24h;
      const bingxVolume = rawBingxVol != null && !isNaN(rawBingxVol) ? rawBingxVol : undefined;

      if (scopeFilter === 'bingx') {
        if (item.bingx_symbol) {
          return {
            exchange: 'bingx' as const,
            symbol: item.bingx_symbol,
            price: bingxPrice,
            pnlPct: bingxPnl,
            volume24h: bingxVolume,
          };
        }
        return null;
      }

      if (scopeFilter === 'bybit') {
        if (item.bybit_symbol) {
          return {
            exchange: 'bybit' as const,
            symbol: item.bybit_symbol,
            price: bybitPrice,
            pnlPct: bybitPnl,
            volume24h: bybitVolume,
          };
        }
        return null;
      }

      // scopeFilter === 'all': Single price for its own exchange!
      // 1. If Bybit has a valid price, display Bybit
      if (item.bybit_symbol && bybitPrice !== undefined) {
        return {
          exchange: 'bybit' as const,
          symbol: item.bybit_symbol,
          price: bybitPrice,
          pnlPct: bybitPnl,
          volume24h: bybitVolume,
        };
      }

      // 2. If Bybit has no price (or not traded on Bybit), but BingX has a price, display BingX
      if (item.bingx_symbol && bingxPrice !== undefined) {
        return {
          exchange: 'bingx' as const,
          symbol: item.bingx_symbol,
          price: bingxPrice,
          pnlPct: bingxPnl,
          volume24h: bingxVolume,
        };
      }

      // 3. If neither has a price yet, point to the available contract
      if (item.bybit_symbol) {
        return {
          exchange: 'bybit' as const,
          symbol: item.bybit_symbol,
          price: undefined,
          pnlPct: undefined,
          volume24h: bybitVolume,
        };
      }

      if (item.bingx_symbol) {
        return {
          exchange: 'bingx' as const,
          symbol: item.bingx_symbol,
          price: undefined,
          pnlPct: undefined,
          volume24h: bingxVolume,
        };
      }

      return null;
    },
    [scopeFilter, bybitTickerMap, bingxTickerMap]
  );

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

        case 'current_price': {
          const targetA = getTargetExchangeAndPrice(a);
          const targetB = getTargetExchangeAndPrice(b);
          const priceA = targetA?.price ?? -1;
          const priceB = targetB?.price ?? -1;
          return factor * (priceA - priceB);
        }

        case 'volume_24h': {
          const targetA = getTargetExchangeAndPrice(a);
          const targetB = getTargetExchangeAndPrice(b);
          const volA = targetA?.volume24h ?? -1;
          const volB = targetB?.volume24h ?? -1;
          return factor * (volA - volB);
        }

        case 'payout_per_investment': {
          const targetA = getTargetExchangeAndPrice(a);
          const targetB = getTargetExchangeAndPrice(b);
          const priceA = targetA?.price ?? 0;
          const priceB = targetB?.price ?? 0;
          const amtA = typeof a.amount === 'number' ? a.amount : 0;
          const amtB = typeof b.amount === 'number' ? b.amount : 0;

          const payoutA = priceA > 0 && amtA > 0 ? (investmentCapital / priceA) * amtA : -1;
          const payoutB = priceB > 0 && amtB > 0 ? (investmentCapital / priceB) * amtB : -1;
          return factor * (payoutA - payoutB);
        }

        case 'dividend_type':
          valA = a.dividend_type || '';
          valB = b.dividend_type || '';
          return factor * valA.localeCompare(valB);

        default:
          return 0;
      }
    });

    return list;
  }, [events, sortConfig, getTargetExchangeAndPrice, investmentCapital]);

  const colDefMap = useMemo(() => {
    return new Map(DIVIDEND_COLUMNS.map((c) => [c.id, c]));
  }, []);

  const formatPrice = (p: number | null | undefined): string => {
    if (p == null || isNaN(p)) return '-';
    if (p >= 1000) return p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (p >= 1) return p.toFixed(2);
    return p.toFixed(4);
  };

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

      case 'current_price': {
        const target = getTargetExchangeAndPrice(item);

        if (!target || target.price == null || isNaN(target.price)) {
          return (
            <td key={colId} className="live-price-cell">
              <span className="text-muted font-mono">-</span>
            </td>
          );
        }

        return (
          <td key={colId} className="live-price-cell">
            <div
              className="single-live-price"
              title={`${target.exchange === 'bybit' ? 'Bybit' : 'BingX'} (${target.symbol}): $${target.price}`}
            >
              <span className={`live-exchange-pill ${target.exchange}`}>
                {target.exchange === 'bybit' ? 'BYB' : 'BNG'}
              </span>
              <span className="live-price-text font-mono font-bold">
                ${formatPrice(target.price)}
              </span>
              {target.pnlPct != null && !isNaN(target.pnlPct) && (
                <span className={`live-pnl-badge ${target.pnlPct >= 0 ? 'up' : 'down'}`}>
                  {target.pnlPct >= 0 ? '+' : ''}{target.pnlPct.toFixed(1)}%
                </span>
              )}
            </div>
          </td>
        );
      }

      case 'volume_24h': {
        const target = getTargetExchangeAndPrice(item);
        if (!target || target.volume24h == null || isNaN(target.volume24h)) {
          return (
            <td key={colId} className="volume-24h-cell">
              <span className="text-muted font-mono">-</span>
            </td>
          );
        }

        return (
          <td key={colId} className="volume-24h-cell font-mono">
            <div
              className="volume-24h-box"
              title={`Volumen 24h (${target.exchange === 'bybit' ? 'Bybit' : 'BingX'}): $${target.volume24h.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT`}
            >
              <span className={`live-exchange-pill ${target.exchange}`}>
                {target.exchange === 'bybit' ? 'BYB' : 'BNG'}
              </span>
              <span className="volume-24h-val font-semibold">
                {formatUsdCompact(target.volume24h)}
              </span>
            </div>
          </td>
        );
      }

      case 'payout_per_investment': {
        const target = getTargetExchangeAndPrice(item);
        const price = target?.price;
        const amt = typeof item.amount === 'number' ? item.amount : null;

        if (price == null || isNaN(price) || price <= 0 || amt == null || isNaN(amt) || amt <= 0) {
          return (
            <td key={colId} className="live-price-cell">
              <span className="text-muted font-mono">-</span>
            </td>
          );
        }

        const shares = investmentCapital / price;
        const payout = shares * amt;
        const payoutPct = (amt / price) * 100;

        return (
          <td key={colId} className="payout-invest-cell font-mono">
            <div
              className="payout-invest-box"
              title={`Inversión Base: $${investmentCapital.toLocaleString('en-US')} USD\nAcciones Compradas: ≈ ${shares.toFixed(4)} acc.\nMonto Dividendo: $${amt.toFixed(4)} por acción\nPago Total Recibido: $${payout.toFixed(4)} USD (${payoutPct.toFixed(2)}% del capital)`}
            >
              <span className="payout-cash-value font-bold text-green">
                +${payout >= 1000 ? payout.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : payout.toFixed(2)}
              </span>
              <span className="payout-shares-sub text-muted">
                ≈ {shares >= 100 ? shares.toFixed(1) : shares.toFixed(2)} acc. ({payoutPct.toFixed(2)}%)
              </span>
            </div>
          </td>
        );
      }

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
          {isWsConnected && (
            <span className="live-ws-indicator" title="Precios actualizados en vivo vía WebSocket (Bybit y BingX)">
              <span className="live-ws-dot" /> Live WS
            </span>
          )}

          {/* Capital Simulator Input */}
          <div
            className="capital-sim-widget"
            title="Simulador de Retorno: Define tu capital de inversión base para calcular el cobro exacto en dólares de cada dividendo"
          >
            <Calculator size={13} className="text-muted" />
            <span className="sim-label text-muted">Capital:</span>
            <div className="sim-input-wrapper">
              <span className="sim-currency font-mono">$</span>
              <input
                type="number"
                min="100"
                step="1000"
                value={investmentCapital}
                onChange={(e) => handleCapitalChange(Number(e.target.value) || 10000)}
                className="sim-input font-mono font-bold"
              />
              <span className="sim-unit font-mono">USD</span>
            </div>
          </div>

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
                        <span>
                          {colId === 'payout_per_investment'
                            ? `Pago / $${investmentCapital >= 1000 ? (investmentCapital / 1000) + 'k' : investmentCapital} USD`
                            : colDef.label}
                        </span>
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
