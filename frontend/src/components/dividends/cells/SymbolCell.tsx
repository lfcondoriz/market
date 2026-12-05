import React from 'react';
import { Zap, Moon, PauseCircle, Sparkles, Ban, AlertTriangle } from 'lucide-react';
import type { DividendItem } from '../../../types/dividend';

interface SymbolCellProps {
  item: DividendItem;
}

function formatDelistMeta(iso?: string) {
  if (!iso) return { short: null, full: null };
  const d = new Date(iso);
  return {
    short: d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' }),
    full: d.toLocaleString('es-AR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }),
  };
}

export const SymbolCell: React.FC<SymbolCellProps> = ({ item }) => {
  const is247 = item.trading_regime === '24_7';
  const isBingxDelisted = item.bingx_status === 'Delisted';
  const isBybitDelisted = item.bybit_status === 'Delisted';
  const isQfDelisted = item.quantfury_status === 'Delisted';
  const hasActiveBybit = Boolean(item.bybit_symbol && !isBybitDelisted);
  const hasActiveBingx = Boolean(item.bingx_symbol && !isBingxDelisted);
  const hasActiveQf = Boolean(item.quantfury_symbol && !isQfDelisted);

  const isDelisted =
    (isBingxDelisted && !hasActiveBybit) ||
    (isBybitDelisted && !hasActiveBingx && !hasActiveQf) ||
    (isQfDelisted && !hasActiveBybit && !hasActiveBingx);
  const isSuspended = item.bingx_status === 'Suspended';
  const isPaused = item.bingx_status === 'Closed';
  const isOpen = item.is_currently_open ?? !item.is_market_closed;
  const delistDateLabel = item.bingx_delisted_at ? ` el ${item.bingx_delisted_at}` : '';

  const bxSched = formatDelistMeta(item.bingx_scheduled_delist_at);
  const bxClose = formatDelistMeta(item.bingx_close_only_at);
  const bybSched = formatDelistMeta(item.bybit_scheduled_delist_at);
  const bybClose = formatDelistMeta(item.bybit_close_only_at);

  const upcomingExchangeNotes = [
    !isBingxDelisted && bxSched.full
      ? `BingX: ${bxSched.full} ART${bxClose.full ? ` (Solo-cierre ${bxClose.full} ART)` : ''}`
      : null,
    !isBybitDelisted && bybSched.full
      ? `Bybit: ${bybSched.full} ART${bybClose.full ? ` (Solo-cierre ${bybClose.full} ART)` : ''}`
      : null,
  ].filter(Boolean);
  const scheduledDelistShort =
    (!isBingxDelisted && bxSched.short) || (!isBybitDelisted && bybSched.short) || null;

  return (
    <td className="symbol-cell">
      <div className="symbol-name-col">
        <div className="sym-line">
          <span className="sym-code font-bold">{item.symbol}</span>

          {/* Schedule / Lifecycle Regime Badge: Visible AT ALL TIMES */}
          {isDelisted ? (
            <span
              className="schedule-regime-badge badge-delisted"
              title={`Contrato retirado${delistDateLabel}. Revisar disponibilidad alternativa en TradFi o Quantfury.`}
            >
              <Ban size={10} className="shrink-0" />
              <span>DESLISTADO</span>
            </span>
          ) : isSuspended && !hasActiveBybit ? (
            <span
              className="schedule-regime-badge badge-suspended"
              title="Contrato suspendido por BingX durante horario operable (status 25). Posible solo-cierre previo a desliste."
            >
              <AlertTriangle size={10} className="shrink-0" />
              <span>SUSPENDIDO</span>
            </span>
          ) : isPaused && is247 && !hasActiveBybit ? (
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

          {!isDelisted && scheduledDelistShort && (
            <span
              className="schedule-regime-badge badge-suspended"
              title={`¡AVISO OFICIAL DE DESLISTE! ${upcomingExchangeNotes.join(' | ')}`}
            >
              <span>⏳ DESLISTE {scheduledDelistShort}</span>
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
              className={`live-exchange-pill bybit ${
                isBybitDelisted ? 'delisted' : bybSched.short ? 'paused' : ''
              }`}
              title={
                isBybitDelisted
                  ? `Bybit (${item.bybit_symbol}) • DESLISTADO${item.bybit_delisted_at ? ' el ' + item.bybit_delisted_at : ''}`
                  : bybSched.full
                  ? `Bybit (${item.bybit_symbol}) • DESLISTE PROGRAMADO: ${bybSched.full} ART`
                  : `Disponible en Bybit (${item.bybit_symbol})`
              }
            >
              BYB{isBybitDelisted ? ' 🚫' : bybSched.short ? ' ⏳' : ''}
            </span>
          )}

          {item.bingx_symbol && (
            <span
              className={`live-exchange-pill bingx ${
                isBingxDelisted ? 'delisted' : isSuspended || isPaused ? 'paused' : ''
              }`}
              title={
                isBingxDelisted
                  ? `BingX (${item.bingx_symbol}) • DESLISTADO de Futuros Perpetuos${delistDateLabel}`
                  : bxSched.full
                  ? `BingX (${item.bingx_symbol}) • DESLISTE PROGRAMADO: ${bxSched.full} ART${
                      bxClose.full ? ` (Solo-cierre: ${bxClose.full} ART)` : ''
                    }`
                  : isSuspended
                  ? `BingX (${item.bingx_symbol}) • Contrato SUSPENDIDO en rueda regular (posible pre-desliste)`
                  : isPaused
                  ? `BingX (${item.bingx_symbol}) • Mercado cerrado / Contrato Pausado (status 25)`
                  : `Disponible en BingX (${item.bingx_symbol}) • Trading Activo`
              }
            >
              BNG{isBingxDelisted ? ' 🚫' : bxSched.short ? ' ⏳' : isSuspended ? ' ⚠' : isPaused ? ' ⏸' : ''}
            </span>
          )}

          {item.quantfury_symbol && (
            <span
              className={`live-exchange-pill quantfury ${isQfDelisted ? 'delisted' : ''}`}
              title={
                isQfDelisted
                  ? `Quantfury (${item.quantfury_symbol}) • Retirado del catálogo${item.quantfury_delisted_at ? ' el ' + item.quantfury_delisted_at : ''}`
                  : `Disponible en Quantfury (${item.quantfury_symbol})`
              }
            >
              QF{isQfDelisted ? ' 🚫' : ''}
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
