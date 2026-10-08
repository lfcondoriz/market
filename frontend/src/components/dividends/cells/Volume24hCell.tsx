import React from 'react';
import type { DividendItem } from '../../../types/dividend';
import { formatUsdCompact } from '../../../utils/formatters';
import type { TargetExchangeAndPrice } from '../utils/resolveTargetPrice';

interface Volume24hCellProps {
  item: DividendItem;
  target: TargetExchangeAndPrice | null;
}

export const Volume24hCell: React.FC<Volume24hCellProps> = ({ item, target }) => {
  if (!target || target.volume24h == null || isNaN(target.volume24h)) {
    const isPaused = item.bingx_status === 'Closed';
    return (
      <td className="volume-24h-cell">
        <span
          className="text-muted font-mono"
          title={isPaused ? 'Sin volumen activo: Contrato pausado/cerrado por BingX' : 'Sin volumen registrado'}
        >
          -
        </span>
      </td>
    );
  }

  const exchangeLabel =
    target.exchange === 'bybit' ? 'BYB' : target.exchange === 'bingx' ? 'BNG' : 'QF';

  const isClosed = target.isMarketClosed;
  const volTitle = isClosed
    ? `Volumen 24h al cierre (${target.exchange === 'bybit' ? 'Bybit' : target.exchange === 'bingx' ? 'BingX' : 'Quantfury'}): $${target.volume24h.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT (Mercado fuera de horario / cerrado)`
    : `Volumen 24h (${target.exchange === 'bybit' ? 'Bybit' : target.exchange === 'bingx' ? 'BingX' : 'Quantfury'}): $${target.volume24h.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT`;

  return (
    <td className="volume-24h-cell font-mono">
      <div
        className="volume-24h-box"
        title={volTitle}
      >
        <span className={`live-exchange-pill ${target.exchange}`}>
          {exchangeLabel}
        </span>
        <span className="volume-24h-val font-semibold">
          {formatUsdCompact(target.volume24h)}
        </span>
      </div>
    </td>
  );
};
