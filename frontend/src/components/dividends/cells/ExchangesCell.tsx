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
            className={`badge-bybit-live ${
              item.bybit_status === 'Delisted'
                ? 'delisted'
                : item.bybit_scheduled_delist_at
                ? 'paused'
                : ''
            }`}
            title={
              item.bybit_status === 'Delisted'
                ? `Bybit: ${item.bybit_symbol} (DESLISTADO${item.bybit_delisted_at ? ' el ' + item.bybit_delisted_at : ''})`
                : item.bybit_scheduled_delist_at
                ? `Bybit: ${item.bybit_symbol} (Desliste programado: ${new Date(item.bybit_scheduled_delist_at).toLocaleString('es-AR')})`
                : `Bybit: ${item.bybit_symbol}`
            }
          >
            <span className="live-exchange-pill bybit" style={{ marginRight: '4px' }}>BYB</span>
            {item.bybit_symbol}
            {item.bybit_status === 'Delisted' && (
              <span className="badge-contract-status delisted">DESLISTADO</span>
            )}
            {item.bybit_status !== 'Delisted' && item.bybit_scheduled_delist_at && (
              <span
                className="badge-contract-status paused"
                title={`Desliste programado: ${new Date(item.bybit_scheduled_delist_at).toLocaleString('es-AR')}`}
              >
                ⏳ {new Date(item.bybit_scheduled_delist_at).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' })}
              </span>
            )}
          </span>
        )}
        {item.bingx_symbol && (
          <span
            className={`badge-bingx-live ${
              item.bingx_status === 'Delisted'
                ? 'delisted'
                : item.bingx_status === 'Closed' || item.bingx_status === 'Suspended'
                ? 'paused'
                : ''
            }`}
            title={
              item.bingx_status === 'Delisted'
                ? `BingX: ${item.bingx_symbol} (DESLISTADO de Futuros Perpetuos${item.bingx_delisted_at ? ' el ' + item.bingx_delisted_at : ''})`
                : item.bingx_status === 'Suspended'
                ? `BingX: ${item.bingx_symbol} (Contrato SUSPENDIDO en rueda - posible pre-desliste)`
                : item.bingx_status === 'Closed'
                ? `BingX: ${item.bingx_symbol} (Mercado cerrado / Pausado por BingX)`
                : `BingX: ${item.bingx_symbol} (Trading Activo)`
            }
          >
            <span className="live-exchange-pill bingx" style={{ marginRight: '4px' }}>BNG</span>
            {item.bingx_symbol}
            {item.bingx_status === 'Delisted' && (
              <span className="badge-contract-status delisted">DESLISTADO</span>
            )}
            {item.bingx_status === 'Suspended' && (
              <span className="badge-contract-status paused">SUSPENDIDO</span>
            )}
            {item.bingx_status === 'Closed' && (
              <span className="badge-contract-status paused">CERRADO</span>
            )}
            {item.bingx_status !== 'Delisted' && item.bingx_scheduled_delist_at && (
              <span
                className="badge-contract-status paused"
                title={`Desliste programado: ${new Date(item.bingx_scheduled_delist_at).toLocaleString('es-AR')}`}
              >
                ⏳ {new Date(item.bingx_scheduled_delist_at).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' })}
              </span>
            )}
          </span>
        )}
        {item.quantfury_symbol && (
          <span
            className={`badge-quantfury-live ${item.quantfury_status === 'Delisted' ? 'delisted' : ''}`}
            title={
              item.quantfury_status === 'Delisted'
                ? `Quantfury: ${item.quantfury_symbol} (Retirado del catálogo${item.quantfury_delisted_at ? ' el ' + item.quantfury_delisted_at : ''})`
                : `Quantfury: ${item.quantfury_symbol}`
            }
          >
            <span className="live-exchange-pill quantfury" style={{ marginRight: '4px' }}>QF</span>
            {item.quantfury_symbol}
            {item.quantfury_status === 'Delisted' && (
              <span className="badge-contract-status delisted">DESLISTADO</span>
            )}
          </span>
        )}
        {!item.bybit_symbol && !item.bingx_symbol && !item.quantfury_symbol && (
          <span className="text-muted">-</span>
        )}
      </div>
    </td>
  );
};
