import React, { useEffect, useRef, useState } from 'react';
import { Plus, Star, X, FolderPlus } from 'lucide-react';
import { useMarket } from '../../context/MarketContext';
import { formatPrice } from '../../utils/formatters';
import type { InstrumentItem } from '../../types';
import type { LiveTickerData } from '../../hooks/useBybitWebSocket';

interface WatchlistItemProps {
  item: InstrumentItem;
  isActive: boolean;
  liveTicker?: LiveTickerData;
  onSelect: (symbol: string, exchange?: string, e?: React.MouseEvent) => void;
  onAddToCompare?: (symbol: string, exchange?: string) => void;
  onOpenAddToList?: (symbol: string) => void;
}

export const WatchlistItem: React.FC<WatchlistItemProps> = ({
  item,
  isActive,
  liveTicker,
  onSelect,
  onAddToCompare,
  onOpenAddToList,
}) => {
  const rowRef = useRef<HTMLDivElement>(null);
  const {
    isFavorite,
    toggleFavorite,
    activeWatchlistId,
    removeSymbolFromCustomWatchlist,
    marketPriceMap,
  } = useMarket();

  const isFav = isFavorite(item.symbol);
  const isCustomListActive = activeWatchlistId !== 'all';
  const activeCustomWlId = isCustomListActive ? parseInt(activeWatchlistId, 10) : null;

  // Auto-scroll the active item into view when navigating with keyboard arrows
  useEffect(() => {
    if (isActive && rowRef.current && typeof rowRef.current.scrollIntoView === 'function') {
      rowRef.current.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    }
  }, [isActive]);

  const handleDragStart = (e: React.DragEvent) => {
    e.dataTransfer.setData('application/market-symbol', item.symbol);
    e.dataTransfer.setData('application/market-exchange', item.exchange || 'bybit');
    e.dataTransfer.setData('text/plain', `${item.symbol}:${item.exchange || 'bybit'}`);
    e.dataTransfer.effectAllowed = 'copyMove';
  };

  const handleRemoveFromCurrentList = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (activeCustomWlId) {
      removeSymbolFromCustomWatchlist(activeCustomWlId, item.symbol);
    }
  };

  const prevPriceRef = useRef<number | undefined>(undefined);
  const [flashClass, setFlashClass] = useState<'flash-up' | 'flash-down' | ''>('');

  const baseline = item?.symbol ? marketPriceMap?.get(item.symbol.toUpperCase()) : undefined;
  const lastPrice =
    liveTicker?.lastPrice !== undefined && liveTicker.lastPrice !== null
      ? liveTicker.lastPrice
      : baseline?.last_price != null
      ? baseline.last_price
      : undefined;

  const rawChangePct =
    liveTicker?.price24hPct !== undefined && liveTicker.price24hPct !== null
      ? liveTicker.price24hPct
      : baseline?.price_24h_pct != null
      ? baseline.price_24h_pct
      : undefined;

  const changePct = typeof rawChangePct === 'number' && !isNaN(rawChangePct) ? rawChangePct : undefined;

  // Flash animation when price updates
  useEffect(() => {
    if (lastPrice !== undefined && prevPriceRef.current !== undefined) {
      if (lastPrice > prevPriceRef.current) {
        setFlashClass('flash-up');
      } else if (lastPrice < prevPriceRef.current) {
        setFlashClass('flash-down');
      }
      const timer = window.setTimeout(() => setFlashClass(''), 800);
      return () => window.clearTimeout(timer);
    }
    prevPriceRef.current = lastPrice;
  }, [lastPrice]);

  const isBingX = item.exchange?.toLowerCase() === 'bingx';
  const primarySymbol = item.symbol;
  const secondarySymbol = item.base_coin && item.base_coin !== item.symbol ? item.base_coin : null;

  return (
    <div
      ref={rowRef}
      className={`watchlist-row ${isActive ? 'active' : ''}`}
      onClick={(e) => onSelect(item.symbol, item.exchange, e)}
      draggable
      onDragStart={handleDragStart}
      title={`Clic para ver ${item.symbol}. Arrastra al gráfico o Ctrl+Clic para superponer en el comparador`}
    >
      {/* Star Favorite Button */}
      <button
        className={`watchlist-star-btn ${isFav ? 'is-fav' : ''}`}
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

      <div className="col-symbol">
        <div className="sym-title-row">
          <span className="sym-name" title={primarySymbol}>
            {primarySymbol}
          </span>
          <span
            className={`exchange-badge ${isBingX ? 'bingx' : 'bybit'}`}
            title={`Exchange: ${isBingX ? 'BingX' : 'Bybit'}`}
          >
            {isBingX ? 'BingX' : 'Bybit'}
          </span>
          {item.status === 'Delisted' && (
            <span
              className="px-1 py-0.2 rounded text-[9px] font-bold bg-red-500/20 text-red-400 border border-red-500/40"
              title={`Deslistado de Perpetuos${item.delisted_at ? ' el ' + item.delisted_at.slice(0, 10) : ''}`}
            >
              DESLISTADO
            </span>
          )}
          {item.status !== 'Delisted' && item.scheduled_delist_at && (
            <span
              className="px-1 py-0.2 rounded text-[9px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40"
              title={`Aviso oficial: Desliste programado para ${new Date(item.scheduled_delist_at).toLocaleString('es-AR')}`}
            >
              ⏳ {new Date(item.scheduled_delist_at).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' })}
            </span>
          )}
        </div>
        <div className="sym-sub-row">
          <span className="sym-type" title={secondarySymbol || undefined}>
            {secondarySymbol}
          </span>
          {item.symbol_type &&
            item.symbol_type.toLowerCase() !== 'crypto' &&
            item.symbol_type.toLowerCase() !== 'uncategorized' && (
              <span className={`badge-type-label ${item.symbol_type.toLowerCase()}`}>
                {item.symbol_type}
              </span>
            )}
        </div>
      </div>

      <div className="col-price">
        <span className={`live-price ${flashClass}`}>
          {lastPrice !== undefined ? formatPrice(lastPrice) : '-'}
        </span>
        {changePct !== undefined ? (
          <span className={`live-change ${changePct >= 0 ? 'pos' : 'neg'}`}>
            {changePct > 0 ? '+' : ''}{changePct.toFixed(2)}%
          </span>
        ) : (
          <span className="live-change text-muted">-</span>
        )}
      </div>

      <div className="col-change">
        {/* Action buttons on row */}
        <div className="watchlist-item-actions">
          {onOpenAddToList && (
            <button
              className="watchlist-action-mini-btn"
              onClick={(e) => {
                e.stopPropagation();
                onOpenAddToList(item.symbol);
              }}
              title={`Asignar ${item.symbol} a listas personalizadas`}
            >
              <FolderPlus size={12} />
            </button>
          )}

          {onAddToCompare && (
            <button
              className="watchlist-add-compare-btn"
              onClick={(e) => {
                e.stopPropagation();
                onAddToCompare(item.symbol, item.exchange);
              }}
              title={`Agregar ${item.symbol} (${item.exchange || 'Bybit'}) al Comparador de Funding`}
            >
              <Plus size={12} />
            </button>
          )}

          {isCustomListActive && (
            <button
              className="watchlist-action-mini-btn danger"
              onClick={handleRemoveFromCurrentList}
              title={`Quitar ${item.symbol} de esta lista`}
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
