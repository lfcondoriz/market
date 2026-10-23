import React, { useMemo, useCallback } from 'react';
import {
  RefreshCw,
  Radio,
  Plus,
  CandlestickChart,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Sliders,
  Star,
  FolderPlus,
} from 'lucide-react';
import { useMarket } from '../../context/MarketContext';
import { useFundingScanner } from '../../hooks/useFundingScanner';
import { ScannerKpiCards } from './ScannerKpiCards';
import { ScannerToolbar } from './ScannerToolbar';
import {
  formatFundingPct,
  formatAprPct,
  formatPrice,
  formatUsdCompact,
  formatCompactVolume,
} from '../../utils/formatters';
import { SCREENER_COLUMNS } from '../../constants/screenerColumns';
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
            <div className="scanner-table-meta">
              <span className="scanner-results-count">
                Mostrando {sortedItems.length} de {summary?.total_symbols || 0} activos ({visibleColumns.length} columnas)
              </span>
              <button
                className="column-customizer-trigger"
                onClick={() => setIsColumnModalOpen(true)}
                title="Personalizar columnas mostradas en la tabla"
              >
                <Plus size={13} />
                <span>Agregar / Quitar Columnas ({visibleColumns.length})</span>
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
                <div
                  className="screener-tr screener-thead"
                  style={{ gridTemplateColumns: gridTemplateStyle }}
                >
                  <span className="screener-th th-rank sticky-rank">#</span>

                  {activeColumnsList.map((col) => {
                    const isSorted = sortColumn === col.id;
                    const isPinnedSym = col.id === 'symbol';
                    const isPinnedActions = col.id === 'actions';

                    if (isPinnedActions) {
                      return (
                        <span
                          key={col.id}
                          className={`screener-th sticky-actions ${
                            col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                          }`}
                          style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '4px' }}
                          title={col.tooltip}
                        >
                          <span onClick={() => handleSort(col.id)} style={{ cursor: 'pointer' }}>
                            {col.shortLabel || col.label}
                          </span>
                          <button
                            type="button"
                            className="header-add-col-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              setIsColumnModalOpen(true);
                            }}
                            title="Personalizar y agregar columnas (+)"
                          >
                            <Plus size={11} />
                          </button>
                        </span>
                      );
                    }

                    return (
                      <span
                        key={col.id}
                        className={`screener-th ${
                          col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                        } ${isPinnedSym ? 'sticky-sym' : ''}`}
                        onClick={() => handleSort(col.id)}
                        title={col.tooltip}
                      >
                        <span className="truncate">{col.shortLabel || col.label}</span>
                        {isSorted ? (
                          sortDirection === 'asc' ? (
                            <ArrowUp size={11} className="shrink-0" />
                          ) : (
                            <ArrowDown size={11} className="shrink-0" />
                          )
                        ) : (
                          <ArrowUpDown size={10} className="dim-sort shrink-0" />
                        )}
                      </span>
                    );
                  })}
                </div>

                {/* Table Body */}
                <div className="screener-tbody">
                  {sortedItems.length === 0 ? (
                    <div className="empty-state-message">
                      No se encontraron activos que coincidan con los filtros seleccionados.
                    </div>
                  ) : (
                    sortedItems.map((item, idx) => {
                      const isBingX = (item.exchange || '').toLowerCase() === 'bingx';
                      const bybitT = isBingX ? undefined : bybitTickerMap.get(item.symbol);
                      const bingxT = isBingX
                        ? (bingxTickerMap.get(item.symbol) || (item.api_symbol ? bingxTickerMap.get(item.api_symbol) : undefined))
                        : undefined;
                      const isWsLive = isBingX ? (bingxT?.lastPrice !== undefined) : (bybitT?.fundingRatePct !== undefined);

                      // Live Predicted Rate & APR
                      const liveRatePct =
                        (isBingX ? undefined : bybitT?.fundingRatePct) ??
                        item.live_funding_rate_pct ??
                        item.latest_funding_rate_pct;
                      const liveApr =
                        (isBingX ? undefined : bybitT?.aprEstimate) ??
                        item.live_annualized_apr_pct ??
                        item.annualized_apr_pct;

                      // Settled Rate
                      const settledRatePct =
                        item.settled_funding_rate_pct ?? item.latest_funding_rate_pct;
                      const settledApr =
                        item.settled_annualized_apr_pct ?? item.annualized_apr_pct;

                      // Live Price
                      const livePrice = (isBingX ? bingxT?.lastPrice : bybitT?.lastPrice) ?? item.last_price;

                      const isBull = liveRatePct > 0;
                      const isNeutral = Math.abs(liveRatePct) < 0.002;

                      return (
                        <div
                          key={`${item.exchange || (isBingX ? 'bingx' : 'bybit')}_${item.symbol}`}
                          className="screener-tr screener-row"
                          style={{ gridTemplateColumns: gridTemplateStyle }}
                          onClick={() => handleOpenChart(item.symbol, item.exchange)}
                          title={`Clic para abrir gráfico de ${item.symbol}`}
                        >
                          <span className="screener-td td-rank sticky-rank">{idx + 1}</span>

                          {activeColumnsList.map((col) => {
                            switch (col.id) {
                              case 'symbol': {
                                const isFav = isFavorite(item.symbol);
                                const isClosed = Boolean(item.is_market_closed && !(isBingX ? bingxT?.lastPrice : bybitT?.lastPrice));

                                return (
                                  <div
                                    key={col.id}
                                    className="screener-td td-sym sticky-sym"
                                  >
                                    <button
                                      className={`watchlist-star-btn shrink-0 ${isFav ? 'is-fav' : ''}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        toggleFavorite(item.symbol);
                                      }}
                                      title={isFav ? 'Quitar de Favoritos' : 'Agregar a Favoritos'}
                                    >
                                      <Star
                                        size={13}
                                        color={isFav ? '#F59E0B' : 'var(--text-muted)'}
                                        fill={isFav ? '#F59E0B' : 'none'}
                                      />
                                    </button>

                                    <div className="sym-col-content flex flex-col min-w-0 flex-1 justify-center">
                                      {/* Fila 1: Ticker + Indicador de Cierre */}
                                      <div className="flex items-center gap-1.5 min-w-0 leading-tight">
                                        <span className="sym-title truncate" title={item.symbol}>
                                          {item.symbol}
                                        </span>
                                        {isClosed && (
                                          <span
                                            className="market-closed-pill shrink-0"
                                            title="Mercado fuera de horario / cerrado. Mostrando último precio de cierre registrado."
                                          >
                                            🌙 Cerrado
                                          </span>
                                        )}
                                      </div>

                                      {/* Fila 2: Metadatos compactos (Exchange y Tipo de activo) */}
                                      <div className="flex items-center gap-1.5 min-w-0 mt-0.5 leading-none">
                                        <span
                                          className={`inline-flex items-center px-1 py-0.2 rounded text-[9px] font-bold uppercase tracking-wider shrink-0 ${
                                            isBingX
                                              ? 'bg-sky-500/15 text-[#38bdf8] border border-sky-500/30'
                                              : 'bg-amber-500/15 text-[#f6a600] border border-amber-500/30'
                                          }`}
                                        >
                                          {isBingX ? 'BingX' : 'Bybit'}
                                        </span>
                                        {item.symbol_type && (
                                          <span
                                            className={`badge-type-label shrink-0 text-[10px] uppercase font-semibold ${item.symbol_type.toLowerCase()}`}
                                          >
                                            {item.symbol_type}
                                          </span>
                                        )}
                                      </div>
                                    </div>

                                    <button
                                      className="icon-btn list-assign-btn-row shrink-0"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setAddToListSymbol(item.symbol);
                                      }}
                                      title={`Asignar ${item.symbol} a listas personalizadas`}
                                    >
                                      <FolderPlus size={12} />
                                    </button>
                                  </div>
                                );
                              }

                              case 'exchange':
                                return (
                                  <div
                                    key={col.id}
                                    className="screener-td text-center"
                                  >
                                    <span
                                      className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                                        isBingX
                                          ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30'
                                          : 'bg-yellow-500/15 text-yellow-400 border border-yellow-500/30'
                                      }`}
                                    >
                                      {isBingX ? 'BingX' : 'Bybit'}
                                    </span>
                                  </div>
                                );

                              case 'last_price': {
                                const isClosed = item.is_market_closed && !(isBingX ? bingxT?.lastPrice : bybitT?.lastPrice);
                                return (
                                  <div
                                    key={col.id}
                                    className="screener-td text-right font-mono font-medium"
                                    title={isClosed ? "Mercado fuera de horario / cerrado. Mostrando último precio de cierre registrado." : undefined}
                                  >
                                    <span className={isClosed ? 'text-slate-400' : ''}>
                                      {formatPrice(livePrice)}
                                    </span>
                                  </div>
                                );
                              }

                              case 'price_24h_pct': {
                                const chg = item.price_24h_pct;
                                if (chg == null) {
                                  return (
                                    <div key={col.id} className="screener-td text-right font-mono text-slate-500">
                                      -
                                    </div>
                                  );
                                }
                                return (
                                  <div
                                    key={col.id}
                                    className="screener-td text-right font-mono font-semibold"
                                  >
                                    <span
                                      className={chg >= 0 ? 'price-up' : 'price-down'}
                                    >
                                      {chg >= 0 ? '+' : ''}
                                      {chg.toFixed(2)}%
                                    </span>
                                  </div>
                                );
                              }

                              case 'live_rate':
                                return (
                                  <div key={col.id} className="screener-td text-right">
                                    <div className="rate-main-cell">
                                      <span
                                        className={`rate-pct-badge ${
                                          isBull
                                            ? 'price-up'
                                            : isNeutral
                                            ? ''
                                            : 'price-down'
                                        }`}
                                      >
                                        {isWsLive && <span className="live-mini-dot" />}
                                        {formatFundingPct(liveRatePct)}
                                      </span>
                                      <span className="rate-sub-apr">
                                        {formatAprPct(liveApr)}
                                      </span>
                                    </div>
                                  </div>
                                );

                              case 'settled_rate':
                                return (
                                  <div key={col.id} className="screener-td text-right">
                                    <div className="rate-main-cell">
                                      <span
                                        className={`settled-pct ${
                                          settledRatePct > 0
                                            ? 'price-up'
                                            : settledRatePct < 0
                                            ? 'price-down'
                                            : ''
                                        }`}
                                      >
                                        {formatFundingPct(settledRatePct)}
                                      </span>
                                      <span className="settled-sub-apr">
                                        {settledApr.toFixed(2)}% APR
                                      </span>
                                    </div>
                                  </div>
                                );

                              case 'funding_interval': {
                                const mins = item.funding_interval || 480;
                                const hours = mins < 60 ? mins : Math.round(mins / 60);
                                const isMinutes = mins < 60;
                                const unitLabel = isMinutes ? `${mins}m` : `${hours}h`;
                                const timesPerDay = Math.round(1440 / mins);

                                const badgeClass =
                                  mins <= 60
                                    ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                                    : mins <= 240
                                    ? 'bg-indigo-500/15 text-indigo-400 border border-indigo-500/30'
                                    : 'bg-slate-700/40 text-slate-300 border border-slate-600/40';

                                return (
                                  <div key={col.id} className="screener-td text-center">
                                    <span
                                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-semibold tracking-wide ${badgeClass}`}
                                      title={`Liquidación de fondeo: cada ${isMinutes ? `${mins} minutos` : `${hours} hora${hours > 1 ? 's' : ''}`} (${timesPerDay} cortes al día)`}
                                    >
                                      <span>{unitLabel}</span>
                                      <span className="text-[9px] opacity-70">({timesPerDay}x/d)</span>
                                    </span>
                                  </div>
                                );
                              }

                              case 'turnover_24h':
                                return (
                                  <div
                                    key={col.id}
                                    className="screener-td text-right font-mono font-medium"
                                  >
                                    <span>{formatUsdCompact(item.turnover_24h)}</span>
                                  </div>
                                );

                              case 'volume_24h':
                                return (
                                  <div
                                    key={col.id}
                                    className="screener-td text-right font-mono font-medium"
                                  >
                                    <span>{formatCompactVolume(item.volume_24h)}</span>
                                  </div>
                                );

                              case 'open_interest_value':
                                return (
                                  <div
                                    key={col.id}
                                    className="screener-td text-right font-mono font-medium"
                                  >
                                    {item.open_interest_value !== null && item.open_interest_value !== undefined ? (
                                      <span>
                                        {formatUsdCompact(item.open_interest_value)}
                                      </span>
                                    ) : (
                                      <span
                                        className="text-muted"
                                        title={isBingX ? 'Open Interest masivo no provisto por API de BingX' : 'No disponible'}
                                      >
                                        -
                                      </span>
                                    )}
                                  </div>
                                );

                              case 'oi_vol_ratio':
                                return (
                                  <div
                                    key={col.id}
                                    className="screener-td text-right font-mono font-semibold"
                                  >
                                    {item.oi_vol_ratio !== null && item.oi_vol_ratio !== undefined ? (
                                      <span
                                        className={
                                          (item.oi_vol_ratio ?? 0) > 2.0
                                            ? 'price-amber'
                                            : 'text-secondary'
                                        }
                                      >
                                        {`${item.oi_vol_ratio.toFixed(2)}x`}
                                      </span>
                                    ) : (
                                      <span
                                        className="text-muted"
                                        title={isBingX ? 'Requiere Open Interest (no provisto por BingX)' : 'No disponible'}
                                      >
                                        -
                                      </span>
                                    )}
                                  </div>
                                );

                              case 'sum_30d':
                                return (
                                  <div
                                    key={col.id}
                                    className="screener-td text-right font-mono font-semibold"
                                  >
                                    <span
                                      className={
                                        (item.sum_30d_pct ?? 0) > 0
                                          ? 'price-up'
                                          : (item.sum_30d_pct ?? 0) < 0
                                          ? 'price-down'
                                          : ''
                                      }
                                    >
                                      {formatFundingPct(item.sum_30d_pct, 3)}
                                    </span>
                                  </div>
                                );

                              case 'sum_180d':
                                return (
                                  <div
                                    key={col.id}
                                    className="screener-td text-right font-mono font-semibold"
                                  >
                                    <span
                                      className={
                                        (item.sum_180d_pct ?? 0) > 0
                                          ? 'price-up'
                                          : (item.sum_180d_pct ?? 0) < 0
                                          ? 'price-down'
                                          : ''
                                      }
                                    >
                                      {formatFundingPct(item.sum_180d_pct, 2)}
                                    </span>
                                  </div>
                                );

                              case 'sum_1y':
                                return (
                                  <div
                                    key={col.id}
                                    className="screener-td text-right font-mono font-semibold"
                                  >
                                    <span
                                      className={
                                        (item.sum_1y_pct ?? 0) > 0
                                          ? 'price-up'
                                          : (item.sum_1y_pct ?? 0) < 0
                                          ? 'price-down'
                                          : ''
                                      }
                                    >
                                      {formatFundingPct(item.sum_1y_pct, 2)}
                                    </span>
                                  </div>
                                );

                              case 'sum_total':
                                return (
                                  <div
                                    key={col.id}
                                    className="screener-td text-right font-mono font-semibold"
                                  >
                                    <span
                                      className={
                                        (item.sum_total_pct ?? 0) > 0
                                          ? 'price-up'
                                          : (item.sum_total_pct ?? 0) < 0
                                          ? 'price-down'
                                          : ''
                                      }
                                    >
                                      {formatFundingPct(item.sum_total_pct, 2)}
                                    </span>
                                  </div>
                                );

                              case 'avg_30d': {
                                const val = item.avg_30d_pct ?? 0;
                                const intervalsPerDay = item.funding_interval && item.funding_interval > 0 ? 1440 / item.funding_interval : 3;
                                const apr = val * intervalsPerDay * 365;
                                return (
                                  <div key={col.id} className="screener-td text-right">
                                    <div className="rate-main-cell">
                                      <span
                                        className={`rate-pct-badge ${
                                          val > 0 ? 'price-up' : val < 0 ? 'price-down' : ''
                                        }`}
                                      >
                                        {formatFundingPct(val, 4)}
                                      </span>
                                      <span className="rate-sub-apr">
                                        {formatAprPct(apr)}
                                      </span>
                                    </div>
                                  </div>
                                );
                              }

                              case 'avg_180d': {
                                const val = item.avg_180d_pct ?? 0;
                                const intervalsPerDay = item.funding_interval && item.funding_interval > 0 ? 1440 / item.funding_interval : 3;
                                const apr = val * intervalsPerDay * 365;
                                return (
                                  <div key={col.id} className="screener-td text-right">
                                    <div className="rate-main-cell">
                                      <span
                                        className={`rate-pct-badge ${
                                          val > 0 ? 'price-up' : val < 0 ? 'price-down' : ''
                                        }`}
                                      >
                                        {formatFundingPct(val, 4)}
                                      </span>
                                      <span className="rate-sub-apr">
                                        {formatAprPct(apr)}
                                      </span>
                                    </div>
                                  </div>
                                );
                              }

                              case 'avg_1y': {
                                const val = item.avg_1y_pct ?? 0;
                                const intervalsPerDay = item.funding_interval && item.funding_interval > 0 ? 1440 / item.funding_interval : 3;
                                const apr = val * intervalsPerDay * 365;
                                return (
                                  <div key={col.id} className="screener-td text-right">
                                    <div className="rate-main-cell">
                                      <span
                                        className={`rate-pct-badge ${
                                          val > 0 ? 'price-up' : val < 0 ? 'price-down' : ''
                                        }`}
                                      >
                                        {formatFundingPct(val, 4)}
                                      </span>
                                      <span className="rate-sub-apr">
                                        {formatAprPct(apr)}
                                      </span>
                                    </div>
                                  </div>
                                );
                              }

                              case 'avg_total': {
                                const val = item.avg_total_pct ?? 0;
                                const intervalsPerDay = item.funding_interval && item.funding_interval > 0 ? 1440 / item.funding_interval : 3;
                                const apr = val * intervalsPerDay * 365;
                                return (
                                  <div key={col.id} className="screener-td text-right">
                                    <div className="rate-main-cell">
                                      <span
                                        className={`rate-pct-badge ${
                                          val > 0 ? 'price-up' : val < 0 ? 'price-down' : ''
                                        }`}
                                      >
                                        {formatFundingPct(val, 4)}
                                      </span>
                                      <span className="rate-sub-apr">
                                        {formatAprPct(apr)}
                                      </span>
                                    </div>
                                  </div>
                                );
                              }

                              case 'pos_ratio': {
                                const posPct = item.pos_ratio_pct ?? 0;
                                const posC = item.pos_count ?? 0;
                                const negC = item.neg_count ?? 0;
                                const zeroC = item.zero_count ?? 0;
                                const totC = item.history_count ?? 0;
                                return (
                                  <div
                                    key={col.id}
                                    className="screener-td text-right"
                                    title={`${posC} cobros positivos, ${negC} negativos, ${zeroC} neutros (0.00%) de ${totC} periodos totales`}
                                  >
                                    <div className="rate-main-cell">
                                      <span
                                        className={`font-mono font-semibold ${
                                          posPct >= 80
                                            ? 'price-up'
                                            : posPct >= 50
                                            ? 'price-amber'
                                            : 'price-down'
                                        }`}
                                      >
                                        {posPct.toFixed(1)}% Positivo
                                      </span>
                                      <span className="settled-sub-apr">
                                        {zeroC > 0
                                          ? `${posC} pos / ${negC} neg (${zeroC} en 0%)`
                                          : `${posC.toLocaleString()} pos / ${negC.toLocaleString()} neg`}
                                      </span>
                                    </div>
                                  </div>
                                );
                              }

                              case 'history_days': {
                                const days = item.history_days ?? 0;
                                const years = (days / 365).toFixed(1);
                                const isMature = days >= 90;
                                const isNew = days < 30;
                                return (
                                  <div key={col.id} className="screener-td text-center">
                                    <div className="history-track-cell">
                                      <span className="font-mono font-medium" style={{ fontSize: '12px' }}>
                                        {days >= 365
                                          ? `${years}A (${Math.round(days)}d)`
                                          : `${Math.round(days)}d`}
                                      </span>
                                      <span
                                        className={`track-maturity-badge ${
                                          isMature ? 'mature' : isNew ? 'new' : 'medium'
                                        }`}
                                      >
                                        {isMature
                                          ? 'Maduro'
                                          : isNew
                                          ? 'Nuevo (<30d)'
                                          : 'Medio'}
                                      </span>
                                    </div>
                                  </div>
                                );
                              }

                              case 'stability_score': {
                                const score = item.stability_score ?? 0;
                                return (
                                  <div
                                    key={col.id}
                                    className="screener-td text-right font-mono font-semibold"
                                  >
                                    <span
                                      className={
                                        score >= 0.5
                                          ? 'price-up'
                                          : score >= 0
                                          ? 'text-secondary'
                                          : 'price-down'
                                      }
                                    >
                                      {score.toFixed(2)}{' '}
                                      {score >= 0.5 ? '⭐' : score < 0 ? '⚠️' : ''}
                                    </span>
                                  </div>
                                );
                              }

                              case 'break_even_days': {
                                const days = item.break_even_days;
                                return (
                                  <div
                                    key={col.id}
                                    className="screener-td text-right font-mono font-medium"
                                  >
                                    {days !== null && days !== undefined ? (
                                      <span
                                        className={
                                          days <= 3
                                            ? 'price-up font-semibold'
                                            : 'text-secondary'
                                        }
                                      >
                                        {days.toFixed(1)}d
                                      </span>
                                    ) : (
                                      <span className="text-muted">-</span>
                                    )}
                                  </div>
                                );
                              }

                              case 'carry_score': {
                                const score = item.carry_quality_score ?? 0;
                                return (
                                  <div key={col.id} className="screener-td text-right font-mono">
                                    <div className="flex items-center justify-end gap-1.5">
                                      <span
                                        className={`font-mono font-bold text-xs ${
                                          score >= 70
                                            ? 'text-emerald-400'
                                            : score >= 45
                                            ? 'text-sky-400'
                                            : score >= 20
                                            ? 'text-amber-400'
                                            : 'text-rose-400'
                                        }`}
                                      >
                                        {score.toFixed(1)}
                                      </span>
                                      <div className="w-8 h-1.5 bg-slate-700/60 rounded-full overflow-hidden flex" title={`Score Calidad Carry: ${score.toFixed(1)}/100`}>
                                        <div
                                          className={`h-full ${
                                            score >= 70
                                              ? 'bg-emerald-500'
                                              : score >= 45
                                              ? 'bg-sky-500'
                                              : score >= 20
                                              ? 'bg-amber-500'
                                              : 'bg-rose-500'
                                          }`}
                                          style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
                                        />
                                      </div>
                                    </div>
                                  </div>
                                );
                              }

                              case 'funding_trend': {
                                const trend = item.funding_trend;
                                let badgeClass = 'bg-slate-800 text-slate-400 border-slate-700';
                                let label = 'Estable';
                                let dot = '🔵';

                                if (trend === 'ACCELERATING') {
                                  badgeClass = 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
                                  label = 'Acelerando';
                                  dot = '🟢';
                                } else if (trend === 'STEADY') {
                                  badgeClass = 'bg-sky-500/15 text-sky-400 border-sky-500/30';
                                  label = 'Estable';
                                  dot = '🔵';
                                } else if (trend === 'DECAYING') {
                                  badgeClass = 'bg-amber-500/15 text-amber-400 border-amber-500/30';
                                  label = 'Desinflándose';
                                  dot = '🟠';
                                } else if (trend === 'REVERSAL_RISK') {
                                  badgeClass = 'bg-rose-500/15 text-rose-400 border-rose-500/30';
                                  label = 'Riesgo Reversión';
                                  dot = '🔴';
                                }

                                return (
                                  <div key={col.id} className="screener-td text-center">
                                    <span
                                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${badgeClass}`}
                                      title={
                                        item.decay_ratio !== undefined && item.decay_ratio !== null
                                          ? `Ratio TWAP 24h / 7d: ${item.decay_ratio.toFixed(2)}x`
                                          : undefined
                                      }
                                    >
                                      <span>{dot}</span>
                                      <span>{label}</span>
                                    </span>
                                  </div>
                                );
                              }

                              case 'median_7d': {
                                const med = item.median_7d_pct;
                                return (
                                  <div key={col.id} className="screener-td text-right font-mono font-medium">
                                    {med !== undefined && med !== null ? (
                                      <span
                                        className={
                                          med > 0 ? 'price-up' : med < 0 ? 'price-down' : 'text-slate-400'
                                        }
                                      >
                                        {formatFundingPct(med, 4)}
                                      </span>
                                    ) : (
                                      <span className="text-muted">-</span>
                                    )}
                                  </div>
                                );
                              }

                              case 'breakeven_hours': {
                                const hrs = item.breakeven_hours;
                                return (
                                  <div key={col.id} className="screener-td text-right font-mono font-medium">
                                    {hrs !== undefined && hrs !== null ? (
                                      <span
                                        className={
                                          hrs <= 24
                                            ? 'price-up font-semibold'
                                            : hrs <= 72
                                            ? 'text-sky-300'
                                            : 'text-slate-400'
                                        }
                                      >
                                        {hrs.toFixed(1)}h
                                      </span>
                                    ) : (
                                      <span className="text-muted">-</span>
                                    )}
                                  </div>
                                );
                              }

                              case 'status':
                                return (
                                  <div key={col.id} className="screener-td td-status">
                                    {isNeutral ? (
                                      <span className="status-tag tag-neutral">
                                        ⚪ Neutro
                                      </span>
                                    ) : isBull ? (
                                      <span className="status-tag tag-bull">
                                        🟢 Longs pagan
                                      </span>
                                    ) : (
                                      <span className="status-tag tag-bear">
                                        🔴 Shorts pagan
                                      </span>
                                    )}
                                  </div>
                                );

                              case 'actions':
                                return (
                                  <div
                                    key={col.id}
                                    className="screener-td td-actions text-right sticky-actions"
                                  >
                                    <div className="actions-stacked-wrap">
                                      <button
                                        className="table-action-btn primary compact"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleOpenChart(item.symbol);
                                        }}
                                        title={`Abrir gráfico de velas de ${item.symbol}`}
                                      >
                                        <CandlestickChart size={11} />
                                        <span>Gráfico</span>
                                      </button>

                                      <button
                                        className="table-action-btn compact"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleAddToCompare(item.symbol, item.exchange);
                                        }}
                                        title={`Superponer ${item.symbol} en el Comparador`}
                                      >
                                        <Plus size={11} />
                                        <span>Comparar</span>
                                      </button>
                                    </div>
                                  </div>
                                );

                              default:
                                return null;
                            }
                          })}
                        </div>
                      );
                    })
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
