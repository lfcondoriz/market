import React, { useEffect, useState, useMemo } from 'react';
import {
  Zap,
  RefreshCw,
  DollarSign,
  Percent,
  Clock,
  ChevronDown,
  ChevronUp,
  Info,
  AlertCircle,
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  X,
} from 'lucide-react';
import type { ArbitrageItem, ArbitrageResponse } from '../../types';
import { fetchArbitragePoc } from '../../services/api';
import './ArbitragePage.css';

type SortField =
  | 'symbol'
  | 'direction'
  | 'funding_rate'
  | 'spread_total'
  | 'fee'
  | 'funding_1c'
  | 'net_1c'
  | 'net_3c'
  | 'total_net_1c'
  | 'breakeven';

export const ArbitragePage: React.FC = () => {
  const [data, setData] = useState<ArbitrageResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  
  // Interactive User Controls
  const [capital, setCapital] = useState<number>(10000);
  const [referralDiscount, setReferralDiscount] = useState<number>(45);
  const [category, setCategory] = useState<'all' | 'crypto' | 'stocks' | 'etfs'>('all');
  const [exchangeFilter, setExchangeFilter] = useState<'all' | 'bingx' | 'bybit'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortField, setSortField] = useState<SortField | null>('net_1c');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [showDetailedSpreads, setShowDetailedSpreads] = useState<boolean>(false);
  const [showCarryHealth, setShowCarryHealth] = useState<boolean>(true);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [selectedItem, setSelectedItem] = useState<ArbitrageItem | null>(null);

  const fetchData = async () => {
    try {
      const json = await fetchArbitragePoc(capital, referralDiscount, category);
      setData(json);
      setError(null);
    } catch (err: any) {
      console.error('Error fetching arbitrage data:', err);
      setError(err?.message || 'Error al conectar con el backend de arbitraje');
    } finally {
      setLoading(false);
    }
  };

  // Initial fetch and auto-refresh interval
  useEffect(() => {
    fetchData();
  }, [capital, referralDiscount, category]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      fetchData();
    }, 15000);
    return () => clearInterval(interval);
  }, [autoRefresh, capital, referralDiscount, category]);

  const filteredItems = useMemo(() => {
    if (!data?.items) return [];
    if (exchangeFilter === 'all') return data.items;
    return data.items.filter((item) => item.exchange === exchangeFilter);
  }, [data, exchangeFilter]);

  const displayItems = useMemo(() => {
    let items = [...filteredItems];
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      items = items.filter(
        (it) =>
          it.symbol.toLowerCase().includes(q) ||
          it.asset_name.toLowerCase().includes(q) ||
          it.perp_symbol.toLowerCase().includes(q) ||
          it.qf_symbol.toLowerCase().includes(q)
      );
    }
    if (!sortField) return items;

    return items.sort((a, b) => {
      let valA: any = 0;
      let valB: any = 0;
      switch (sortField) {
        case 'symbol':
          valA = a.symbol;
          valB = b.symbol;
          return sortDirection === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
        case 'direction':
          valA = a.strategy_direction || '';
          valB = b.strategy_direction || '';
          return sortDirection === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
        case 'funding_rate':
          valA = a.funding_rate_pct;
          valB = b.funding_rate_pct;
          break;
        case 'spread_total':
          valA = a.spread_total_usd;
          valB = b.spread_total_usd;
          break;
        case 'fee':
          valA = a.fee_total_usd;
          valB = b.fee_total_usd;
          break;
        case 'funding_1c':
          valA = a.funding_1c_usd;
          valB = b.funding_1c_usd;
          break;
        case 'net_1c':
          valA = a.net_1c_pct;
          valB = b.net_1c_pct;
          break;
        case 'net_3c':
          valA = a.net_3c_pct;
          valB = b.net_3c_pct;
          break;
        case 'total_net_1c':
          valA = a.total_net_1c_usd;
          valB = b.total_net_1c_usd;
          break;
        case 'breakeven':
          valA = a.breakeven_cycles;
          valB = b.breakeven_cycles;
          break;
        default:
          return 0;
      }
      return sortDirection === 'asc' ? valA - valB : valB - valA;
    });
  }, [filteredItems, searchQuery, sortField, sortDirection]);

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

  // Key stats
  const stats = useMemo(() => {
    if (!data?.items || data.items.length === 0) {
      return { total: 0, profitable1c: 0, profitable3c: 0, best1c: null, best3c: null };
    }
    const prof1 = data.items.filter((it) => it.is_profitable_1c).length;
    const prof3 = data.items.filter((it) => it.is_profitable_3c).length;
    const sorted1 = [...data.items].sort((a, b) => b.net_1c_pct - a.net_1c_pct);
    const sorted3 = [...data.items].sort((a, b) => b.net_3c_pct - a.net_3c_pct);
    return {
      total: data.items.length,
      profitable1c: prof1,
      profitable3c: prof3,
      best1c: sorted1[0],
      best3c: sorted3[0],
    };
  }, [data]);

  const totalColSpan = showDetailedSpreads ? 15 : 13;

  return (
    <div className="arbitrage-container">
      {/* Top Banner & Summary Cards */}
      <div className="arbitrage-header">
        <div className="arbitrage-title-area">
          <div className="title-row">
            <div className="badge-qf-zap">
              <Zap size={18} color="#f59e0b" />
            </div>
            <div>
              <h2>Arbitraje Delta-Neutral de Funding (QF vs Exchanges)</h2>
              <p className="subtitle">
                Captura de altos funding fees con cobertura 100% en Quantfury (0% comisiones spot) absorbiendo spread y fees.
              </p>
            </div>
          </div>
        </div>

        {/* Quick Stats Grid */}
        <div className="arbitrage-stats-grid">
          <div className="stat-card">
            <span className="stat-label">Pares Auditados</span>
            <span className="stat-val">{stats.total} Pares</span>
            <span className="stat-sub">{data?.total_catalog_pairs || 268} Mapeados en Catálogo</span>
          </div>

          <div className="stat-card">
            <span className="stat-label">⚡ Rentables 1 Ciclo (Sniping)</span>
            <span className={`stat-val ${stats.profitable1c > 0 ? 'positive' : 'neutral'}`}>
              {stats.profitable1c} / {stats.total}
            </span>
            <span className="stat-sub">
              {stats.best1c ? `Mejor: ${stats.best1c.symbol} (${stats.best1c.net_1c_pct > 0 ? '+' : ''}${stats.best1c.net_1c_pct}%)` : 'Evaluando'}
            </span>
          </div>

          <div className="stat-card">
            <span className="stat-label">📈 Rentables 3 Ciclos (24h Carry)</span>
            <span className={`stat-val ${stats.profitable3c > 0 ? 'positive' : 'neutral'}`}>
              {stats.profitable3c} / {stats.total}
            </span>
            <span className="stat-sub">
              {stats.best3c ? `Mejor: ${stats.best3c.symbol} (${stats.best3c.net_3c_pct > 0 ? '+' : ''}${stats.best3c.net_3c_pct}%)` : 'Evaluando'}
            </span>
          </div>

          <div className="stat-card">
            <span className="stat-label">Bolsa Wall Street (NYSE/NSQ)</span>
            <div className="qf-status-pill">
              <span className={`live-dot ${data?.is_stock_market_open ? 'open' : 'closed'}`} />
              <span style={{ color: data?.is_stock_market_open ? '#10b981' : '#f59e0b', fontSize: '0.8rem', fontWeight: 600 }}>
                {data?.stock_market_status || 'Cerrado'}
              </span>
            </div>
            <span className="stat-sub">QF: {data?.qf_source || 'Feed Directo'}</span>
          </div>
        </div>
      </div>

      {/* Control Bar (Interactive Simulation Settings) */}
      <div className="arbitrage-controls-bar">
        <div className="controls-group">
          {/* Capital Input */}
          <div className="control-item">
            <label>
              <DollarSign size={13} />
              <span>Capital Total Simulado ($):</span>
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

          {/* Referral Discount Input */}
          <div className="control-item">
            <label>
              <Percent size={13} />
              <span>Descuento Referido (%):</span>
            </label>
            <input
              type="number"
              className="control-input"
              value={referralDiscount}
              step={5}
              min={0}
              max={100}
              onChange={(e) => setReferralDiscount(Number(e.target.value) || 0)}
              title="Descuento o cashback por referido en exchange (ej. 45% en BingX)"
            />
          </div>

          {/* Category Filter Pills */}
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
                Cripto (44)
              </button>
              <button
                className={`filter-pill ${category === 'stocks' ? 'active' : ''}`}
                onClick={() => setCategory('stocks')}
              >
                Acciones (204)
              </button>
              <button
                className={`filter-pill ${category === 'etfs' ? 'active' : ''}`}
                onClick={() => setCategory('etfs')}
              >
                ETFs (20)
              </button>
            </div>
          </div>

          {/* Search Bar */}
          <div className="control-item search-box-item">
            <div className="arbitrage-search-box">
              <Search size={13} className="search-box-icon" />
              <input
                type="text"
                className="arbitrage-search-input"
                placeholder="Buscar activo (ej. TSLA, NVDA, BTC)..."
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

          {/* Exchange Filter Pills */}
          <div className="control-item">
            <label>Exchange Perp:</label>
            <div className="pill-group">
              <button
                className={`filter-pill ${exchangeFilter === 'all' ? 'active' : ''}`}
                onClick={() => setExchangeFilter('all')}
              >
                Todas
              </button>
              <button
                className={`filter-pill ${exchangeFilter === 'bingx' ? 'active' : ''}`}
                onClick={() => setExchangeFilter('bingx')}
              >
                BingX
              </button>
              <button
                className={`filter-pill ${exchangeFilter === 'bybit' ? 'active' : ''}`}
                onClick={() => setExchangeFilter('bybit')}
              >
                Bybit
              </button>
            </div>
          </div>
        </div>

        {/* Live Auto-Refresh & Toggle Controls */}
        <div className="controls-actions">
          <button
            className={`toggle-spreads-btn ${showDetailedSpreads ? 'active' : ''}`}
            onClick={() => setShowDetailedSpreads(!showDetailedSpreads)}
            title="Mostrar u ocultar columnas de Spread Entrada y Spread Salida"
          >
            {showDetailedSpreads ? 'Ocultar In/Out' : 'Ver Spreads In/Out'}
          </button>

          <button
            className={`toggle-spreads-btn ${showCarryHealth ? 'active' : ''}`}
            onClick={() => setShowCarryHealth(!showCarryHealth)}
            title="Mostrar u ocultar métricas de Salud de Carry (Mediana 7D y Ganancia Proyectada a 24h)"
          >
            {showCarryHealth ? 'Ocultar Salud Carry' : 'Ver Salud Carry'}
          </button>

          <button
            className={`auto-refresh-btn ${autoRefresh ? 'active' : ''}`}
            onClick={() => setAutoRefresh(!autoRefresh)}
            title="Activar/Desactivar actualización automática cada 15 segundos"
          >
            <span className={`refresh-indicator ${autoRefresh ? 'pulse' : ''}`} />
            <span>Auto (15s)</span>
          </button>

          <button
            className="action-btn-refresh"
            onClick={fetchData}
            disabled={loading}
            title="Refrescar cotizaciones ahora"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            <span>Refrescar</span>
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
                    <span>Activo / Exchanges</span>
                    {renderSortIcon('symbol')}
                  </div>
                </th>
                <th className="text-center sortable-th" onClick={() => handleSort('direction')}>
                  <div className="th-content center">
                    <span>Estrategia</span>
                    {renderSortIcon('direction')}
                  </div>
                </th>
                <th className="text-right sortable-th" onClick={() => handleSort('funding_rate')}>
                  <div className="th-content right">
                    <span>Funding Rate</span>
                    {renderSortIcon('funding_rate')}
                  </div>
                </th>
                <th className="text-right">Perp (Bid / Ask)</th>
                <th className="text-right">Quantfury (Bid / Ask)</th>
                {showDetailedSpreads && (
                  <>
                    <th className="text-right">Spread Entrada</th>
                    <th className="text-right">Spread Salida</th>
                  </>
                )}
                <th className="text-right sortable-th" onClick={() => handleSort('spread_total')}>
                  <div className="th-content right">
                    <span>Spread Total</span>
                    {renderSortIcon('spread_total')}
                  </div>
                </th>
                <th className="text-right sortable-th" onClick={() => handleSort('fee')}>
                  <div className="th-content right">
                    <span>Comisión RT</span>
                    {renderSortIcon('fee')}
                  </div>
                </th>
                <th className="text-right sortable-th" onClick={() => handleSort('funding_1c')}>
                  <div className="th-content right">
                    <span>+ Funding (1C)</span>
                    {renderSortIcon('funding_1c')}
                  </div>
                </th>
                <th className="text-right sortable-th" onClick={() => handleSort('net_1c')}>
                  <div className="th-content right">
                    <span>⚡ Ganancia 1C (8h)</span>
                    {renderSortIcon('net_1c')}
                  </div>
                </th>
                <th className="text-right sortable-th" onClick={() => handleSort('net_3c')}>
                  <div className="th-content right">
                    <span>📈 Ganancia 3C (24h)</span>
                    {renderSortIcon('net_3c')}
                  </div>
                </th>
                <th className="text-right sortable-th" onClick={() => handleSort('total_net_1c')}>
                  <div className="th-content right">
                    <span>Retorno Total ($)</span>
                    {renderSortIcon('total_net_1c')}
                  </div>
                </th>
                <th className="text-center sortable-th" onClick={() => handleSort('breakeven')}>
                  <div className="th-content center">
                    <span>Break-Even</span>
                    {renderSortIcon('breakeven')}
                  </div>
                </th>
                <th className="text-center">Acción</th>
              </tr>
            </thead>
            <tbody>
              {loading && !data ? (
                <tr>
                  <td colSpan={totalColSpan} className="loading-cell">
                    <RefreshCw size={20} className="animate-spin" />
                    <span>Cargando cotizaciones en vivo de Quantfury, BingX y Bybit...</span>
                  </td>
                </tr>
              ) : displayItems.length === 0 ? (
                <tr>
                  <td colSpan={totalColSpan} className="empty-cell">
                    No hay pares que coincidan con la búsqueda o filtros seleccionados.
                  </td>
                </tr>
              ) : (
                displayItems.map((item) => {
                  const isBng = item.exchange === 'bingx';
                  const is1cProf = item.is_profitable_1c;
                  const is3cProf = item.is_profitable_3c;
                  const isLongPerp = item.strategy_direction === 'LONG_PERP_SHORT_QF';

                  return (
                    <React.Fragment key={`${item.exchange}-${item.symbol}`}>
                      <tr className={`arbitrage-tr ${is1cProf ? 'row-profitable' : ''}`}>
                        {/* 1. Activo & Exchanges */}
                        <td className="text-left">
                          <div className="asset-cell">
                            <div className="asset-title-row">
                              <span className="asset-sym">{item.symbol}</span>
                              {item.category && (
                                <span className={`tag-cat ${item.category}`}>
                                  {item.category === 'crypto' ? 'CRIPTO' : item.category === 'stock' ? 'ACCIÓN' : 'ETF'}
                                </span>
                              )}
                            </div>
                            <span className="asset-name">{item.asset_name}</span>
                            <div className="exchange-tags">
                              <span className={`tag-ex ${isBng ? 'bng' : 'byb'}`}>
                                {isBng ? 'BNG' : 'BYB'} {item.perp_symbol}
                              </span>
                              <span className="tag-vs">vs</span>
                              <span className="tag-ex qf">QF {item.qf_symbol}</span>
                            </div>
                          </div>
                        </td>

                        {/* 2. Estrategia & Dirección */}
                        <td className="text-center">
                          <div className="direction-cell">
                            <span className={`direction-badge ${isLongPerp ? 'long' : 'short'}`}>
                              {isLongPerp ? '🟢 Long Perp' : '🔴 Short Perp'}
                            </span>
                            <span className="direction-sub">
                              {isLongPerp ? 'Short QF' : 'Long QF'}
                            </span>
                          </div>
                        </td>

                        {/* 3. Funding Rate & Countdown */}
                        <td className="text-right">
                          <div className="rate-cell">
                            <div className="flex items-center justify-end gap-1.5">
                              {item.trend_label && (
                                <span
                                  className={`trend-badge-compact ${(item.funding_trend || '').toLowerCase()}`}
                                  title={`Microestructura: ${item.trend_label}`}
                                >
                                  {item.trend_label}
                                </span>
                              )}
                              <span className={`rate-val ${item.funding_rate_pct >= 0 ? 'pos' : 'neg'}`}>
                                {item.funding_rate_pct >= 0 ? '+' : ''}
                                {item.funding_rate_pct.toFixed(4)}%
                              </span>
                            </div>
                            <span className="rate-sub">
                              <Clock size={11} />
                              {item.funding_countdown} ({item.funding_interval_hours}h)
                            </span>
                            {showCarryHealth && item.median_7d_pct !== undefined && item.median_7d_pct !== null && (
                              <span className="rate-carry-median">
                                Med 7D:{' '}
                                <strong className={item.median_7d_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                                  {item.median_7d_pct.toFixed(4)}%
                                </strong>
                              </span>
                            )}
                          </div>
                        </td>

                        {/* 4. Perp Bid / Ask */}
                        <td className="text-right">
                          <div className="price-book-cell">
                            <div className="book-row">
                              <span className="label-bid">Bid:</span>
                              <span className="val-bid">${item.perp_bid.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                            </div>
                            <div className="book-row">
                              <span className="label-ask">Ask:</span>
                              <span className="val-ask">${item.perp_ask.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                            </div>
                          </div>
                        </td>

                        {/* 5. Quantfury Bid / Ask */}
                        <td className="text-right">
                          <div className="price-book-cell">
                            <div className="book-row">
                              <span className="label-bid">Bid:</span>
                              <span className="val-bid">${item.qf_bid.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                            </div>
                            <div className="book-row">
                              <span className="label-ask">Ask:</span>
                              <span className="val-ask">${item.qf_ask.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                            </div>
                          </div>
                        </td>

                        {/* Optional 5a. Spread Entrada */}
                        {showDetailedSpreads && (
                          <>
                            <td className="text-right">
                              <div className="spread-cell">
                                <span className={`spread-val ${item.spread_in_usd >= 0 ? 'pos' : 'neg'}`}>
                                  {item.spread_in_usd >= 0 ? '+' : ''}
                                  ${item.spread_in_usd.toFixed(2)}
                                </span>
                              </div>
                            </td>
                            {/* Optional 5b. Spread Salida */}
                            <td className="text-right">
                              <div className="spread-cell">
                                <span className={`spread-val ${item.spread_out_usd >= 0 ? 'pos' : 'neg'}`}>
                                  {item.spread_out_usd >= 0 ? '+' : ''}
                                  ${item.spread_out_usd.toFixed(2)}
                                </span>
                              </div>
                            </td>
                          </>
                        )}

                        {/* 6. Spread Total */}
                        <td className="text-right">
                          <div className="spread-cell">
                            <span className={`spread-val ${item.spread_total_usd >= 0 ? 'pos' : 'neg'}`}>
                              {item.spread_total_usd >= 0 ? '+' : ''}
                              ${item.spread_total_usd.toFixed(2)}
                            </span>
                            <span className="spread-sub">
                              ({item.spread_total_pct >= 0 ? '+' : ''}
                              {item.spread_total_pct.toFixed(3)}%)
                            </span>
                          </div>
                        </td>

                        {/* 7. Comisiones Round-Trip */}
                        <td className="text-right">
                          <div className="fee-cell">
                            <span className="fee-val">-${Math.abs(item.fee_total_usd).toFixed(2)}</span>
                            <span className="fee-sub">({item.fee_exchange_pct.toFixed(3)}%)</span>
                          </div>
                        </td>

                        {/* 8. Cobro Bruto de Funding (1C) */}
                        <td className="text-right">
                          <div className="funding-bruto-cell">
                            <span className="funding-bruto-val">
                              +${item.funding_1c_usd.toFixed(2)} / u
                            </span>
                            <span className="funding-bruto-sub">
                              Tot: +${(item.total_funding_1c_usd ?? (item.units * item.funding_1c_usd)).toFixed(2)}
                            </span>
                          </div>
                        </td>

                        {/* 9. Ganancia 1 Ciclo (Sniping) */}
                        <td className="text-right">
                          <div className="profit-cell">
                            <span className={`profit-badge ${is1cProf ? 'win' : 'loss'}`}>
                              {item.net_1c_usd >= 0 ? '+' : ''}
                              ${item.net_1c_usd.toFixed(2)} / u
                            </span>
                            <span className={`profit-pct ${is1cProf ? 'win' : 'loss'}`}>
                              {item.net_1c_pct >= 0 ? '+' : ''}
                              {item.net_1c_pct.toFixed(4)}%
                            </span>
                          </div>
                        </td>

                        {/* 10. Ganancia 3 Ciclos (Carry 24h) */}
                        <td className="text-right">
                          <div className="profit-cell">
                            <span className={`profit-badge ${is3cProf ? 'win' : 'loss'}`}>
                              {item.net_3c_usd >= 0 ? '+' : ''}
                              ${item.net_3c_usd.toFixed(2)} / u
                            </span>
                            <span className={`profit-pct ${is3cProf ? 'win' : 'loss'}`}>
                              {item.net_3c_pct >= 0 ? '+' : ''}
                              {item.net_3c_pct.toFixed(4)}%
                            </span>
                          </div>
                        </td>

                        {/* 11. Retorno Total en Cuenta ($) */}
                        <td className="text-right">
                          <div className="total-return-cell">
                            <div className="return-row">
                              <span className="ret-label">1C:</span>
                              <span className={`ret-val ${item.total_net_1c_usd >= 0 ? 'win' : 'loss'}`}>
                                {item.total_net_1c_usd >= 0 ? '+' : ''}
                                ${item.total_net_1c_usd.toFixed(2)}
                              </span>
                            </div>
                            <div className="return-row">
                              <span className="ret-label">3C:</span>
                              <span className={`ret-val ${item.total_net_3c_usd >= 0 ? 'win' : 'loss'}`}>
                                {item.total_net_3c_usd >= 0 ? '+' : ''}
                                ${item.total_net_3c_usd.toFixed(2)}
                              </span>
                            </div>
                            {showCarryHealth && item.projected_net_3c_usd !== undefined && item.projected_net_3c_usd !== null && (
                              <div className="return-row" title="Retorno total proyectado a 24h ajustado por decaimiento/reversión">
                                <span className="ret-label" style={{ color: '#94a3b8' }}>Proy:</span>
                                <span className={`ret-val ${item.projected_net_3c_usd >= 0 ? 'win' : 'loss'}`} style={{ fontWeight: 700 }}>
                                  {item.projected_net_3c_usd >= 0 ? '+' : ''}
                                  ${item.projected_net_3c_usd.toFixed(2)}
                                </span>
                              </div>
                            )}
                          </div>
                        </td>

                        {/* 12. Break-Even */}
                        <td className="text-center">
                          <span className={`be-pill ${item.breakeven_cycles <= 1 ? 'fast' : item.breakeven_cycles <= 3 ? 'medium' : 'slow'}`}>
                            {item.breakeven_cycles <= 1 ? '1 corte' : `${item.breakeven_cycles} cortes`}
                          </span>
                        </td>

                        {/* 13. Acciones / Desglose */}
                        <td className="text-center">
                          <button
                            className="btn-inspect"
                            onClick={() => setSelectedItem(selectedItem?.perp_symbol === item.perp_symbol ? null : item)}
                            title="Ver desglose matemático paso a paso"
                          >
                            {selectedItem?.perp_symbol === item.perp_symbol ? (
                              <ChevronUp size={14} />
                            ) : (
                              <ChevronDown size={14} />
                            )}
                            <span>Detalle</span>
                          </button>
                        </td>
                      </tr>

                      {/* Expanded Row Breakdown */}
                      {selectedItem?.perp_symbol === item.perp_symbol && (
                        <tr className="arbitrage-expanded-tr">
                          <td colSpan={totalColSpan}>
                            <div className="breakdown-card">
                              <div className="breakdown-title">
                                <Info size={14} color="#60a5fa" />
                                <span>
                                  Desglose Matemático de la Posición ({item.symbol} en {item.exchange.toUpperCase()}) — {item.direction_label || (isLongPerp ? 'Long Perp / Short QF' : 'Short Perp / Long QF')}
                                </span>
                              </div>
                              <div className="breakdown-grid">
                                <div className="breakdown-step">
                                  <span className="step-num">1. Spread Entrada</span>
                                  <span className="step-formula">
                                    {isLongPerp
                                      ? `Venta Corta QF @ $${item.qf_bid} - Compra Perp @ $${item.perp_ask}`
                                      : `Venta Perp @ $${item.perp_bid} - Compra QF @ $${item.qf_ask}`}
                                  </span>
                                  <span className={`step-res ${item.spread_in_usd >= 0 ? 'win' : 'loss'}`}>
                                    = {item.spread_in_usd >= 0 ? '+' : ''}${item.spread_in_usd.toFixed(2)} USD
                                  </span>
                                </div>

                                <div className="breakdown-step">
                                  <span className="step-num">2. Spread Salida</span>
                                  <span className="step-formula">
                                    {isLongPerp
                                      ? `Venta Perp @ $${item.perp_bid} - Recompra Corta QF @ $${item.qf_ask}`
                                      : `Venta QF @ $${item.qf_bid} - Recompra Perp @ $${item.perp_ask}`}
                                  </span>
                                  <span className={`step-res ${item.spread_out_usd >= 0 ? 'win' : 'loss'}`}>
                                    = {item.spread_out_usd >= 0 ? '+' : ''}${item.spread_out_usd.toFixed(2)} USD
                                  </span>
                                </div>

                                <div className="breakdown-step">
                                  <span className="step-num">3. Comisiones Exchange</span>
                                  <span className="step-formula">
                                    Taker {item.fee_exchange_pct.toFixed(3)}% (desc. {referralDiscount}%)
                                  </span>
                                  <span className="step-res loss">
                                    = -${Math.abs(item.fee_total_usd).toFixed(2)} USD
                                  </span>
                                </div>

                                <div className="breakdown-step">
                                  <span className="step-num">4. Cobro de Funding</span>
                                  <span className="step-formula">
                                    {Math.abs(item.funding_rate_pct).toFixed(4)}% por corte de {item.funding_interval_hours}h
                                  </span>
                                  <span className="step-res win">
                                    = +${item.funding_1c_usd.toFixed(2)} USD / corte
                                  </span>
                                </div>

                                <div className="breakdown-step">
                                  <span className="step-num">5. Salud de Carry & Tendencia</span>
                                  <span className="step-formula">
                                    {item.trend_label || 'Estable'} • Med 7D: {item.median_7d_pct != null ? `${item.median_7d_pct.toFixed(4)}%` : 'N/A'}
                                  </span>
                                  <span className={`step-res ${(item.projected_net_3c_usd ?? 0) >= 0 ? 'win' : 'loss'}`}>
                                    = Proy 24h: ${(item.projected_net_3c_usd ?? item.total_net_3c_usd).toFixed(2)} USD
                                  </span>
                                </div>
                              </div>

                              <div className="breakdown-summary">
                                <span>
                                  <strong>Tamaño con ${capital.toLocaleString()} USD:</strong> {item.units} {item.symbol}
                                </span>
                                <span>
                                  <strong>Resultado Neto 1 Ciclo (8h):</strong>{' '}
                                  <span className={item.total_net_1c_usd >= 0 ? 'text-win' : 'text-loss'}>
                                    {item.total_net_1c_usd >= 0 ? '+' : ''}${item.total_net_1c_usd.toFixed(2)} USD
                                  </span>
                                </span>
                                <span>
                                  <strong>Resultado Neto 3 Ciclos (24h):</strong>{' '}
                                  <span className={item.total_net_3c_usd >= 0 ? 'text-win' : 'text-loss'}>
                                    {item.total_net_3c_usd >= 0 ? '+' : ''}${item.total_net_3c_usd.toFixed(2)} USD
                                  </span>
                                </span>
                              </div>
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
