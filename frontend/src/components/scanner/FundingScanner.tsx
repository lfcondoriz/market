import React, { useMemo, useCallback } from 'react';
import {
  RefreshCw,
  Radio,
  Plus,
  Sliders,
  Calendar,
} from 'lucide-react';
import { useMarket } from '../../context/MarketContext';
import { useFundingScanner } from '../../hooks/useFundingScanner';
import { ScannerKpiCards } from './ScannerKpiCards';
import { ScannerToolbar } from './ScannerToolbar';
import { ScannerTableHeader } from './ScannerTableHeader';
import { ScannerTableRow } from './ScannerTableRow';
import { SCREENER_COLUMNS, TIMEFRAME_COLUMN_PRESETS } from '../../constants/screenerColumns';
import { ColumnSettingsModal } from './ColumnSettingsModal';
import { AddToListModal } from '../watchlist/AddToListModal';

export const FundingScanner: React.FC = () => {
  const {
    setActiveSymbol,
    addCompareSymbol,
    setActiveTab,
    customWatchlists,
    isFavorite,
    toggleFavorite,
  } = useMarket();

  const {
    summary,
    loading,
    error,
    loadData,
    visibleColumns,
    updateVisibleColumns,
    toggleColumn,
    isColumnModalOpen,
    setIsColumnModalOpen,
    categoryFilter,
    setCategoryFilter,
    strategyFilter,
    setStrategyFilter,
    exchangeFilter,
    setExchangeFilter,
    searchQuery,
    setSearchQuery,
    sortColumn,
    sortDirection,
    handleSort,
    selectedWatchlistFilter,
    setSelectedWatchlistFilter,
    addToListSymbol,
    setAddToListSymbol,
    sortedItems,
    tableScrollRef,
    handleTableScroll,
    bybitTickerMap,
    bingxTickerMap,
    isConnected,
    countdown,
  } = useFundingScanner();

  const handleOpenChart = useCallback(
    (symbol: string, exchange?: string) => {
      setActiveSymbol(symbol, exchange);
      setActiveTab('chart');
    },
    [setActiveSymbol, setActiveTab]
  );

  const handleAddToCompare = useCallback(
    (symbol: string, exchange?: string) => {
      addCompareSymbol(symbol, exchange);
      setActiveTab('compare');
    },
    [addCompareSymbol, setActiveTab]
  );

  // Active columns configuration
  const activeColumnsList = useMemo(() => {
    return SCREENER_COLUMNS.filter((c) => visibleColumns.includes(c.id));
  }, [visibleColumns]);

  // CSS Grid template string for columns
  const gridTemplateStyle = useMemo(() => {
    const cols = ['38px']; // Rank
    activeColumnsList.forEach((col) => {
      if (col.id === 'status') {
        cols.push('minmax(110px, 1fr)');
      } else {
        cols.push(`${col.minWidth}px`);
      }
    });
    return cols.join(' ');
  }, [activeColumnsList]);

  // Top KPI calculations
  const topPos = summary?.top_positive?.[0];
  const topNeg = summary?.top_negative?.[0];
  const globalSpread =
    topPos && topNeg
      ? (topPos.live_annualized_apr_pct ?? topPos.annualized_apr_pct) -
        (topNeg.live_annualized_apr_pct ?? topNeg.annualized_apr_pct)
      : 0;

  return (
    <div className="scanner-workspace">
      <div className="scanner-container">
        {/* Header Title & Actions */}
        <div className="scanner-header-row">
          <div>
            <div className="scanner-title-badge-row">
              <h2 className="scanner-title">
                Funding Rates Screener & Market Analytics
              </h2>
              {isConnected && (
                <span className="live-status-pill">
                  <span className="live-dot" />
                  <span>EN VIVO (WS)</span>
                </span>
              )}
            </div>
          </div>

          <div className="scanner-top-actions">
            {countdown !== '--:--:--' && (
              <span className="live-funding-chip" title="Tiempo restante para el próximo cobro de fondeo">
                <Radio size={12} className="pulse-icon" />
                <span>Próximo Cobro: {countdown}</span>
              </span>
            )}

            {/* Column Customizer Button */}
            <button
              className="chip-btn active"
              onClick={() => setIsColumnModalOpen(true)}
              title="Personalizar columnas mostradas en la tabla"
            >
              <Sliders size={13} />
              <span>Columnas ({visibleColumns.length})</span>
            </button>

            <button className="chip-btn active" onClick={() => loadData(false)} title="Recargar datos">
              <RefreshCw size={14} className={loading ? 'spinner' : ''} />
              <span>Actualizar</span>
            </button>
          </div>
        </div>

        {/* Executive KPI Overview Cards */}
        <ScannerKpiCards
          summary={summary}
          topPos={topPos}
          topNeg={topNeg}
          globalSpread={globalSpread}
          onOpenChart={handleOpenChart}
        />

        {/* Filter Controls Toolbar */}
        <ScannerToolbar
          customWatchlists={customWatchlists}
          selectedWatchlistFilter={selectedWatchlistFilter}
          onSelectWatchlistFilter={setSelectedWatchlistFilter}
          exchangeFilter={exchangeFilter}
          onSelectExchangeFilter={setExchangeFilter}
          categoryFilter={categoryFilter}
          onSelectCategoryFilter={setCategoryFilter}
          strategyFilter={strategyFilter}
          onSelectStrategyFilter={setStrategyFilter}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onClearSearch={() => setSearchQuery('')}
        />

        {/* Data Table Container */}
        {error ? (
          <div className="scanner-error-card">{error}</div>
        ) : loading && !summary ? (
          <div className="state-center" style={{ minHeight: '320px' }}>
            <div className="spinner" />
            <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
              Analizando tasas y métricas históricas de base de datos...
            </span>
          </div>
        ) : (
          <div className="scanner-table-card">
            <div className="scanner-table-meta flex flex-wrap items-center justify-between gap-2">
              <span className="scanner-results-count">
                Mostrando {sortedItems.length} de {summary?.total_symbols || 0} activos ({visibleColumns.length} columnas)
              </span>

              {/* Timeframe Presets Quick Selector */}
              <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
                <span className="text-[11px] font-medium text-slate-400 mr-1 flex items-center gap-1">
                  <Calendar size={12} className="text-slate-400" />
                  <span>Horizonte:</span>
                </span>
                {TIMEFRAME_COLUMN_PRESETS.map((preset) => {
                  const isActive =
                    preset.columns.length === visibleColumns.length &&
                    preset.columns.every((c) => visibleColumns.includes(c));
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-all border ${
                        isActive
                          ? 'bg-blue-600/30 text-blue-300 border-blue-500/50 shadow-[0_0_8px_rgba(59,130,246,0.3)]'
                          : 'bg-slate-800/60 text-slate-400 border-slate-700/60 hover:text-slate-200 hover:bg-slate-700/50'
                      }`}
                      onClick={() => updateVisibleColumns(preset.columns)}
                      title={preset.tooltip}
                    >
                      {preset.shortLabel}
                    </button>
                  );
                })}
              </div>

              <button
                className="column-customizer-trigger"
                onClick={() => setIsColumnModalOpen(true)}
                title="Personalizar columnas mostradas en la tabla"
              >
                <Plus size={13} />
                <span>Personalizar ({visibleColumns.length})</span>
              </button>
            </div>

            {/* Scrollable Container with Always-Visible Scrollbars, Lazy Viewport Subscriptions, and Pinned Columns */}
            <div
              className="scanner-table-scroll-container"
              ref={tableScrollRef}
              onScroll={handleTableScroll}
            >
              <div className="scanner-main-table">
                {/* Sticky Header */}
                <ScannerTableHeader
                  gridTemplateStyle={gridTemplateStyle}
                  activeColumnsList={activeColumnsList}
                  sortColumn={sortColumn}
                  sortDirection={sortDirection}
                  onSort={handleSort}
                  onOpenColumnModal={() => setIsColumnModalOpen(true)}
                />

                {/* Table Body */}
                <div className="screener-tbody">
                  {sortedItems.length === 0 ? (
                    <div className="empty-state-message py-8 flex flex-col items-center justify-center gap-3">
                      <p className="text-slate-300 font-medium">
                        No se encontraron activos que coincidan con los filtros seleccionados.
                      </p>
                      {exchangeFilter === 'hyperliquid' && (
                        <div className="bg-slate-800/80 border border-slate-700/80 rounded-lg p-3 text-xs max-w-md text-center shadow-lg">
                          <p className="text-emerald-400 font-semibold mb-1">
                            ℹ️ Hyperliquid es un DEX que únicamente lista contratos Cripto (235 activos).
                          </p>
                          <p className="text-slate-300 mb-2.5 leading-relaxed">
                            Los futuros perpetuos de acciones (Stocks como <strong>PFE</strong>, <strong>NVDA</strong>, <strong>TSLA</strong>) y commodities cotizan en <strong>BingX</strong> y <strong>Bybit</strong>.
                          </p>
                          <div className="flex items-center justify-center gap-2">
                            <button
                              className="px-3 py-1.5 bg-sky-600 hover:bg-sky-500 text-white rounded text-xs font-semibold transition-colors cursor-pointer"
                              onClick={() => setExchangeFilter('all')}
                            >
                              Ver en Todos los Exchanges
                            </button>
                            <button
                              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-sky-400 rounded text-xs font-semibold transition-colors cursor-pointer"
                              onClick={() => setExchangeFilter('bingx')}
                            >
                              Ver en BingX
                            </button>
                          </div>
                        </div>
                      )}
                      {exchangeFilter !== 'all' && exchangeFilter !== 'hyperliquid' && searchQuery && (
                        <button
                          className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-sky-400 rounded text-xs font-semibold transition-colors cursor-pointer"
                          onClick={() => setExchangeFilter('all')}
                        >
                          Buscar "{searchQuery}" en Todos los Exchanges
                        </button>
                      )}
                    </div>
                  ) : (
                    sortedItems.map((item, idx) => (
                      <ScannerTableRow
                        key={`${item.exchange || 'bybit'}_${item.symbol}`}
                        item={item}
                        index={idx}
                        gridTemplateStyle={gridTemplateStyle}
                        activeColumnsList={activeColumnsList}
                        bybitTickerMap={bybitTickerMap}
                        bingxTickerMap={bingxTickerMap}
                        isFavorite={isFavorite(item.symbol)}
                        onToggleFavorite={toggleFavorite}
                        onAddToList={setAddToListSymbol}
                        onOpenChart={handleOpenChart}
                        onAddToCompare={handleAddToCompare}
                      />
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Column Settings Modal */}
      <ColumnSettingsModal
        isOpen={isColumnModalOpen}
        onClose={() => setIsColumnModalOpen(false)}
        visibleColumns={visibleColumns}
        onToggleColumn={toggleColumn}
        onSetVisibleColumns={updateVisibleColumns}
      />

      {/* Add Symbol to Watchlist Modal */}
      <AddToListModal
        symbol={addToListSymbol}
        isOpen={!!addToListSymbol}
        onClose={() => setAddToListSymbol(null)}
      />
    </div>
  );
};
