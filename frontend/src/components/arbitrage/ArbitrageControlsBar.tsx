import React from 'react';
import { DollarSign, Percent, Search, X, RefreshCw } from 'lucide-react';

interface ArbitrageControlsBarProps {
  capital: number;
  setCapital: (val: number) => void;
  referralDiscount: number;
  setReferralDiscount: (val: number) => void;
  leverage: number;
  setLeverage: (val: number) => void;
  exchangePair: string;
  setExchangePair: (val: string) => void;
  allExchanges: { key: string; label: string }[];
  excludedExchanges: string[];
  toggleExchangeExclusion: (key: string) => void;
  category: 'all' | 'crypto' | 'stocks' | 'etfs';
  setCategory: (val: 'all' | 'crypto' | 'stocks' | 'etfs') => void;
  searchQuery: string;
  setSearchQuery: (val: string) => void;
  showDetailedSpreads: boolean;
  setShowDetailedSpreads: (val: boolean) => void;
  autoRefresh: boolean;
  setAutoRefresh: (val: boolean) => void;
  loading: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}

export const ArbitrageControlsBar: React.FC<ArbitrageControlsBarProps> = ({
  capital,
  setCapital,
  referralDiscount,
  setReferralDiscount,
  leverage,
  setLeverage,
  exchangePair,
  setExchangePair,
  allExchanges,
  excludedExchanges,
  toggleExchangeExclusion,
  category,
  setCategory,
  searchQuery,
  setSearchQuery,
  showDetailedSpreads,
  setShowDetailedSpreads,
  autoRefresh,
  setAutoRefresh,
  loading,
  refreshing,
  onRefresh,
}) => {
  return (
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
            {allExchanges.map((ex) => {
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
          onClick={onRefresh}
          disabled={loading || refreshing}
          title="Refrescar cotizaciones ahora en vivo"
        >
          <RefreshCw size={13} className={loading || refreshing ? 'animate-spin' : ''} />
          <span>{loading || refreshing ? 'Cargando...' : 'Refrescar'}</span>
        </button>
      </div>
    </div>
  );
};
