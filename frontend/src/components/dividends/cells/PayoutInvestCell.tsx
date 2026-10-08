import React from 'react';
import type { DividendItem } from '../../../types/dividend';
import type { TargetExchangeAndPrice } from '../utils/resolveTargetPrice';

interface PayoutInvestCellProps {
  item: DividendItem;
  target: TargetExchangeAndPrice | null;
  investmentCapital: number;
}

export const PayoutInvestCell: React.FC<PayoutInvestCellProps> = ({
  item,
  target,
  investmentCapital,
}) => {
  const price = target?.price;
  const amt = typeof item.amount === 'number' ? item.amount : null;

  if (price == null || isNaN(price) || price <= 0 || amt == null || isNaN(amt) || amt <= 0) {
    const isPaused = item.bingx_status === 'Closed';
    return (
      <td className="live-price-cell">
        <span
          className="text-muted font-mono"
          title={isPaused ? 'No calculable: Contrato pausado/cerrado en BingX' : 'Esperando cotización de mercado'}
        >
          -
        </span>
      </td>
    );
  }

  const shares = investmentCapital / price;
  const payout = shares * amt;
  const payoutPct = (amt / price) * 100;
  const isClosed = target?.isMarketClosed;

  return (
    <td className="payout-invest-cell font-mono">
      <div
        className="payout-invest-box"
        title={`Inversión Base: $${investmentCapital.toLocaleString('en-US')} USD\nAcciones Compradas: ≈ ${shares.toFixed(4)} acc.\nMonto Dividendo: $${amt.toFixed(4)} por acción\nPago Total Recibido: $${payout.toFixed(4)} USD (${payoutPct.toFixed(2)}% del capital)${isClosed ? '\n* Calculado con el último precio de cierre registrado (fuera de horario)' : ''}`}
      >
        <span className="payout-cash-value font-bold text-green">
          +${payout >= 1000 ? payout.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : payout.toFixed(2)}
        </span>
        <span className="payout-shares-sub text-muted">
          ≈ {shares >= 100 ? shares.toFixed(1) : shares.toFixed(2)} acc. ({payoutPct.toFixed(2)}%)
        </span>
      </div>
    </td>
  );
};
