import React from 'react';
import type { DividendItem } from '../../../types/dividend';
import { formatPrice, type TargetExchangeAndPrice } from '../utils/resolveTargetPrice';

interface LivePriceCellProps {
  item: DividendItem;
  target: TargetExchangeAndPrice | null;
}

export const LivePriceCell: React.FC<LivePriceCellProps> = ({ item, target }) => {
  if (!target || target.price == null || isNaN(target.price)) {
    const isPaused = item.bingx_status === 'Closed';
    if (isPaused && item.bingx_symbol) {
      return (
        <td className="live-price-cell">
          <div
            className="single-live-price paused"
            title={`Contrato pausado por BingX (${item.bingx_symbol}, status 25).\nLa negociación de futuros está suspendida temporalmente por el exchange.`}
          >
            <span className="live-exchange-pill bingx paused">BNG</span>
            <span className="price-status-badge paused font-mono font-bold">PAUSADO</span>
          </div>
        </td>
      );
    }

    return (
      <td className="live-price-cell">
        <span className="text-muted font-mono">-</span>
      </td>
    );
  }

  const exchangeLabel =
    target.exchange === 'bybit' ? 'BYB' : target.exchange === 'bingx' ? 'BNG' : 'QF';

  const isClosed = target.isMarketClosed;
  const tooltipText = isClosed
    ? `Mercado fuera de horario / cerrado (${target.exchange === 'bybit' ? 'Bybit' : target.exchange === 'bingx' ? 'BingX' : 'Quantfury'}: ${target.symbol}).\nMostrando último precio de cierre registrado: $${target.price}`
    : `${target.exchange === 'bybit' ? 'Bybit' : target.exchange === 'bingx' ? 'BingX' : 'Quantfury'} (${target.symbol}): $${target.price}`;

  return (
    <td className="live-price-cell">
      <div
        className={`single-live-price ${isClosed ? 'market-closed' : ''}`}
        title={tooltipText}
      >
        <span className={`live-exchange-pill ${target.exchange}`}>
          {exchangeLabel}
        </span>
        <span className="live-price-text font-mono font-bold">
          ${formatPrice(target.price)}
        </span>
        {isClosed && (
          <span
            className="market-closed-pill shrink-0"
            style={{ fontSize: '10px', opacity: 0.85, cursor: 'help' }}
            title="Mercado fuera de horario / cerrado. Mostrando último precio de cierre registrado."
          >
            🌙
          </span>
        )}
        {target.pnlPct != null && !isNaN(target.pnlPct) && (
          <span className={`live-pnl-badge ${target.pnlPct >= 0 ? 'up' : 'down'}`}>
            {target.pnlPct >= 0 ? '+' : ''}{target.pnlPct.toFixed(1)}%
          </span>
        )}
      </div>
    </td>
  );
};
