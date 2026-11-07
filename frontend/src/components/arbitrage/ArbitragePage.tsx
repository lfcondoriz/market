import React, { useEffect, useState, useMemo } from 'react';
import {
  Zap,
  RefreshCw,
  DollarSign,
  Percent,
  ChevronDown,
  ChevronUp,
  Info,
  AlertCircle,
  AlertTriangle,
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  X,
  ShieldAlert,
} from 'lucide-react';
import type { CrossArbitrageItem, CrossArbitrageResponse, ExecutionMode } from '../../types';
import { fetchCrossArbitrage } from '../../services/api';
import './ArbitragePage.css';

type SortField =
  | 'symbol'
  | 'funding_spread'
  | 'basis'
  | 'fee'
  | 'net_24h'
  | 'net_72h'
  | 'breakeven';

const ALL_EXCHANGES: { key: string; label: string }[] = [
  { key: 'bybit', label: 'Bybit' },
  { key: 'bingx', label: 'BingX' },
  { key: 'hyperliquid', label: 'Hyperliquid' },
  { key: 'binance', label: 'Binance' },
  { key: 'quantfury', label: 'Quantfury' },
];

export const ArbitragePage: React.FC = () => {
  const [data, setData] = useState<CrossArbitrageResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Core Simulation Controls
  const [capital, setCapital] = useState<number>(10000);
  const [leverage, setLeverage] = useState<number>(1);
  const [mode, setMode] = useState<ExecutionMode>('market');
  const [exchangePair, setExchangePair] = useState<string>('best_global');
  const [excludedExchanges, setExcludedExchanges] = useState<string[]>([]);
  const [category, setCategory] = useState<'all' | 'crypto' | 'stocks' | 'etfs'>('all');
  const [referralDiscount, setReferralDiscount] = useState<number>(45);

  // UI Filtering & Sorting
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortField, setSortField] = useState<SortField | null>('net_24h');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [showDetailedSpreads, setShowDetailedSpreads] = useState<boolean>(false);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [selectedItem, setSelectedItem] = useState<CrossArbitrageItem | null>(null);

  const fetchData = async (force: boolean = false) => {
    try {
      if (!data) {
        setLoading(true);
      } else {
        setRefreshing(true);
      }
      const json = await fetchCrossArbitrage(
        capital,
        leverage,
        mode,
        exchangePair,
        excludedExchanges,
        category,
        referralDiscount,
        force
      );
      setData(json);
      setError(null);
    } catch (err: any) {
      console.error('Error fetching cross-exchange arbitrage data:', err);
      setError(err?.message || 'Error al conectar con el backend de arbitraje');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData(false);
  }, [capital, leverage, mode, exchangePair, excludedExchanges, category, referralDiscount]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      fetchData(false);
    }, 15000);
    return () => clearInterval(interval);
  }, [autoRefresh, capital, leverage, mode, exchangePair, excludedExchanges, category, referralDiscount]);

  // Toggle exclusion of an exchange
  const toggleExchangeExclusion = (exKey: string) => {
    setExcludedExchanges((prev) => {
      if (prev.includes(exKey)) {
        return prev.filter((k) => k !== exKey);
      } else {
        // Prevent excluding all exchanges
        if (prev.length >= ALL_EXCHANGES.length - 2) return prev;
        return [...prev, exKey];
      }
    });
  };

  const displayItems = useMemo(() => {
    if (!data?.items) return [];
    let items = [...data.items];

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      items = items.filter(
        (it) =>
          it.canonical_symbol.toLowerCase().includes(q) ||
          it.asset_name.toLowerCase().includes(q) ||
          it.long_leg.symbol.toLowerCase().includes(q) ||
          it.short_leg.symbol.toLowerCase().includes(q)
      );
    }

    if (!sortField) return items;

    return items.sort((a, b) => {
      let valA: any = 0;
      let valB: any = 0;
      switch (sortField) {
        case 'symbol':
          valA = a.canonical_symbol;
          valB = b.canonical_symbol;
          return sortDirection === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
        case 'funding_spread':
          valA = a.funding_spread_apr_pct;
          valB = b.funding_spread_apr_pct;
          break;
        case 'basis':
          valA = a.basis_in_pct;
          valB = b.basis_in_pct;
          break;
        case 'fee':
          valA = a.fee_total_usd;
          valB = b.fee_total_usd;
          break;
        case 'net_24h':
          valA = a.total_net_24h_usd;
          valB = b.total_net_24h_usd;
          break;
        case 'net_72h':
          valA = a.total_net_72h_usd;
          valB = b.total_net_72h_usd;
          break;
        case 'breakeven':
          valA = a.breakeven_hours;
          valB = b.breakeven_hours;
          break;
        default:
          return 0;
      }
      return sortDirection === 'asc' ? valA - valB : valB - valA;
    });
  }, [data, searchQuery, sortField, sortDirection]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'desc' ? 'asc' : 'desc');
    } else {
      setSortField(field);
      setSortDirection(field === 'symbol' ? 'asc' : 'desc');
    }
  };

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

  // Stats
  const stats = useMemo(() => {
    if (!data?.items || data.items.length === 0) {
      return { total: 0, profitable24h: 0, bestItem: null };
    }
    const prof24 = data.items.filter((it) => it.is_profitable_24h).length;
    return {
      total: data.items.length,
      profitable24h: prof24,
      bestItem: data.items[0],
    };
  }, [data]);

  const totalColSpan = showDetailedSpreads ? 11 : 9;

  return (
    <div className="arbitrage-container">
      {/* Header Banner */}
      <div className="arbitrage-header">
        <div className="arbitrage-title-area">
          <div className="title-row">
            <div className="title-left">
              <div className="badge-qf-zap">
                <Zap size={18} color="#f59e0b" />
              </div>
              <div>
                <h2>Arbitraje General Delta-Neutral (Cross-Exchange)</h2>
                <p className="subtitle">
                  Captura de diferenciales de funding entre Bybit, BingX, Hyperliquid, Binance y Quantfury con cobertura total.
                </p>
              </div>
            </div>

            {/* Execution Mode Selector */}
            <div className="mode-toggle-group">
              <button
                className={`btn-mode ${mode === 'market' ? 'active market' : ''}`}
                onClick={() => setMode('market')}
                title="Modo Mercado: Compras al Ask, vendes al Bid. Comisiones Taker. Ejecución instantánea sin riesgo de descalce."
              >
                <span>⚡ Mercado (Taker)</span>
              </button>
              <button
                className={`btn-mode ${mode === 'limit' ? 'active limit' : ''}`}
                onClick={() => setMode('limit')}
                title="Modo Límite: Órdenes pasivas (Bid en Long, Ask en Short). Comisiones Maker reducidas y captura de spread."
              >
                <span>🎯 Límite (Maker)</span>
              </button>
            </div>
          </div>
        </div>

        {/* Quick Stats Grid */}
        <div className="arbitrage-stats-grid">
          <div className="stat-card">
            <span className="stat-label">Oportunidades Auditadas</span>
            <span className="stat-val">{stats.total} Pares</span>
            <span className="stat-sub">
              Modo: <strong>{mode.toUpperCase()}</strong> ({mode === 'market' ? 'Taker' : 'Maker'})
            </span>
          </div>

          <div className="stat-card">
            <span className="stat-label">🌟 Mayor Spread APR</span>
            <span className="stat-val positive">
              {stats.bestItem ? `+${stats.bestItem.funding_spread_apr_pct.toFixed(2)}%` : '--'}
            </span>
            <span className="stat-sub">
              {stats.bestItem ? `${stats.bestItem.canonical_symbol} (${stats.bestItem.direction_label})` : 'Calculando'}
            </span>
          </div>

          <div className="stat-card">
            <span className="stat-label">📈 Mejor Retorno Neto 24h</span>
            <span className={`stat-val ${(stats.bestItem?.total_net_24h_usd ?? 0) >= 0 ? 'positive' : 'neutral'}`}>
              {stats.bestItem
                ? `${stats.bestItem.total_net_24h_usd >= 0 ? '+' : ''}$${stats.bestItem.total_net_24h_usd.toFixed(2)} USD`
                : '--'}
            </span>
            <span className="stat-sub">
              {stats.bestItem ? `ROI 24h: ${stats.bestItem.net_24h_pct >= 0 ? '+' : ''}${stats.bestItem.net_24h_pct.toFixed(3)}%` : '--'}
            </span>
          </div>

          <div className="stat-card">
            <span className="stat-label">Mercado Equities Wall Street</span>
            <div className="qf-status-pill">
              <span className={`live-dot ${data?.is_stock_market_open ? 'open' : 'closed'}`} />
              <span style={{ color: data?.is_stock_market_open ? '#10b981' : '#f59e0b', fontSize: '0.8rem', fontWeight: 600 }}>
                {data?.stock_market_status || 'Cerrado'}
              </span>
            </div>
            <span className="stat-sub">Stocks / TradFi Perps</span>
          </div>
        </div>
      </div>

      {/* Interactive Controls Bar */}
      <div className="arbitrage-controls-bar">
        <div className="controls-group">
          {/* Capital Input */}
          <div className="control-item">
            <label>
              <DollarSign size={13} />
              <span>Capital Total ($):</span>
            </label>
            <input
              type="number"
              className="control-input"
              value={capital}
              step={1000}
              min={100}
              onChange={(e) => setCapital(Number(e.target.value) || 1000)}
            />
          </div>

          {/* Referral Cashback Discount Input */}
          <div className="control-item">
            <label>
              <Percent size={13} />
              <span>Desc. Comisiones (%):</span>
            </label>
            <input
              type="number"
              className="control-input"
              style={{ width: '65px' }}
              value={referralDiscount}
              step={5}
              min={0}
              max={100}
              onChange={(e) => setReferralDiscount(Number(e.target.value) || 0)}
              title="Cashback o descuento por programa de referidos / VIP en comisiones de exchange"
            />
          </div>

          {/* Leverage Selector */}
          <div className="control-item">
            <label>Apalancamiento:</label>
            <div className="pill-group">
              {[1, 2, 3, 5].map((lev) => (
                <button
                  key={lev}
                  className={`leverage-pill ${leverage === lev ? 'active' : ''}`}
                  onClick={() => setLeverage(lev)}
                >
                  {lev}x
                </button>
              ))}
            </div>
          </div>

          {/* Pair Filter Dropdown */}
          <div className="control-item">
            <label>Cruce:</label>
            <select
              className="pair-select"
              value={exchangePair}
              onChange={(e) => setExchangePair(e.target.value)}
            >
              <option value="best_global">🌟 Mejor Combinación Global</option>
              <option value="bybit_bingx">Bybit vs BingX</option>
              <option value="bybit_hyperliquid">Bybit vs Hyperliquid</option>
              <option value="bingx_hyperliquid">BingX vs Hyperliquid</option>
              <option value="binance_bybit">Binance vs Bybit</option>
              <option value="binance_hyperliquid">Binance vs Hyperliquid</option>
              <option value="quantfury_bybit">Quantfury vs Bybit</option>
              <option value="quantfury_bingx">Quantfury vs BingX</option>
              <option value="quantfury_hyperliquid">Quantfury vs Hyperliquid</option>
            </select>
          </div>

          {/* Exchange Exclusion Toggles */}
          <div className="control-item">
            <label>Exchanges Activas:</label>
            <div className="exchange-exclusion-bar">
              {ALL_EXCHANGES.map((ex) => {
                const isExcluded = excludedExchanges.includes(ex.key);
                return (
                  <button
                    key={ex.key}
                    type="button"
                    className={`ex-pill ${isExcluded ? 'excluded' : 'active'}`}
                    onClick={() => toggleExchangeExclusion(ex.key)}
                    title={isExcluded ? `Habilitar ${ex.label}` : `Omitir / Excluir ${ex.label} del análisis`}
                  >
                    <span>{isExcluded ? '✕' : '✓'}</span>
                    <span>{ex.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Category Filter */}
          <div className="control-item">
            <label>Categoría:</label>
            <div className="pill-group">
              <button
                className={`filter-pill ${category === 'all' ? 'active' : ''}`}
                onClick={() => setCategory('all')}
              >
                Todas
              </button>
              <button
                className={`filter-pill ${category === 'crypto' ? 'active' : ''}`}
                onClick={() => setCategory('crypto')}
              >
                Cripto
              </button>
              <button
                className={`filter-pill ${category === 'stocks' ? 'active' : ''}`}
                onClick={() => setCategory('stocks')}
              >
                Acciones
              </button>
              <button
                className={`filter-pill ${category === 'etfs' ? 'active' : ''}`}
                onClick={() => setCategory('etfs')}
              >
                ETFs
              </button>
            </div>
          </div>

          {/* Search Box */}
          <div className="control-item">
            <div className="arbitrage-search-box">
              <Search size={13} className="search-box-icon" />
              <input
                type="text"
                className="arbitrage-search-input"
                placeholder="Buscar activo (ej. BTC, NVDA)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  className="search-box-clear"
                  onClick={() => setSearchQuery('')}
                  title="Limpiar búsqueda"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Action Toggles */}
        <div className="controls-actions">
          <button
            className={`toggle-spreads-btn ${showDetailedSpreads ? 'active' : ''}`}
            onClick={() => setShowDetailedSpreads(!showDetailedSpreads)}
            title="Mostrar u ocultar desglose de precios individuales"
          >
            {showDetailedSpreads ? 'Ocultar Precios' : 'Ver Precios In/Out'}
          </button>

          <button
            className={`auto-refresh-btn ${autoRefresh ? 'active' : ''}`}
            onClick={() => setAutoRefresh(!autoRefresh)}
            title="Actualización automática cada 15s"
          >
            <span className={`refresh-indicator ${autoRefresh ? 'pulse' : ''}`} />
            <span>Auto (15s)</span>
          </button>

          <button
            className="action-btn-refresh"
            onClick={() => fetchData(true)}
            disabled={loading || refreshing}
            title="Refrescar cotizaciones ahora en vivo"
          >
            <RefreshCw size={13} className={loading || refreshing ? 'animate-spin' : ''} />
            <span>{loading || refreshing ? 'Cargando...' : 'Refrescar'}</span>
          </button>
        </div>
      </div>

      {/* Main Table */}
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
                <th className="text-left sortable-th" onClick={() => handleSort('symbol')}>
                  <div className="th-content left">
                    <span>Activo</span>
                    {renderSortIcon('symbol')}
                  </div>
                </th>
                <th className="text-left">Estrategia (Piernas)</th>
                <th className="text-right sortable-th" onClick={() => handleSort('funding_spread')}>
                  <div className="th-content right">
                    <span>Spread Funding</span>
                    {renderSortIcon('funding_spread')}
                  </div>
                </th>
                <th className="text-right sortable-th" onClick={() => handleSort('basis')}>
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
                <th className="text-right sortable-th" onClick={() => handleSort('fee')}>
                  <div className="th-content right">
                    <span>Comisiones Round-Trip</span>
                    {renderSortIcon('fee')}
                  </div>
                </th>
                <th className="text-right sortable-th" onClick={() => handleSort('net_24h')}>
                  <div className="th-content right">
                    <span>★ Ganancia Neta 24h</span>
                    {renderSortIcon('net_24h')}
                  </div>
                </th>
                <th className="text-center sortable-th" onClick={() => handleSort('breakeven')}>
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
              {loading && !data ? (
                <tr>
                  <td colSpan={totalColSpan} className="empty-cell">
                    <RefreshCw size={18} className="animate-spin inline mr-2 text-amber-400" />
                    Cargando cotizaciones y funding en tiempo real...
                  </td>
                </tr>
              ) : displayItems.length === 0 ? (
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
                displayItems.map((item) => {
                  const isExpanded = selectedItem?.id === item.id;
                  const is24hProf = item.is_profitable_24h;

                  return (
                    <React.Fragment key={item.id}>
                      <tr className={`arbitrage-tr ${is24hProf ? 'row-profitable' : ''}`}>
                        {/* 1. Activo */}
                        <td className="text-left">
                          <div className="asset-cell">
                            <div className="asset-title-row">
                              <span className="asset-sym">{item.canonical_symbol}</span>
                              <span className={`tag-cat ${item.category}`}>{item.category.toUpperCase()}</span>
                              {item.has_upcoming_dividend && (
                                <span
                                  className="tag-div"
                                  title={`Fecha Ex-Div: ${item.ex_dividend_date} (${item.dividend_amount ? `$${item.dividend_amount}` : ''})`}
                                >
                                  DIV {item.ex_dividend_date?.slice(5)}
                                </span>
                              )}
                            </div>
                            <span className="asset-name">{item.asset_name}</span>
                          </div>
                        </td>

                        {/* 2. Estrategia (Piernas) */}
                        <td className="text-left">
                          <div className="legs-cell">
                            <div className="leg-row">
                              <span className="badge-leg long">LONG</span>
                              <span className={`badge-ex ${item.long_leg.exchange}`}>
                                {item.long_leg.exchange.toUpperCase()}
                              </span>
                              <span className="leg-symbol">{item.long_leg.symbol}</span>
                            </div>
                            <div className="leg-row">
                              <span className="badge-leg short">SHORT</span>
                              <span className={`badge-ex ${item.short_leg.exchange}`}>
                                {item.short_leg.exchange.toUpperCase()}
                              </span>
                              <span className="leg-symbol">{item.short_leg.symbol}</span>
                            </div>
                          </div>
                        </td>

                        {/* 3. Funding Spread */}
                        <td className="text-right">
                          <div className="rate-cell">
                            <span className={`rate-val ${item.funding_spread_apr_pct >= 0 ? 'pos' : 'neg'}`}>
                              {item.funding_spread_apr_pct >= 0 ? '+' : ''}
                              {item.funding_spread_apr_pct.toFixed(2)}% APR
                            </span>
                            <span className="rate-sub">
                              8h: {item.funding_spread_8h_pct >= 0 ? '+' : ''}
                              {item.funding_spread_8h_pct.toFixed(4)}%
                            </span>
                            <span className="rate-dual-detail">
                              L: {item.long_leg.funding_rate_pct.toFixed(4)}% | S:{' '}
                              {item.short_leg.funding_rate_pct.toFixed(4)}%
                            </span>
                          </div>
                        </td>

                        {/* 4. Precios & Basis */}
                        <td className="text-right">
                          <div className="price-basis-cell">
                            <span className={`basis-val ${item.basis_in_pct >= 0 ? 'pos' : 'neg'}`}>
                              Basis: {item.basis_in_pct >= 0 ? '+' : ''}
                              {item.basis_in_pct.toFixed(3)}%
                            </span>
                            <span className="price-sub">
                              L: ${item.long_leg.price_in.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                            </span>
                            <span className="price-sub">
                              S: ${item.short_leg.price_in.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                            </span>
                          </div>
                        </td>

                        {/* Optional In/Out Prices */}
                        {showDetailedSpreads && (
                          <>
                            <td className="text-right">
                              ${item.long_leg.price_in.toFixed(3)}
                            </td>
                            <td className="text-right">
                              ${item.short_leg.price_in.toFixed(3)}
                            </td>
                          </>
                        )}

                        {/* 5. Comisiones Round-Trip */}
                        <td className="text-right">
                          <div className="fee-cell">
                            <span className="fee-val">-${item.fee_total_usd.toFixed(2)} / u</span>
                            <span className="fee-sub">
                              Tot: -${(item.units * item.fee_total_usd).toFixed(2)} ({item.fee_total_pct.toFixed(3)}%)
                            </span>
                          </div>
                        </td>

                        {/* 6. Ganancia Neta 24h (Columna Estrella) */}
                        <td className="text-right">
                          <div className="net-star-cell">
                            <span className={`net-badge-large ${item.total_net_24h_usd >= 0 ? 'win' : 'loss'}`}>
                              {item.total_net_24h_usd >= 0 ? '+' : ''}${item.total_net_24h_usd.toFixed(2)} USD
                            </span>
                            <span className={`net-sub-roi ${item.net_24h_pct >= 0 ? 'win' : 'loss'}`}>
                              ROI: {item.net_24h_pct >= 0 ? '+' : ''}{item.net_24h_pct.toFixed(3)}%
                            </span>
                          </div>
                        </td>

                        {/* 7. Breakeven */}
                        <td className="text-center">
                          <span
                            className={`be-badge ${
                              item.breakeven_hours <= 8
                                ? 'fast'
                                : item.breakeven_hours <= 24
                                ? 'medium'
                                : 'slow'
                            }`}
                          >
                            {item.breakeven_hours === 0
                              ? 'Inmediato'
                              : item.breakeven_hours >= 999
                              ? '> 99h'
                              : `${item.breakeven_hours}h`}
                          </span>
                        </td>

                        {/* 8. Riesgo Liq. Short */}
                        <td className="text-center">
                          <div className="risk-cell">
                            <span className="liq-val">
                              {item.short_leg.liq_price ? `$${item.short_leg.liq_price.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : 'N/A'}
                            </span>
                            <span className="safety-buffer">+{item.safety_buffer_pct.toFixed(1)}% buffer</span>
                          </div>
                        </td>

                        {/* 9. Acciones / Detalle */}
                        <td className="text-center">
                          <button
                            className="btn-inspect"
                            onClick={() => setSelectedItem(isExpanded ? null : item)}
                            title="Ver desglose y órdenes de ejecución"
                          >
                            {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                            <span>Detalle</span>
                          </button>
                        </td>
                      </tr>

                      {/* Expanded Row Breakdown */}
                      {isExpanded && (
                        <tr className="arbitrage-expanded-tr">
                          <td colSpan={totalColSpan}>
                            <div className="breakdown-card">
                              <div className="breakdown-title">
                                <div className="flex items-center gap-2">
                                  <Info size={16} color="#58a6ff" />
                                  <span>
                                    Guía de Ejecución Paso a Paso: {item.canonical_symbol} ({item.direction_label})
                                  </span>
                                </div>
                                <span className="text-xs text-slate-400">
                                  Capital: ${capital.toLocaleString()} USD | Apalancamiento: {leverage}x | Modo: {mode.toUpperCase()}
                                </span>
                              </div>

                              <div className="breakdown-grid">
                                {/* Leg 1: Long */}
                                <div className="step-card">
                                  <div className="step-header long">
                                    <span>ORDEN 1: LONG (COMPRAR)</span>
                                    <span>{item.long_leg.exchange.toUpperCase()}</span>
                                  </div>
                                  <div className="step-body">
                                    <div>Contrato: <strong>{item.long_leg.symbol}</strong></div>
                                    <div>Tipo de Orden: <strong>{mode === 'market' ? 'MARKET (Taker)' : 'LIMIT (Maker)'}</strong></div>
                                    <div>Precio: <strong>${item.long_leg.price_in.toFixed(4)}</strong></div>
                                    <div>Margen Requerido: <strong>${item.long_leg.margin_usd.toFixed(2)} USD</strong></div>
                                    <div>Tamaño Nocional: <strong>${item.long_leg.notional_usd.toFixed(2)} USD ({item.units} uds)</strong></div>
                                    <div>Tasa Funding: <strong>{item.long_leg.funding_rate_pct.toFixed(4)}%</strong> cada {item.long_leg.funding_interval_hours}h</div>
                                    <div>Próximo Cobro: <strong>{item.long_leg.funding_countdown}</strong></div>
                                  </div>
                                </div>

                                {/* Leg 2: Short */}
                                <div className="step-card">
                                  <div className="step-header short">
                                    <span>ORDEN 2: SHORT (VENDER)</span>
                                    <span>{item.short_leg.exchange.toUpperCase()}</span>
                                  </div>
                                  <div className="step-body">
                                    <div>Contrato: <strong>{item.short_leg.symbol}</strong></div>
                                    <div>Tipo de Orden: <strong>{mode === 'market' ? 'MARKET (Taker)' : 'LIMIT (Maker)'}</strong></div>
                                    <div>Precio: <strong>${item.short_leg.price_in.toFixed(4)}</strong></div>
                                    <div>Margen Requerido: <strong>${item.short_leg.margin_usd.toFixed(2)} USD</strong></div>
                                    <div>Tamaño Nocional: <strong>${item.short_leg.notional_usd.toFixed(2)} USD ({item.units} uds)</strong></div>
                                    <div>Tasa Funding: <strong>{item.short_leg.funding_rate_pct.toFixed(4)}%</strong> cada {item.short_leg.funding_interval_hours}h</div>
                                    <div>Próximo Cobro: <strong>{item.short_leg.funding_countdown}</strong></div>
                                    <div>Precio Liq. Estimado: <strong className="text-rose-400">${item.short_leg.liq_price?.toFixed(2)}</strong></div>
                                  </div>
                                </div>

                                {/* Financial Summary */}
                                <div className="step-card">
                                  <div className="step-header neutral">
                                    <span>RETORNOS Y TIEMPO</span>
                                    <span>SIMULACIÓN</span>
                                  </div>
                                  <div className="step-body">
                                    <div>Basis Inicial (Entrada): <strong>{item.basis_in_pct >= 0 ? '+' : ''}{item.basis_in_pct.toFixed(3)}% (${item.spread_total_usd.toFixed(2)})</strong></div>
                                    <div>Comisiones Round-Trip: <strong className="text-rose-400">-${(item.units * item.fee_total_usd).toFixed(2)} USD</strong></div>
                                    <div>Neto 8 Horas: <strong className={item.total_net_8h_usd >= 0 ? 'text-emerald-400' : 'text-rose-400'}>${item.total_net_8h_usd.toFixed(2)} USD</strong></div>
                                    <div>Neto 24 Horas (1 Día): <strong className={item.total_net_24h_usd >= 0 ? 'text-emerald-400' : 'text-rose-400'}>${item.total_net_24h_usd.toFixed(2)} USD</strong></div>
                                    <div>Neto 72 Horas (3 Días): <strong className={item.total_net_72h_usd >= 0 ? 'text-emerald-400' : 'text-rose-400'}>${item.total_net_72h_usd.toFixed(2)} USD</strong></div>
                                    <div>Tiempo de Breakeven: <strong>{item.breakeven_hours} horas</strong></div>
                                  </div>
                                </div>
                              </div>

                              {/* Risk Warning Alert */}
                              {mode === 'limit' && (
                                <div className="risk-alert-box">
                                  <AlertTriangle size={16} />
                                  <span>
                                    <strong>Atención (Riesgo de Descalce / Legging Risk):</strong> En modo Limit, si colocas órdenes pasivas en ambos exchanges, una orden puede ejecutarse y la otra no si el mercado se mueve rápido. Coloca primero la orden en el exchange con menor liquidez o mayor spread, y una vez confirmada la ejecución, lanza la segunda orden.
                                  </span>
                                </div>
                              )}

                              {leverage > 1 && (
                                <div className="risk-alert-box danger">
                                  <ShieldAlert size={16} />
                                  <span>
                                    <strong>Riesgo de Liquidación Asimétrica:</strong> Al usar {leverage}x de apalancamiento, si el activo sube más de un +{item.safety_buffer_pct.toFixed(1)}%, la pierna corta en {item.short_leg.exchange.toUpperCase()} puede ser liquidada aunque la pierna larga esté ganando. Vigila el margen libre en {item.short_leg.exchange.toUpperCase()}.
                                  </span>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
