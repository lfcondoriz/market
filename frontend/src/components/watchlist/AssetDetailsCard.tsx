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

  return (
    <div className="asset-details-card">
      <div className="card-header-row">
        <div className="card-header-left">
          <span className="card-symbol">{currentSymbol}</span>
          <span className="card-status-badge">
            {instrument?.status || 'TRADING'}
          </span>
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
