import React from 'react';
import { useMarket } from '../../context/MarketContext';
import { formatPrice } from '../../utils/formatters';
import type { InstrumentItem } from '../../types';
import type { LiveTickerData } from '../../hooks/useBybitWebSocket';

interface AssetDetailsCardProps {
  instrument: InstrumentItem | null;
  currentSymbol: string;
  liveTicker?: LiveTickerData;
}

export const AssetDetailsCard: React.FC<AssetDetailsCardProps> = ({
  instrument,
  currentSymbol,
  liveTicker,
}) => {
  const { marketPriceMap } = useMarket();
  const baseline = currentSymbol ? marketPriceMap?.get(currentSymbol.toUpperCase()) : undefined;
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

  const isBingX = instrument?.exchange?.toLowerCase() === 'bingx' || currentSymbol.includes('-');
  const hasCleanDisplayName = Boolean(
    instrument?.display_name && (instrument.symbol.startsWith('NCSK') || instrument.symbol.startsWith('NC') || instrument.display_name !== instrument.symbol)
  );
  const primaryName = hasCleanDisplayName ? (instrument?.display_name as string) : currentSymbol;
  const secondaryName = hasCleanDisplayName ? currentSymbol : null;

  return (
    <div className="asset-details-card">
      <div className="card-header-row">
        <div className="card-header-left">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="card-symbol">{primaryName}</span>
            <span
              className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                isBingX
                  ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30'
                  : 'bg-yellow-500/15 text-yellow-400 border border-yellow-500/30'
              }`}
            >
              {isBingX ? 'BingX' : 'Bybit'}
            </span>
            <span className="card-status-badge">
              {instrument?.status || 'TRADING'}
            </span>
          </div>
          {secondaryName && (
            <span className="text-[11px] text-muted">{secondaryName}</span>
          )}
        </div>
        {lastPrice !== undefined && (
          <div className="card-header-price-block">
            <span className="card-live-price">{formatPrice(lastPrice)}</span>
            {changePct !== undefined && (
              <span className={`card-live-change ${changePct >= 0 ? 'pos' : 'neg'}`}>
                {changePct > 0 ? '+' : ''}{changePct.toFixed(2)}%
              </span>
            )}
          </div>
        )}
      </div>

      <div className="card-metrics-grid">
        <div className="metric-item">
          <span className="metric-label">Exchange</span>
          <span className="metric-value font-semibold text-bright">
            {isBingX ? 'BingX' : 'Bybit'}
          </span>
        </div>
        <div className="metric-item">
          <span className="metric-label">Tipo</span>
          <span className="metric-value">{instrument?.symbol_type || 'Crypto'}</span>
        </div>
        <div className="metric-item">
          <span className="metric-label">Categoría</span>
          <span className="metric-value">{instrument?.category || 'Linear'}</span>
        </div>
        <div className="metric-item">
          <span className="metric-label">Moneda Base</span>
          <span className="metric-value">{instrument?.base_coin || '-'}</span>
        </div>
        <div className="metric-item">
          <span className="metric-label">Cotización</span>
          <span className="metric-value">{instrument?.quote_coin || 'USDT'}</span>
        </div>
        <div className="metric-item">
          <span className="metric-label">Tick Size</span>
          <span className="metric-value">{instrument?.tick_size || '0.1'}</span>
        </div>
        <div className="metric-item">
          <span className="metric-label">Fondeo Intervalo</span>
          <span className="metric-value">
            {instrument?.funding_interval ? `${instrument.funding_interval / 60}h` : '8h'}
          </span>
        </div>
      </div>
    </div>
  );
};
