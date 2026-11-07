import React from 'react';
import { Search, X, Globe, Star, Folder } from 'lucide-react';
import { CATEGORY_FILTERS, type AssetCategoryFilter } from '../../constants/categories';
import type { StrategyFilter } from '../../hooks/useFundingScanner';
import type { ExchangeId, CustomWatchlist } from '../../types';

interface ScannerToolbarProps {
  customWatchlists: CustomWatchlist[];
  selectedWatchlistFilter: string;
  onSelectWatchlistFilter: (wlId: string) => void;
  exchangeFilter: ExchangeId;
  onSelectExchangeFilter: (ex: ExchangeId) => void;
  categoryFilter: AssetCategoryFilter;
  onSelectCategoryFilter: (cat: AssetCategoryFilter) => void;
  strategyFilter: StrategyFilter;
  onSelectStrategyFilter: (strat: StrategyFilter) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onClearSearch: () => void;
}

export const ScannerToolbar: React.FC<ScannerToolbarProps> = ({
  customWatchlists,
  selectedWatchlistFilter,
  onSelectWatchlistFilter,
  exchangeFilter,
  onSelectExchangeFilter,
  categoryFilter,
  onSelectCategoryFilter,
  strategyFilter,
  onSelectStrategyFilter,
  searchQuery,
  onSearchChange,
  onClearSearch,
}) => {
  return (
    <div className="scanner-toolbar">
      {/* Custom Watchlist Filter Group */}
      {customWatchlists.length > 0 && (
        <div className="scanner-filter-group watchlist-filter-group">
          <button
            className={`chip-btn ${selectedWatchlistFilter === 'all' ? 'active' : ''}`}
            onClick={() => onSelectWatchlistFilter('all')}
            title="Mostrar catálogo completo"
          >
            <Globe size={13} />
            <span>Todos</span>
          </button>

          {customWatchlists.map((wl) => (
            <button
              key={wl.id}
              className={`chip-btn ${selectedWatchlistFilter === String(wl.id) ? 'active' : ''}`}
              onClick={() => onSelectWatchlistFilter(String(wl.id))}
              title={`Filtrar solo activos de la lista ${wl.name}`}
            >
              {wl.is_default ? (
                <Star
                  size={13}
                  color="#F59E0B"
                  fill={selectedWatchlistFilter === String(wl.id) ? '#F59E0B' : 'none'}
                />
              ) : (
                <Folder size={13} color="var(--accent-cyan)" />
              )}
              <span>
                {wl.name} ({wl.count})
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Exchange Filter Chips: Todos / Bybit / BingX / Binance */}
      <div className="scanner-filter-group exchange-filter-group">
        <button
          className={`chip-btn ${exchangeFilter === 'all' ? 'active' : ''}`}
          onClick={() => onSelectExchangeFilter('all')}
          title="Mostrar contratos de todos los exchanges"
        >
          <Globe size={13} />
          <span>Todos</span>
        </button>
        <button
          className={`chip-btn ${exchangeFilter === 'bybit' ? 'active' : ''}`}
          onClick={() => onSelectExchangeFilter('bybit')}
          title="Filtrar solo contratos de Bybit"
        >
          <span className="inline-block w-2 h-2 rounded-full bg-yellow-400 mr-1 shadow-[0_0_6px_rgba(250,204,21,0.5)]"></span>
          <span>Bybit</span>
        </button>
        <button
          className={`chip-btn ${exchangeFilter === 'bingx' ? 'active' : ''}`}
          onClick={() => onSelectExchangeFilter('bingx')}
          title="Filtrar solo contratos de BingX"
        >
          <span className="inline-block w-2 h-2 rounded-full bg-sky-400 mr-1 shadow-[0_0_6px_rgba(56,189,248,0.5)]"></span>
          <span>BingX</span>
        </button>
        <button
          className={`chip-btn ${exchangeFilter === 'binance' ? 'active' : ''}`}
          onClick={() => onSelectExchangeFilter('binance')}
          title="Filtrar solo contratos de Binance"
        >
          <span className="inline-block w-2 h-2 rounded-full bg-[#F0B90B] mr-1 shadow-[0_0_6px_rgba(240,185,11,0.6)]"></span>
          <span>Binance</span>
        </button>
        <button
          className={`chip-btn ${exchangeFilter === 'hyperliquid' ? 'active' : ''}`}
          onClick={() => onSelectExchangeFilter('hyperliquid')}
          title="Filtrar solo contratos de Hyperliquid"
        >
          <span className="inline-block w-2 h-2 rounded-full bg-[#00f59b] mr-1 shadow-[0_0_6px_rgba(0,245,155,0.6)]"></span>
          <span>Hyperliquid</span>
        </button>
      </div>

      {/* Category Filter Chips */}
      <div className="scanner-filter-group">
        {CATEGORY_FILTERS.map((cat) => {
          const isCryptoOnlyEx = exchangeFilter === 'hyperliquid' || exchangeFilter === 'binance';
          const isUnavailable = isCryptoOnlyEx && (cat.id === 'stock' || cat.id === 'etf' || cat.id === 'commodity');

          return (
            <button
              key={cat.id}
              className={`chip-btn ${categoryFilter === cat.id ? 'active' : ''} ${isUnavailable ? 'opacity-50' : ''}`}
              onClick={() => onSelectCategoryFilter(cat.id)}
              title={
                isUnavailable
                  ? `${cat.label} no opera en ${exchangeFilter.toUpperCase()} (al hacer clic se cambiará automáticamente a Todos los Exchanges)`
                  : undefined
              }
            >
              <span>{cat.label}</span>
              {isUnavailable && <span className="text-[10px] ml-1 opacity-70">(0)</span>}
            </button>
          );
        })}
      </div>

      {/* Strategy Preset Filter Chips */}
      <div className="scanner-filter-group">
        <button
          className={`chip-btn ${strategyFilter === 'all' ? 'active' : ''}`}
          onClick={() => onSelectStrategyFilter('all')}
        >
          Todas las Tasas
        </button>
        <button
          className={`chip-btn ${strategyFilter === 'high_positive' ? 'active' : ''}`}
          onClick={() => onSelectStrategyFilter('high_positive')}
          title="Tasas mayores al +15% APR"
        >
          🚀 Altas Tasas (&gt;15% APR)
        </button>
        <button
          className={`chip-btn ${strategyFilter === 'negative' ? 'active' : ''}`}
          onClick={() => onSelectStrategyFilter('negative')}
          title="Tasas negativas (Shorts pagan a Longs)"
        >
          📉 Tasas Negativas (&lt;0%)
        </button>
        <button
          className={`chip-btn ${strategyFilter === 'neutral' ? 'active' : ''}`}
          onClick={() => onSelectStrategyFilter('neutral')}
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
          onChange={(e) => onSearchChange(e.target.value)}
        />
        {searchQuery && (
          <button className="icon-btn" onClick={onClearSearch}>
            <X size={13} />
          </button>
        )}
      </div>
    </div>
  );
};
