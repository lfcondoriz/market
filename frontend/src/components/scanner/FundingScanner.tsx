import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  TrendingUp,
  TrendingDown,
  RefreshCw,
  Search,
  Zap,
  Activity,
  Radio,
  Plus,
  CandlestickChart,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  X,
  Clock,
  RadioTower,
} from 'lucide-react';
import { useMarket } from '../../context/MarketContext';
import { fetchMarketSummary } from '../../services/api';
import { useBybitMultiTickers } from '../../hooks/useBybitMultiTickers';
import { formatFundingPct, formatAprPct } from '../../utils/formatters';
import { CATEGORY_FILTERS, type AssetCategoryFilter } from '../../constants/categories';
import type { MarketSummaryResponse } from '../../types';

type StrategyFilter = 'all' | 'high_positive' | 'negative' | 'neutral';
type SortColumn =
  | 'symbol'
  | 'live_rate_pct'
  | 'live_apr_pct'
  | 'settled_rate_pct'
  | 'month_est';
type SortDirection = 'asc' | 'desc';

export const FundingScanner: React.FC = () => {
  const { setActiveSymbol, addCompareSymbol, setActiveTab } = useMarket();

  const [summary, setSummary] = useState<MarketSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & Sorting state
  const [categoryFilter, setCategoryFilter] = useState<AssetCategoryFilter>('all');
  const [strategyFilter, setStrategyFilter] = useState<StrategyFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortColumn, setSortColumn] = useState<SortColumn>('live_apr_pct');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  const loadData = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await fetchMarketSummary('linear');
      setSummary(data);
    } catch (err: any) {
      setError(err.message || 'Error cargando resumen de funding');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Filter items based on category, strategy, and search
  const filteredBaseItems = useMemo(() => {
    if (!summary?.items) return [];

    const q = searchQuery.toLowerCase().trim();

    return summary.items.filter((item) => {
      // 1. Category Filter
      const symType = item.symbol_type?.toLowerCase() || '';
      if (categoryFilter === 'crypto') {
        if (symType && symType !== 'uncategorized' && symType !== 'innovation') return false;
      } else if (categoryFilter === 'stock') {
        if (symType !== 'stock') return false;
      } else if (categoryFilter === 'etf') {
        if (symType !== 'etf') return false;
      } else if (categoryFilter === 'commodity') {
        if (symType !== 'commodity') return false;
      }

      // 2. Search Query
      if (q && !item.symbol.toLowerCase().includes(q)) {
        return false;
      }

      return true;
    });
  }, [summary, categoryFilter, searchQuery]);

  // Connect WebSocket for active visible symbols (top 50)
  const symbolsToSubscribe = useMemo(
    () => filteredBaseItems.slice(0, 50).map((i) => i.symbol),
    [filteredBaseItems]
  );

  const { isConnected, tickerMap, countdown } = useBybitMultiTickers({
    symbols: symbolsToSubscribe,
    enabled: true,
  });

  // Sort and apply strategy filters dynamically with live WebSocket data
  const processedItems = useMemo(() => {
    return filteredBaseItems
      .filter((item) => {
        const liveT = tickerMap.get(item.symbol);
        const effectiveApr =
          liveT?.aprEstimate ?? item.live_annualized_apr_pct ?? item.annualized_apr_pct;

        if (strategyFilter === 'high_positive') {
          if (effectiveApr < 15) return false;
        } else if (strategyFilter === 'negative') {
          if (effectiveApr >= 0) return false;
        } else if (strategyFilter === 'neutral') {
          if (effectiveApr < 0 || effectiveApr > 10) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const liveRateA =
          tickerMap.get(a.symbol)?.fundingRatePct ??
          a.live_funding_rate_pct ??
          a.latest_funding_rate_pct;
        const liveRateB =
          tickerMap.get(b.symbol)?.fundingRatePct ??
          b.live_funding_rate_pct ??
          b.latest_funding_rate_pct;

        const liveAprA =
          tickerMap.get(a.symbol)?.aprEstimate ??
          a.live_annualized_apr_pct ??
          a.annualized_apr_pct;
        const liveAprB =
          tickerMap.get(b.symbol)?.aprEstimate ??
          b.live_annualized_apr_pct ??
          b.annualized_apr_pct;

        const settledRateA = a.settled_funding_rate_pct ?? a.latest_funding_rate_pct;
        const settledRateB = b.settled_funding_rate_pct ?? b.latest_funding_rate_pct;

        let comp = 0;
        if (sortColumn === 'symbol') {
          comp = a.symbol.localeCompare(b.symbol);
        } else if (sortColumn === 'live_rate_pct') {
          comp = liveRateA - liveRateB;
        } else if (sortColumn === 'live_apr_pct') {
          comp = liveAprA - liveAprB;
        } else if (sortColumn === 'settled_rate_pct') {
          comp = settledRateA - settledRateB;
        } else if (sortColumn === 'month_est') {
          comp = liveRateA * 3 * 30 - liveRateB * 3 * 30;
        }

        // Secondary tie-breaker by symbol
        if (comp === 0) {
          comp = a.symbol.localeCompare(b.symbol);
        }

        return sortDirection === 'desc' ? -comp : comp;
      });
  }, [filteredBaseItems, tickerMap, strategyFilter, sortColumn, sortDirection]);

  const handleSort = (col: SortColumn) => {
    if (sortColumn === col) {
      setSortDirection((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortColumn(col);
      setSortDirection('desc');
    }
  };

  const handleOpenChart = useCallback(
    (symbol: string) => {
      setActiveSymbol(symbol);
      setActiveTab('chart');
    },
    [setActiveSymbol, setActiveTab]
  );

  const handleAddToCompare = useCallback(
    (symbol: string) => {
      addCompareSymbol(symbol);
      setActiveTab('compare');
    },
    [addCompareSymbol, setActiveTab]
  );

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
                Funding Rates Screener & Market Opportunities
              </h2>
              {isConnected && (
                <span className="live-status-pill">
                  <span className="live-dot" />
                  <span>EN VIVO (WS)</span>
                </span>
              )}
            </div>
            <p className="scanner-subtitle">
              Comparativa cuantitativa entre la <strong>Tasa en Tiempo Real (Bybit WebSocket)</strong> y la <strong>Última Tasa Liquidada (8h)</strong>.
            </p>
          </div>

          <div className="scanner-top-actions">
            {countdown !== '--:--:--' && (
              <span className="live-funding-chip" title="Tiempo restante para el próximo cobro de fondeo">
                <Radio size={12} className="pulse-icon" />
                <span>Próximo Cobro: {countdown}</span>
              </span>
            )}

            <button className="chip-btn active" onClick={loadData} title="Recargar datos">
              <RefreshCw size={14} className={loading ? 'spinner' : ''} />
              <span>Actualizar</span>
            </button>
          </div>
        </div>

        {/* Executive KPI Overview Cards */}
        {summary && (
          <div className="scanner-kpi-grid">
            {/* KPI 1: Tasa Promedio */}
            <div className="scanner-kpi-card">
              <div className="kpi-icon-wrap icon-neutral">
                <Activity size={18} />
              </div>
              <div className="kpi-content">
                <span className="kpi-label">Tasa Promedio Mercado</span>
                <span className="kpi-value">
                  {summary.average_funding_rate_pct !== undefined
                    ? formatFundingPct(summary.average_funding_rate_pct)
                    : '0.0000%'}
                </span>
                <span className="kpi-sub">
                  Est. APR: {(summary.average_apr_pct || 0).toFixed(2)}% ({summary.total_symbols} activos)
                </span>
              </div>
            </div>

            {/* KPI 2: Top 1 Long/Carry */}
            {topPos && (
              <div
                className="scanner-kpi-card clickable"
                onClick={() => handleOpenChart(topPos.symbol)}
                title={`Ver gráfico de ${topPos.symbol}`}
              >
                <div className="kpi-icon-wrap icon-bull">
                  <TrendingUp size={18} />
                </div>
                <div className="kpi-content">
                  <div className="kpi-header-row">
                    <span className="kpi-label">Mayor Tasa (Long Carry)</span>
                    <span className="kpi-sym-badge">{topPos.symbol}</span>
                  </div>
                  <span className="kpi-value price-up">
                    +{(topPos.live_annualized_apr_pct ?? topPos.annualized_apr_pct).toFixed(2)}% APR
                  </span>
                  <span className="kpi-sub">
                    Tasa 8h: {formatFundingPct(topPos.live_funding_rate_pct ?? topPos.latest_funding_rate_pct)}
                  </span>
                </div>
              </div>
            )}

            {/* KPI 3: Top 1 Short/Descuento */}
            {topNeg && (
              <div
                className="scanner-kpi-card clickable"
                onClick={() => handleOpenChart(topNeg.symbol)}
                title={`Ver gráfico de ${topNeg.symbol}`}
              >
                <div className="kpi-icon-wrap icon-bear">
                  <TrendingDown size={18} />
                </div>
                <div className="kpi-content">
                  <div className="kpi-header-row">
                    <span className="kpi-label">Mayor Tasa Negativa</span>
                    <span className="kpi-sym-badge">{topNeg.symbol}</span>
                  </div>
                  <span className="kpi-value price-down">
                    {(topNeg.live_annualized_apr_pct ?? topNeg.annualized_apr_pct).toFixed(2)}% APR
                  </span>
                  <span className="kpi-sub">
                    Tasa 8h: {formatFundingPct(topNeg.live_funding_rate_pct ?? topNeg.latest_funding_rate_pct)}
                  </span>
                </div>
              </div>
            )}

            {/* KPI 4: Spread Máximo */}
            <div className="scanner-kpi-card">
              <div className="kpi-icon-wrap icon-spread">
                <Zap size={18} />
              </div>
              <div className="kpi-content">
                <span className="kpi-label">Spread Máximo Global</span>
                <span className="kpi-value price-cyan">
                  +{globalSpread.toFixed(2)}% APR
                </span>
                <span className="kpi-sub">
                  Diferencial Arbitraje Carry Trade
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Filter Controls Toolbar */}
        <div className="scanner-toolbar">
          {/* Category Filter Chips */}
          <div className="scanner-filter-group">
            {CATEGORY_FILTERS.map((cat) => (
              <button
                key={cat.id}
                className={`chip-btn ${categoryFilter === cat.id ? 'active' : ''}`}
                onClick={() => setCategoryFilter(cat.id)}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Strategy Preset Filter Chips */}
          <div className="scanner-filter-group">
            <button
              className={`chip-btn ${strategyFilter === 'all' ? 'active' : ''}`}
              onClick={() => setStrategyFilter('all')}
            >
              Todas las Tasas
            </button>
            <button
              className={`chip-btn ${strategyFilter === 'high_positive' ? 'active' : ''}`}
              onClick={() => setStrategyFilter('high_positive')}
              title="Tasas mayores al +15% APR"
            >
              🚀 Altas Tasas (&gt;15% APR)
            </button>
            <button
              className={`chip-btn ${strategyFilter === 'negative' ? 'active' : ''}`}
              onClick={() => setStrategyFilter('negative')}
              title="Tasas negativas (Shorts pagan a Longs)"
            >
              📉 Tasas Negativas (&lt;0%)
            </button>
            <button
              className={`chip-btn ${strategyFilter === 'neutral' ? 'active' : ''}`}
              onClick={() => setStrategyFilter('neutral')}
              title="Tasas neutras entre 0% y 10% APR"
            >
              ⚪ Neutras (0-10%)
            </button>
          </div>

          {/* Search Box */}
          <div className="scanner-search-box">
            <Search size={14} color="var(--text-secondary)" />
            <input
              type="text"
              className="scanner-search-input"
              placeholder="Buscar ticker (ej. BTC, NVDA, BITO, ARKK)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button className="icon-btn" onClick={() => setSearchQuery('')}>
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        {/* Data Table */}
        {error ? (
          <div className="scanner-error-card">{error}</div>
        ) : loading && !summary ? (
          <div className="state-center" style={{ minHeight: '320px' }}>
            <div className="spinner" />
            <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
              Analizando tasas de mercado y oportunidades...
            </span>
          </div>
        ) : (
          <div className="scanner-table-card">
            <div className="scanner-table-meta">
              <span className="scanner-results-count">
                Mostrando {processedItems.length} de {summary?.total_symbols || 0} activos
              </span>
              <div className="scanner-legend-hint">
                <span className="hint-pill live-pill">
                  <RadioTower size={12} /> Tasa en Vivo (Bybit)
                </span>
                <span className="hint-pill settled-pill">
                  <Clock size={12} /> Última Liquidada (8h)
                </span>
              </div>
            </div>

            <div className="scanner-main-table">
              {/* Table Header */}
              <div className="screener-tr screener-thead">
                <span className="screener-th th-rank">#</span>

                <span className="screener-th th-sym" onClick={() => handleSort('symbol')}>
                  <span>SÍMBOLO</span>
                  {sortColumn === 'symbol' ? (
                    sortDirection === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />
                  ) : (
                    <ArrowUpDown size={11} className="dim-sort" />
                  )}
                </span>

                {/* Live WebSocket Column Header */}
                <span
                  className="screener-th th-live text-right"
                  onClick={() => handleSort('live_apr_pct')}
                  title="Tasa estimada en tiempo real transmitida por Bybit"
                >
                  <span>TASA EN VIVO (WS)</span>
                  {sortColumn === 'live_apr_pct' || sortColumn === 'live_rate_pct' ? (
                    sortDirection === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />
                  ) : (
                    <ArrowUpDown size={11} className="dim-sort" />
                  )}
                </span>

                {/* Settled 8h Column Header */}
                <span
                  className="screener-th th-settled text-right"
                  onClick={() => handleSort('settled_rate_pct')}
                  title="Última tasa ejecutada y liquidada al cierre del ciclo de 8h"
                >
                  <span>ÚLTIMA EJECUTADA (8H)</span>
                  {sortColumn === 'settled_rate_pct' ? (
                    sortDirection === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />
                  ) : (
                    <ArrowUpDown size={11} className="dim-sort" />
                  )}
                </span>

                <span
                  className="screener-th th-month text-right"
                  onClick={() => handleSort('month_est')}
                  title="Rendimiento mensual estimado a 30 días"
                >
                  <span>30D EST.</span>
                  {sortColumn === 'month_est' ? (
                    sortDirection === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />
                  ) : (
                    <ArrowUpDown size={11} className="dim-sort" />
                  )}
                </span>

                <span className="screener-th th-status">
                  <span>SENTIMIENTO / CONDICIÓN</span>
                </span>

                <span className="screener-th th-actions text-right">
                  <span>ACCIONES</span>
                </span>
              </div>

              {/* Table Body */}
              <div className="screener-tbody">
                {processedItems.length === 0 ? (
                  <div className="empty-state-message">
                    No se encontraron activos que coincidan con los filtros seleccionados.
                  </div>
                ) : (
                  processedItems.map((item, idx) => {
                    const liveT = tickerMap.get(item.symbol);
                    const isWsLive = liveT?.fundingRatePct !== undefined;

                    // Live Predicted Rate & APR from live WebSocket or fresh Bybit API ticker
                    const liveRatePct =
                      liveT?.fundingRatePct ?? item.live_funding_rate_pct ?? item.latest_funding_rate_pct;
                    const liveApr =
                      liveT?.aprEstimate ?? item.live_annualized_apr_pct ?? item.annualized_apr_pct;

                    // Settled Historical Rate & APR from last closed 8h period
                    const settledRatePct =
                      item.settled_funding_rate_pct ?? item.latest_funding_rate_pct;
                    const settledApr =
                      item.settled_annualized_apr_pct ?? item.annualized_apr_pct;

                    const monthEst = liveRatePct * 3 * 30;

                    const isBull = liveRatePct > 0;
                    const isNeutral = Math.abs(liveRatePct) < 0.002;

                    return (
                      <div
                        key={item.symbol}
                        className="screener-tr screener-row"
                        onClick={() => handleOpenChart(item.symbol)}
                        title={`Clic para abrir gráfico de ${item.symbol}`}
                      >
                        <span className="screener-td td-rank">{idx + 1}</span>

                        <div className="screener-td td-sym">
                          <span className="sym-title">{item.symbol}</span>
                          {item.symbol_type && (
                            <span className={`badge-type-label ${item.symbol_type.toLowerCase()}`}>
                              {item.symbol_type}
                            </span>
                          )}
                        </div>

                        {/* 1. Tasa en Vivo (Bybit WebSocket) */}
                        <div className="screener-td td-live text-right">
                          <div className="rate-main-cell">
                            <span className={`rate-pct-badge ${isBull ? 'price-up' : isNeutral ? '' : 'price-down'}`}>
                              {isWsLive && <span className="live-mini-dot" />}
                              {formatFundingPct(liveRatePct)}
                            </span>
                            <span className="rate-sub-apr">
                              {formatAprPct(liveApr)}
                            </span>
                          </div>
                        </div>

                        {/* 2. Última Tasa Liquidada (8h Histórica) */}
                        <div className="screener-td td-settled text-right">
                          <div className="rate-main-cell">
                            <span className={`settled-pct ${settledRatePct > 0 ? 'price-up' : settledRatePct < 0 ? 'price-down' : ''}`}>
                              {formatFundingPct(settledRatePct)}
                            </span>
                            <span className="settled-sub-apr">
                              {settledApr.toFixed(2)}% APR
                            </span>
                          </div>
                        </div>

                        {/* 3. Rendimiento 30D Estimado */}
                        <div className="screener-td td-month text-right">
                          <span className={isBull ? 'price-up' : isNeutral ? '' : 'price-down'}>
                            {formatFundingPct(monthEst, 2)}
                          </span>
                        </div>

                        {/* 4. Sentimiento / Condición */}
                        <div className="screener-td td-status">
                          {isNeutral ? (
                            <span className="status-tag tag-neutral">⚪ Neutro (Equilibrio)</span>
                          ) : isBull ? (
                            <span className="status-tag tag-bull">🟢 Longs pagan (Carry)</span>
                          ) : (
                            <span className="status-tag tag-bear">🔴 Shorts pagan (Descuento)</span>
                          )}
                        </div>

                        {/* 5. Acciones */}
                        <div className="screener-td td-actions text-right">
                          <button
                            className="table-action-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAddToCompare(item.symbol);
                            }}
                            title={`Superponer ${item.symbol} en el Comparador`}
                          >
                            <Plus size={13} />
                            <span>Comparar</span>
                          </button>

                          <button
                            className="table-action-btn primary"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenChart(item.symbol);
                            }}
                            title={`Abrir gráfico de velas de ${item.symbol}`}
                          >
                            <CandlestickChart size={13} />
                            <span>Gráfico</span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
