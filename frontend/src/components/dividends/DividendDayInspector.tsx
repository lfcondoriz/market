import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  SlidersHorizontal,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  Calculator,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { useMarket } from '../../context/MarketContext';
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
import { resolveTargetExchangeAndPrice } from './utils/resolveTargetPrice';
import { InspectorCell } from './cells/InspectorCell';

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
  onPrevDay?: () => void;
  onNextDay?: () => void;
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
  onPrevDay,
  onNextDay,
}) => {
  const { setActiveSymbol, addCompareSymbol, setActiveTab } = useMarket();

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  // Keyboard navigation for jumping between days (ArrowLeft / ArrowRight) and closing (Escape)
  useEffect(() => {
    if (!selectedDay) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target as HTMLElement)?.isContentEditable
      ) {
        return;
      }

      if (e.key === 'ArrowLeft' && onPrevDay) {
        e.preventDefault();
        onPrevDay();
      } else if (e.key === 'ArrowRight' && onNextDay) {
        e.preventDefault();
        onNextDay();
      } else if (e.key === 'Escape' && onCloseDay) {
        e.preventDefault();
        onCloseDay();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedDay, onPrevDay, onNextDay, onCloseDay]);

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

  // Dynamic height state for the day inspector (persisted in localStorage)
  const [regimeFilter, setRegimeFilter] = useState<'all' | '24_7' | 'market_hours' | 'open' | 'delisted'>('all');

  const [inspectorHeight, setInspectorHeight] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('dividend_inspector_height');
      if (saved) {
        const val = parseInt(saved, 10);
        if (!isNaN(val) && val >= 140 && val <= 900) {
          return val;
        }
      }
    } catch {}
    return 280;
  });

  const [isDragging, setIsDragging] = useState<boolean>(false);
  const dragStartYRef = useRef<number>(0);
  const startHeightRef = useRef<number>(0);

  const handleMouseDownResizer = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
    dragStartYRef.current = e.clientY;
    startHeightRef.current = inspectorHeight;
  };

  const handleDoubleClickResizer = () => {
    setInspectorHeight((prev) => (prev > 420 ? 280 : 560));
  };

  const handleToggleExpand = () => {
    setInspectorHeight((prev) => (prev > 420 ? 280 : 560));
  };

  useEffect(() => {
    if (!isDragging) return;

    document.body.style.cursor = 'ns-resize';
    document.body.style.userSelect = 'none';

    const handleMouseMove = (e: MouseEvent) => {
      // Dragging upwards increases inspector height
      const dy = dragStartYRef.current - e.clientY;
      const maxHeight = Math.min(window.innerHeight - 150, 850);
      const newHeight = Math.max(140, Math.min(startHeightRef.current + dy, maxHeight));
      setInspectorHeight(newHeight);
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging]);

  useEffect(() => {
    if (!isDragging) {
      try {
        localStorage.setItem('dividend_inspector_height', String(inspectorHeight));
      } catch {}
    }
  }, [isDragging, inspectorHeight]);

  // Filter columns based on order and visibility
  const activeColumns = useMemo(() => {
    return columnOrder.filter((colId) => visibleColumns.includes(colId));
  }, [columnOrder, visibleColumns]);

  // Sort events
  const sortedEvents = useMemo(() => {
    let list = [...events];
    if (regimeFilter === '24_7') {
      list = list.filter((e) => e.trading_regime === '24_7');
    } else if (regimeFilter === 'market_hours') {
      list = list.filter((e) => e.trading_regime === 'market_hours');
    } else if (regimeFilter === 'open') {
      list = list.filter((e) => e.is_currently_open);
    } else if (regimeFilter === 'delisted') {
      list = list.filter((e) => e.bingx_status === 'Delisted');
    }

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
          const targetA = resolveTargetExchangeAndPrice(a, scopeFilter, bybitTickerMap, bingxTickerMap);
          const targetB = resolveTargetExchangeAndPrice(b, scopeFilter, bybitTickerMap, bingxTickerMap);
          const priceA = targetA?.price ?? -1;
          const priceB = targetB?.price ?? -1;
          return factor * (priceA - priceB);
        }

        case 'volume_24h': {
          const targetA = resolveTargetExchangeAndPrice(a, scopeFilter, bybitTickerMap, bingxTickerMap);
          const targetB = resolveTargetExchangeAndPrice(b, scopeFilter, bybitTickerMap, bingxTickerMap);
          const volA = targetA?.volume24h ?? -1;
          const volB = targetB?.volume24h ?? -1;
          return factor * (volA - volB);
        }

        case 'payout_per_investment': {
          const targetA = resolveTargetExchangeAndPrice(a, scopeFilter, bybitTickerMap, bingxTickerMap);
          const targetB = resolveTargetExchangeAndPrice(b, scopeFilter, bybitTickerMap, bingxTickerMap);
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
  }, [events, sortConfig, scopeFilter, bybitTickerMap, bingxTickerMap, investmentCapital]);

  const colDefMap = useMemo(() => {
    return new Map(DIVIDEND_COLUMNS.map((c) => [c.id, c]));
  }, []);

  return (
    <div
      className={`dividend-table-section ${
        viewMode === 'month' ? 'day-inspector' : 'full-list'
      } ${isDragging ? 'is-resizing' : ''}`}
      style={viewMode === 'month' ? { height: `${inspectorHeight}px` } : undefined}
    >
      {viewMode === 'month' && (
        <div
          className={`day-inspector-resizer ${isDragging ? 'is-dragging' : ''}`}
          onMouseDown={handleMouseDownResizer}
          onDoubleClick={handleDoubleClickResizer}
          title="Arrastra hacia arriba o abajo para cambiar la altura del detalle • Doble clic para alternar tamaño"
        >
          <div className="resizer-handle-pill" />
        </div>
      )}

      <div className="dividend-table-header-row">
        <div className="table-title-box">
          {selectedDay && onPrevDay && (
            <button
              className="day-nav-arrow-btn"
              onClick={onPrevDay}
              title="Ir al día anterior (← tecla izquierda)"
            >
              <ChevronLeft size={14} />
              <span>Día anterior</span>
            </button>
          )}

          <span className="table-title">
            {selectedDay
              ? selectedDay === todayStr
                ? `Detalle de Hoy (${selectedDay})`
                : `Detalle del Día: ${selectedDay}`
              : `Todos los Dividendos de ${currentMonthName} ${currentYear}`}
          </span>

          {selectedDay && onNextDay && (
            <button
              className="day-nav-arrow-btn"
              onClick={onNextDay}
              title="Ir al día siguiente (→ tecla derecha)"
            >
              <span>Día siguiente</span>
              <ChevronRight size={14} />
            </button>
          )}

          {selectedDay === todayStr && (
            <span className="today-badge-chip">HOY</span>
          )}
          <span className="table-count-badge">({sortedEvents.length} eventos)</span>

          {/* Quick Regime Filter Chips */}
          <div className="dividend-regime-filters">
            <button
              type="button"
              className={`regime-filter-btn ${regimeFilter === 'all' ? 'active' : ''}`}
              onClick={() => setRegimeFilter('all')}
              title="Mostrar todos los activos"
            >
              Todos
            </button>
            <button
              type="button"
              className={`regime-filter-btn btn-247 ${regimeFilter === '24_7' ? 'active' : ''}`}
              onClick={() => setRegimeFilter('24_7')}
              title="Mostrar solo activos que operan 24/7 sin cierre (ej. SBUX, AAPL)"
            >
              ⚡ 24/7 ({events.filter((e) => e.trading_regime === '24_7').length})
            </button>
            <button
              type="button"
              className={`regime-filter-btn btn-market ${regimeFilter === 'market_hours' ? 'active' : ''}`}
              onClick={() => setRegimeFilter('market_hours')}
              title="Mostrar solo activos que cierran a las 18:00 hs ART (ej. BP, DUK)"
            >
              🌙 Cierra 18h ({events.filter((e) => e.trading_regime === 'market_hours').length})
            </button>
            <button
              type="button"
              className={`regime-filter-btn btn-open ${regimeFilter === 'open' ? 'active' : ''}`}
              onClick={() => setRegimeFilter('open')}
              title="Mostrar solo activos que están cotizando en este momento"
            >
              🟢 Abiertos ({events.filter((e) => e.is_currently_open).length})
            </button>
            {events.some((e) => e.bingx_status === 'Delisted') && (
              <button
                type="button"
                className={`regime-filter-btn btn-delisted ${regimeFilter === 'delisted' ? 'active' : ''}`}
                onClick={() => setRegimeFilter('delisted')}
                title="Mostrar activos cuyos contratos perpetuos fueron deslistados recientemente en BingX"
              >
                🚫 Deslistados ({events.filter((e) => e.bingx_status === 'Delisted').length})
              </button>
            )}
          </div>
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
              onClick={handleToggleExpand}
              title={
                inspectorHeight > 420
                  ? 'Reducir altura del detalle a 280px'
                  : 'Expandir altura del detalle hacia arriba a 560px'
              }
            >
              {inspectorHeight > 420 ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
              <span>{inspectorHeight > 420 ? 'Reducir' : 'Expandir'}</span>
            </button>
          )}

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
                const target = resolveTargetExchangeAndPrice(
                  item,
                  scopeFilter,
                  bybitTickerMap,
                  bingxTickerMap
                );

                return (
                  <tr
                    key={item.id}
                    className={`dividend-row ${isTodayRow ? 'is-today-row' : ''}`}
                    onClick={() => onOpenHistory(item.symbol)}
                  >
                    {activeColumns.map((colId) => (
                      <InspectorCell
                        key={colId}
                        item={item}
                        colId={colId}
                        isTodayRow={isTodayRow}
                        target={target}
                        investmentCapital={investmentCapital}
                        onOpenHistory={onOpenHistory}
                        onAddCompare={(sym) => addCompareSymbol(sym)}
                        onViewChart={(sym) => {
                          setActiveSymbol(sym);
                          setActiveTab('chart');
                        }}
                      />
                    ))}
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
