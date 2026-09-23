import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Search,
  X,
  ChevronDown,
  Globe,
  Star,
  Folder,
  Plus,
  Sliders,
  LineChart,
} from 'lucide-react';
import { CATEGORY_FILTERS, type AssetCategoryFilter } from '../../constants/categories';
import { useMarket } from '../../context/MarketContext';
import { useBybitMultiTickers } from '../../hooks/useBybitMultiTickers';
import { WatchlistItem } from './WatchlistItem';
import { WatchlistManagerModal } from './WatchlistManagerModal';
import { AddToListModal } from './AddToListModal';

export const Watchlist: React.FC = () => {
  const {
    activeSymbol,
    activeExchange,
    activeTab,
    setActiveSymbol,
    filterInstruments,
    loadingInstruments,
    toggleWatchlist,
    addCompareSymbol,
    loadWatchlistToCompare,
    customWatchlists,
    activeWatchlistId,
    setActiveWatchlistId,
  } = useMarket();

  const [filterType, setFilterTypeState] = useState<AssetCategoryFilter>(() => {
    try {
      const saved = localStorage.getItem('market_watchlist_filter') as AssetCategoryFilter;
      if (saved) return saved;
    } catch (e) {}
    return 'all';
  });
  const [searchQuery, setSearchQuery] = useState('');

  // Dropdown & Modal states
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isManagerOpen, setIsManagerOpen] = useState(false);
  const [addToListSymbol, setAddToListSymbol] = useState<string | null>(null);

  const dropdownRef = useRef<HTMLDivElement>(null);

  const setFilterType = (filter: AssetCategoryFilter) => {
    setFilterTypeState(filter);
    try {
      localStorage.setItem('market_watchlist_filter', filter);
    } catch (e) {}
  };

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    if (isDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isDropdownOpen]);

  const filtered = filterInstruments(searchQuery, filterType);

  // Active list representation
  const activeListObj =
    activeWatchlistId === 'all'
      ? null
      : customWatchlists.find((w) => w.id === parseInt(activeWatchlistId, 10));

  // Viewport-aware scroll window for WebSocket subscriptions
  const [scrollIndex, setScrollIndex] = useState(0);
  const scrollTimeoutRef = useRef<number | null>(null);

  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const target = e.currentTarget;
    if (scrollTimeoutRef.current) {
      window.clearTimeout(scrollTimeoutRef.current);
    }
    scrollTimeoutRef.current = window.setTimeout(() => {
      const rowHeight = 42;
      const newIndex = Math.floor(target.scrollTop / rowHeight);
      setScrollIndex((prev) => {
        if (Math.abs(prev - newIndex) >= 4) {
          return newIndex;
        }
        return prev;
      });
    }, 100);
  }, []);

  const WINDOW_SIZE = 35;
  const symbolsToSubscribe = useMemo(() => {
    if (filtered.length === 0) return activeSymbol ? [activeSymbol] : [];
    if (filtered.length <= WINDOW_SIZE) {
      return filtered.map((i) => i.symbol);
    }
    const start = Math.max(0, scrollIndex - 5);
    const end = Math.min(filtered.length, start + WINDOW_SIZE);
    const set = new Set(filtered.slice(start, end).map((i) => i.symbol));
    if (activeSymbol) set.add(activeSymbol);
    return Array.from(set);
  }, [filtered, scrollIndex, activeSymbol]);

  const { tickerMap } = useBybitMultiTickers({
    symbols: symbolsToSubscribe,
    enabled: true,
  });

  // Keyboard navigation through the watchlist (ArrowUp / ArrowDown) like TradingView
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target as HTMLElement).isContentEditable
      ) {
        return;
      }

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (filtered.length === 0) return;
        e.preventDefault();

        // 1. Find index matching BOTH symbol AND exchange (critical when both Bybit and BingX share the same symbol!)
        let currentIndex = filtered.findIndex((item) => {
          const isSymbolMatch = item.symbol.toUpperCase() === activeSymbol.toUpperCase();
          if (!isSymbolMatch) return false;
          const itemExch = (item.exchange || 'bybit').toLowerCase();
          const currExch = (activeExchange || 'bybit').toLowerCase();
          return itemExch === currExch;
        });

        // Fallback: match by symbol if exchange mismatch
        if (currentIndex === -1) {
          currentIndex = filtered.findIndex(
            (item) => item.symbol.toUpperCase() === activeSymbol.toUpperCase()
          );
        }

        let nextIndex = 0;
        if (e.key === 'ArrowDown') {
          // Clamp at the bottom of the list (do not wrap around to top)
          nextIndex = currentIndex >= 0 ? Math.min(filtered.length - 1, currentIndex + 1) : 0;
        } else if (e.key === 'ArrowUp') {
          // Clamp at the top of the list (do not wrap around to bottom)
          nextIndex = currentIndex >= 0 ? Math.max(0, currentIndex - 1) : 0;
        }

        const nextItem = filtered[nextIndex];
        if (nextItem) {
          setActiveSymbol(nextItem.symbol, nextItem.exchange);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [filtered, activeSymbol, activeExchange, setActiveSymbol]);

  return (
    <aside className="watchlist-sidebar">
      <div className="watchlist-header">
        {/* Top bar: Watchlist Selector Dropdown + Manager button + Close button */}
        <div className="watchlist-title-row">
          <div className="watchlist-dropdown-container" ref={dropdownRef}>
            <button
              className="watchlist-selector-btn"
              onClick={() => setIsDropdownOpen((prev) => !prev)}
              title="Cambiar lista de seguimiento activa"
            >
              {activeWatchlistId === 'all' ? (
                <Globe size={14} color="var(--accent-blue)" />
              ) : activeListObj?.is_default ? (
                <Star size={14} color="#F59E0B" fill="#F59E0B" />
              ) : (
                <Folder size={14} color="var(--accent-cyan)" />
              )}

              <span className="watchlist-active-name">
                {activeWatchlistId === 'all'
                  ? 'Todos los Activos'
                  : activeListObj?.name || 'Lista'}
              </span>

              <span className="watchlist-active-count">
                ({filtered.length})
              </span>

              <ChevronDown
                size={13}
                className={`dropdown-arrow ${isDropdownOpen ? 'open' : ''}`}
              />
            </button>

            {/* Dropdown Menu */}
            {isDropdownOpen && (
              <div className="watchlist-dropdown-menu">
                <div className="dropdown-menu-header">
                  <span>Seleccionar Lista</span>
                </div>

                {/* All Instruments Option */}
                <button
                  className={`dropdown-item ${activeWatchlistId === 'all' ? 'active' : ''}`}
                  onClick={() => {
                    setActiveWatchlistId('all');
                    setIsDropdownOpen(false);
                  }}
                >
                  <Globe size={14} color="var(--accent-blue)" />
                  <span className="dropdown-item-title">Todos los Activos (Catálogo)</span>
                </button>

                <div className="dropdown-divider" />

                {/* Custom Database Watchlists */}
                {customWatchlists.map((wl) => {
                  const isCurrent = activeWatchlistId === String(wl.id);
                  return (
                    <div
                      key={wl.id}
                      className={`dropdown-item-wrap ${isCurrent ? 'active' : ''}`}
                      draggable={true}
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/market-watchlist-id', String(wl.id));
                        e.dataTransfer.setData('application/market-watchlist-name', wl.name);
                        e.dataTransfer.setData('text/plain', `watchlist:${wl.id}`);
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      title="Haz clic para seleccionar o arrastra esta lista directamente hacia el gráfico para compararla"
                    >
                      <button
                        className={`dropdown-item ${isCurrent ? 'active' : ''}`}
                        onClick={() => {
                          setActiveWatchlistId(String(wl.id));
                          setIsDropdownOpen(false);
                        }}
                      >
                        {wl.is_default ? (
                          <Star size={14} color="#F59E0B" fill="#F59E0B" />
                        ) : (
                          <Folder size={14} color="var(--accent-cyan)" />
                        )}
                        <span className="dropdown-item-title">{wl.name}</span>
                        <span className="dropdown-item-badge">{wl.count}</span>
                      </button>

                      <button
                        className="dropdown-item-quick-compare"
                        onClick={(e) => {
                          e.stopPropagation();
                          loadWatchlistToCompare(wl.id);
                          setIsDropdownOpen(false);
                        }}
                        title={`Comparar lista "${wl.name}" en el gráfico de Funding`}
                      >
                        <LineChart size={12} />
                      </button>
                    </div>
                  );
                })}

                <div className="dropdown-divider" />

                {/* Action items */}
                <button
                  className="dropdown-item action"
                  onClick={() => {
                    setIsDropdownOpen(false);
                    setIsManagerOpen(true);
                  }}
                >
                  <Plus size={13} />
                  <span>Crear nueva lista...</span>
                </button>

                <button
                  className="dropdown-item action"
                  onClick={() => {
                    setIsDropdownOpen(false);
                    setIsManagerOpen(true);
                  }}
                >
                  <Sliders size={13} />
                  <span>Gestionar listas...</span>
                </button>
              </div>
            )}
          </div>

          <div className="watchlist-header-actions">
            {activeWatchlistId !== 'all' && (
              <button
                className="icon-btn"
                draggable={true}
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/market-watchlist-id', activeWatchlistId);
                  e.dataTransfer.setData('application/market-watchlist-name', activeListObj?.name || '');
                  e.dataTransfer.setData('text/plain', `watchlist:${activeWatchlistId}`);
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                onClick={() => loadWatchlistToCompare(activeWatchlistId)}
                title={`Comparar toda la lista "${activeListObj?.name || 'activa'}" en el gráfico (Clic para cargar o arrastra hacia el gráfico)`}
                style={{ color: 'var(--accent-blue)' }}
              >
                <LineChart size={14} />
              </button>
            )}

            <button
              className="icon-btn"
              onClick={() => setIsManagerOpen(true)}
              title="Administrar listas de seguimiento"
            >
              <Sliders size={14} />
            </button>
            <button
              className="icon-btn"
              onClick={toggleWatchlist}
              title="Ocultar barra lateral"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Search input */}
        <div className="watchlist-search-box">
          <Search size={14} color="var(--text-secondary)" />
          <input
            type="text"
            className="watchlist-search-input"
            placeholder="Filtrar activos (ej. BTC, MARA, ARKK)..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button className="icon-btn" onClick={() => setSearchQuery('')}>
              <X size={12} />
            </button>
          )}
        </div>

        {/* Category Filter Chips */}
        <div className="category-filter-chips">
          {CATEGORY_FILTERS.map((cat) => (
            <button
              key={cat.id}
              className={`chip-btn ${filterType === cat.id ? 'active' : ''}`}
              onClick={() => setFilterType(cat.id)}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table Header */}
      <div className="watchlist-table-header">
        <span></span>
        <span>SÍMBOLO</span>
        <span className="text-right">PRECIO</span>
        <span className="text-right">ACCIÓN</span>
      </div>

      {/* Symbol List */}
      <div className="watchlist-list" onScroll={handleScroll}>
        {loadingInstruments ? (
          <div className="state-center">
            <div className="spinner" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="empty-state-message">
            {activeWatchlistId !== 'all' ? (
              <div className="empty-custom-list-hint">
                <p>Esta lista no tiene activos todavía.</p>
                <button
                  className="chip-btn active"
                  onClick={() => setIsManagerOpen(true)}
                >
                  <Plus size={12} />
                  <span>Agregar activos</span>
                </button>
              </div>
            ) : (
              'No se encontraron activos'
            )}
          </div>
        ) : (
          filtered.map((item) => (
            <WatchlistItem
              key={`${item.exchange || 'bybit'}_${item.symbol}`}
              item={item}
              isActive={
                item.symbol === activeSymbol &&
                (item.exchange || 'bybit').toLowerCase() === (activeExchange || 'bybit').toLowerCase()
              }
              liveTicker={tickerMap.get(item.symbol.toUpperCase())}
              onSelect={(sym, exch, e) => {
                if (activeTab === 'compare' && (e?.ctrlKey || e?.metaKey)) {
                  addCompareSymbol(sym, exch);
                } else {
                  setActiveSymbol(sym, exch);
                }
              }}
              onAddToCompare={(sym, exch) => addCompareSymbol(sym, exch)}
              onOpenAddToList={(sym) => setAddToListSymbol(sym)}
            />
          ))
        )}
      </div>

      {/* Watchlist Manager Modal */}
      <WatchlistManagerModal
        isOpen={isManagerOpen}
        onClose={() => setIsManagerOpen(false)}
      />

      {/* Add Symbol to List Modal */}
      <AddToListModal
        symbol={addToListSymbol}
        isOpen={!!addToListSymbol}
        onClose={() => setAddToListSymbol(null)}
      />
    </aside>
  );
};
