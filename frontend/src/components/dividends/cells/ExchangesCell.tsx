import React from 'react';
import type { DividendItem } from '../../../types/dividend';

interface ExchangesCellProps {
  item: DividendItem;
}

export const ExchangesCell: React.FC<ExchangesCellProps> = ({ item }) => {
  return (
    <td>
      <div className="exchange-badges-col">
        {item.bybit_symbol && (
          <span
            className="badge-bybit-live"
            title={`Bybit: ${item.bybit_symbol}`}
          >
            <span className="live-exchange-pill bybit" style={{ marginRight: '4px' }}>BYB</span>
            {item.bybit_symbol}
          </span>
        )}
        {item.bingx_symbol && (
          <span
            className={`badge-bingx-live ${item.bingx_status === 'Closed' ? 'paused' : ''}`}
            title={`BingX: ${item.bingx_symbol}${item.bingx_status === 'Closed' ? ' (Contrato Pausado / Cerrado por BingX)' : ' (Trading Activo)'}`}
          >
            <span className="live-exchange-pill bingx" style={{ marginRight: '4px' }}>BNG</span>
            {item.bingx_symbol}
            {item.bingx_status === 'Closed' && (
              <span className="badge-contract-status paused">PAUSADO</span>
            )}
          </span>
        )}
        {item.quantfury_symbol && (
          <span
            className="badge-quantfury-live"
            title={`Quantfury: ${item.quantfury_symbol}`}
          >
            <span className="live-exchange-pill quantfury" style={{ marginRight: '4px' }}>QF</span>
            {item.quantfury_symbol}
          </span>
        )}
        {!item.bybit_symbol && !item.bingx_symbol && !item.quantfury_symbol && (
          <span className="text-muted">-</span>
        )}
      </div>
    </td>
  );
};
