import type { DividendItem, DividendScopeFilter } from '../../../types/dividend';
import type { LiveTickerData } from '../../../hooks/useBybitWebSocket';
import type { BingXLiveTickerData } from '../../../hooks/useBingXMultiTickers';

export interface TargetExchangeAndPrice {
  exchange: 'bybit' | 'bingx' | 'quantfury';
  symbol: string;
  price?: number;
  pnlPct?: number;
  volume24h?: number;
  isMarketClosed?: boolean;
}

/**
 * Format numeric price with appropriate precision.
 */
export function formatPrice(p: number | null | undefined): string {
  if (p == null || isNaN(p)) return '-';
  if (p >= 1000) return p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (p >= 1) return p.toFixed(2);
  return p.toFixed(4);
}

/**
 * Resolve target exchange, price, 24h PnL %, and 24h volume for a dividend asset.
 * Prioritizes live WebSocket tick, falling back to backend snapshot.
 */
export function resolveTargetExchangeAndPrice(
  item: DividendItem,
  scopeFilter: DividendScopeFilter = 'all',
  bybitTickerMap?: Map<string, LiveTickerData>,
  bingxTickerMap?: Map<string, BingXLiveTickerData>
): TargetExchangeAndPrice | null {
  // 1. Resolve Bybit price & volume
  const bybitLive = item.bybit_symbol && bybitTickerMap ? bybitTickerMap.get(item.bybit_symbol) : undefined;
  const rawBybitPrice = bybitLive?.lastPrice ?? item.bybit_price;
  const bybitPrice = rawBybitPrice != null && !isNaN(rawBybitPrice) ? rawBybitPrice : undefined;
  const rawBybitPnl = bybitLive?.price24hPct ?? item.bybit_pnl_pct;
  const bybitPnl = rawBybitPnl != null && !isNaN(rawBybitPnl) ? rawBybitPnl : undefined;
  const rawBybitVol = bybitLive?.turnover24h ?? item.bybit_volume_24h;
  const bybitVolume = rawBybitVol != null && !isNaN(rawBybitVol) ? rawBybitVol : undefined;
  const isBybitClosed = Boolean(item.bybit_is_closed && !bybitLive?.lastPrice);

  // 2. Resolve BingX price & volume
  const bingxLive =
    item.bingx_symbol && bingxTickerMap
      ? bingxTickerMap.get(item.bingx_symbol) ||
        (item.symbol ? bingxTickerMap.get(item.symbol) : undefined) ||
        (item.symbol ? bingxTickerMap.get(`${item.symbol}USDT`) : undefined)
      : undefined;
  const rawBingxPrice = bingxLive?.lastPrice ?? item.bingx_price;
  const bingxPrice = rawBingxPrice != null && !isNaN(rawBingxPrice) ? rawBingxPrice : undefined;
  const rawBingxPnl = bingxLive?.price24hPct ?? item.bingx_pnl_pct;
  const bingxPnl = rawBingxPnl != null && !isNaN(rawBingxPnl) ? rawBingxPnl : undefined;
  const rawBingxVol = bingxLive?.turnover ?? item.bingx_volume_24h;
  const bingxVolume = rawBingxVol != null && !isNaN(rawBingxVol) ? rawBingxVol : undefined;
  const isBingxClosed = Boolean((item.bingx_is_closed || item.is_market_closed) && !bingxLive?.lastPrice);

  // If filtered specifically by BingX
  if (scopeFilter === 'bingx') {
    if (item.bingx_symbol) {
      return {
        exchange: 'bingx',
        symbol: item.bingx_symbol,
        price: bingxPrice,
        pnlPct: bingxPnl,
        volume24h: bingxVolume,
        isMarketClosed: isBingxClosed,
      };
    }
    return null;
  }

  // If filtered specifically by Bybit
  if (scopeFilter === 'bybit') {
    if (item.bybit_symbol) {
      return {
        exchange: 'bybit',
        symbol: item.bybit_symbol,
        price: bybitPrice,
        pnlPct: bybitPnl,
        volume24h: bybitVolume,
        isMarketClosed: isBybitClosed,
      };
    }
    return null;
  }

  // If filtered specifically by Quantfury
  if (scopeFilter === 'quantfury') {
    if (item.quantfury_symbol) {
      return {
        exchange: 'quantfury',
        symbol: item.quantfury_symbol,
        price: bybitPrice ?? bingxPrice,
        pnlPct: bybitPnl ?? bingxPnl,
        volume24h: bybitVolume ?? bingxVolume,
        isMarketClosed: isBybitClosed || isBingxClosed,
      };
    }
    return null;
  }

  // scopeFilter === 'all': Single price for its own exchange
  // A. If Bybit has a valid price, display Bybit
  if (item.bybit_symbol && bybitPrice !== undefined) {
    return {
      exchange: 'bybit',
      symbol: item.bybit_symbol,
      price: bybitPrice,
      pnlPct: bybitPnl,
      volume24h: bybitVolume,
      isMarketClosed: isBybitClosed,
    };
  }

  // B. If Bybit has no price (or not traded on Bybit), but BingX has a price, display BingX
  if (item.bingx_symbol && bingxPrice !== undefined) {
    return {
      exchange: 'bingx',
      symbol: item.bingx_symbol,
      price: bingxPrice,
      pnlPct: bingxPnl,
      volume24h: bingxVolume,
      isMarketClosed: isBingxClosed,
    };
  }

  // C. Fallback to whichever contract is available if prices are not live yet
  if (item.bybit_symbol) {
    return {
      exchange: 'bybit',
      symbol: item.bybit_symbol,
      price: undefined,
      pnlPct: undefined,
      volume24h: bybitVolume,
      isMarketClosed: isBybitClosed,
    };
  }

  if (item.bingx_symbol) {
    return {
      exchange: 'bingx',
      symbol: item.bingx_symbol,
      price: undefined,
      pnlPct: undefined,
      volume24h: bingxVolume,
      isMarketClosed: isBingxClosed,
    };
  }

  if (item.quantfury_symbol) {
    return {
      exchange: 'quantfury',
      symbol: item.quantfury_symbol,
      price: bybitPrice ?? bingxPrice,
      pnlPct: bybitPnl ?? bingxPnl,
      volume24h: bybitVolume ?? bingxVolume,
      isMarketClosed: isBybitClosed || isBingxClosed,
    };
  }

  return null;
}
