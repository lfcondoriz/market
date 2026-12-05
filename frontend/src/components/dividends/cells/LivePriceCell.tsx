import React from 'react';
import type { DividendItem } from '../../../types/dividend';
import { formatPrice, type TargetExchangeAndPrice } from '../utils/resolveTargetPrice';

interface LivePriceCellProps {
  item: DividendItem;
  target: TargetExchangeAndPrice | null;
}

export const LivePriceCell: React.FC<LivePriceCellProps> = ({ item, target }) => {
  if (!target || target.price == null || isNaN(target.price)) {
    const isDelisted = item.bingx_status === 'Delisted';
    const isSuspended = item.bingx_status === 'Suspended';
    const isPaused = item.bingx_status === 'Closed';
    if ((isDelisted || isSuspended || isPaused) && item.bingx_symbol) {
      const statusLabel = isDelisted ? 'DESLISTADO' : isSuspended ? 'SUSPENDIDO' : 'PAUSADO';
      const statusTip = isDelisted
        ? `Contrato deslistado de Futuros Perpetuos BingX (${item.bingx_symbol}${item.bingx_delisted_at ? ' el ' + item.bingx_delisted_at : ''}).`
        : isSuspended
        ? `Contrato suspendido por BingX en horario operable (${item.bingx_symbol}, posible solo-cierre previo a desliste).`
        : `Contrato pausado por BingX (${item.bingx_symbol}, status 25).`;
      return (
        <td className="live-price-cell">
          <div
            className={`single-live-price ${isDelisted ? 'delisted' : 'paused'}`}
            title={statusTip}
          >
            <span className={`live-exchange-pill bingx ${isDelisted ? 'delisted' : 'paused'}`}>BNG</span>
            <span className="price-status-badge paused font-mono font-bold">{statusLabel}</span>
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
