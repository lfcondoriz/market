import React from 'react';
import type { DividendItem } from '../../../types/dividend';

interface SymbolCellProps {
  item: DividendItem;
}

export const SymbolCell: React.FC<SymbolCellProps> = ({ item }) => {
  return (
    <td className="symbol-cell">
      <div className="symbol-name-col">
        <div className="sym-line">
          <span className="sym-code font-bold">{item.symbol}</span>
          <span
            className={`badge-tag ${
              item.asset_type === 'etf' ? 'badge-etf' : 'badge-cat'
            }`}
          >
            {item.asset_type.toUpperCase()}
          </span>
          {item.is_projected && (
            <span className="badge-tag badge-projected-tag">
              PROYECTADO
            </span>
          )}
          {item.bybit_symbol && (
            <span
              className="live-exchange-pill bybit"
              title={`Disponible en Bybit (${item.bybit_symbol})`}
            >
              BYB
            </span>
          )}
          {item.bingx_symbol && (
            <span
              className={`live-exchange-pill bingx ${item.bingx_status === 'Closed' ? 'paused' : ''}`}
              title={
                item.bingx_status === 'Closed'
                  ? `BingX (${item.bingx_symbol}) • Contrato Pausado / Cerrado (status 25)`
                  : `Disponible en BingX (${item.bingx_symbol}) • Trading Activo`
              }
            >
              BNG{item.bingx_status === 'Closed' ? ' ⏸' : ''}
            </span>
          )}
          {item.quantfury_symbol && (
            <span
              className="live-exchange-pill quantfury"
              title={`Disponible en Quantfury (${item.quantfury_symbol})`}
            >
              QF
            </span>
          )}
        </div>
        <span className="comp-name text-muted">
          {item.company_name || '-'}
        </span>
      </div>
    </td>
  );
};
