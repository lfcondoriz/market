import React from 'react';
import { Zap, Moon, PauseCircle, Sparkles } from 'lucide-react';
import type { DividendItem } from '../../../types/dividend';

interface SymbolCellProps {
  item: DividendItem;
}

export const SymbolCell: React.FC<SymbolCellProps> = ({ item }) => {
  const is247 = item.trading_regime === '24_7';
  const isPaused = item.bingx_status === 'Closed';
  const isOpen = item.is_currently_open ?? !item.is_market_closed;

  return (
    <td className="symbol-cell">
      <div className="symbol-name-col">
        <div className="sym-line">
          <span className="sym-code font-bold">{item.symbol}</span>

          {/* Schedule Regime Badge: Visible AT ALL TIMES */}
          {isPaused ? (
            <span
              className="schedule-regime-badge badge-paused"
              title="Contrato pausado por el exchange (BingX status 25). Suspendido temporalmente."
            >
              <PauseCircle size={10} className="shrink-0" />
              <span>PAUSADO</span>
            </span>
          ) : is247 ? (
            <span
              className={`schedule-regime-badge badge-247 ${item.has_regime_changed ? 'regime-changed' : ''}`}
              title={
                item.regime_change_note ||
                'Opera 24/7 de forma continua en el exchange (No cierra a las 18:00 hs ART)'
              }
            >
              <Zap size={10} className="shrink-0 text-cyan-400" />
              <span>24/7</span>
              {item.has_regime_changed && (
                <Sparkles size={9} className="text-amber-300 ml-0.5 animate-pulse" />
              )}
            </span>
          ) : isOpen ? (
            <span
              className="schedule-regime-badge badge-market-open"
              title="Horario bursátil tradicional (Cierra a las 18:00 hs ART / 16:00 EST). Actualmente ABIERTO en sesión regular."
            >
              <Moon size={10} className="shrink-0 text-amber-400" />
              <span>Cierra 18h</span>
              <span className="regime-live-dot" />
            </span>
          ) : (
            <span
              className="schedule-regime-badge badge-market-closed"
              title="Horario bursátil tradicional (Cierra a las 18:00 hs ART / 16:00 EST). Actualmente CERRADO."
            >
              <Moon size={10} className="shrink-0 text-amber-500" />
              <span>Cierra 18h</span>
            </span>
          )}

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
              className={`live-exchange-pill bingx ${isPaused ? 'paused' : ''}`}
              title={
                isPaused
                  ? `BingX (${item.bingx_symbol}) • Contrato Pausado / Cerrado (status 25)`
                  : `Disponible en BingX (${item.bingx_symbol}) • Trading Activo`
              }
            >
              BNG{isPaused ? ' ⏸' : ''}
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
