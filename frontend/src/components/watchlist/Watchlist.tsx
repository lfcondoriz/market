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
} from 'lucide-react';
import { CATEGORY_FILTERS, type AssetCategoryFilter } from '../../constants/categories';
import { useMarket } from '../../context/MarketContext';
import { useBybitMultiTickers } from '../../hooks/useBybitMultiTickers';
import { WatchlistItem } from './WatchlistItem';
import { AssetDetailsCard } from './AssetDetailsCard';
import { WatchlistManagerModal } from './WatchlistManagerModal';
import { AddToListModal } from './AddToListModal';

export const Watchlist: React.FC = () => {
  const {
    activeSymbol,
    activeExchange,
    activeTab,
    activeInstrument,
    setActiveSymbol,
    filterInstruments,
    loadingInstruments,
    toggleWatchlist,
    addCompareSymbol,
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

        const currentIndex = filtered.findIndex((item) => item.symbol === activeSymbol);

        let nextIndex = 0;
        if (e.key === 'ArrowDown') {
          nextIndex = currentIndex >= 0 ? (currentIndex + 1) % filtered.length : 0;
        } else if (e.key === 'ArrowUp') {
          nextIndex = currentIndex > 0 ? currentIndex - 1 : filtered.length - 1;
        }

        const nextItem = filtered[nextIndex];
        setActiveSymbol(nextItem.symbol, nextItem.exchange);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [filtered, activeSymbol, setActiveSymbol]);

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
                    <button
                      key={wl.id}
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

      {/* Bottom Selected Asset Details */}
      {activeInstrument && (
        <AssetDetailsCard
          instrument={activeInstrument}
          currentSymbol={activeSymbol}
          liveTicker={tickerMap.get(activeSymbol.toUpperCase())}
        />
      )}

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
