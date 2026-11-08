import React from 'react';
import { Star, FolderPlus, CandlestickChart, Plus } from 'lucide-react';
import type { FundingRateSummaryItem } from '../../types';
import type { ColumnDefinition } from '../../constants/screenerColumns';
import {
  formatFundingPct,
  formatAprPct,
  formatPrice,
  formatUsdCompact,
  formatCompactVolume,
} from '../../utils/formatters';

export interface ScannerTableCellProps {
  column: ColumnDefinition;
  item: FundingRateSummaryItem;
  isBingX: boolean;
  isWsLive: boolean;
  isBull: boolean;
  isNeutral: boolean;
  livePrice?: number;
  liveRatePct: number;
  liveApr: number;
  settledRatePct: number;
  settledApr: number;
  isMarketClosed: boolean;
  isFavorite: boolean;
  onToggleFavorite: (symbol: string) => void;
  onAddToList: (symbol: string) => void;
  onOpenChart: (symbol: string, exchange?: string) => void;
  onAddToCompare: (symbol: string, exchange?: string) => void;
}

export const ScannerTableCell: React.FC<ScannerTableCellProps> = ({
  column,
  item,
  isBingX,
  isWsLive,
  isBull,
  isNeutral,
  livePrice,
  liveRatePct,
  liveApr,
  settledRatePct,
  settledApr,
  isMarketClosed,
  isFavorite,
  onToggleFavorite,
  onAddToList,
  onOpenChart,
  onAddToCompare,
}) => {
  switch (column.id) {
    case 'symbol':
      return (
        <div key={column.id} className="screener-td td-sym sticky-sym">
          <button
            className={`watchlist-star-btn shrink-0 ${isFavorite ? 'is-fav' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(item.symbol);
            }}
            title={isFavorite ? 'Quitar de Favoritos' : 'Agregar a Favoritos'}
          >
            <Star
              size={13}
              color={isFavorite ? '#F59E0B' : 'var(--text-muted)'}
              fill={isFavorite ? '#F59E0B' : 'none'}
            />
          </button>

          <div className="sym-col-content flex flex-col min-w-0 flex-1 justify-center">
            {/* Fila 1: Ticker + Indicador de Cierre */}
            <div className="flex items-center gap-1.5 min-w-0 leading-tight">
              <span className="sym-title truncate" title={item.symbol}>
                {item.symbol}
              </span>
              {isMarketClosed && (
                <span
                  className="market-closed-pill shrink-0"
                  title="Mercado fuera de horario / cerrado. Mostrando último precio de cierre registrado."
                >
                  🌙 Cerrado
                </span>
              )}
            </div>

            {/* Fila 2: Metadatos compactos (Exchange y Tipo de activo) */}
            <div className="flex items-center gap-1.5 min-w-0 mt-0.5 leading-none">
              <span
                className={`inline-flex items-center px-1 py-0.2 rounded text-[9px] font-bold uppercase tracking-wider shrink-0 ${
                  (item.exchange || '').toLowerCase() === 'hyperliquid'
                    ? 'bg-[#00f59b]/15 text-[#00f59b] border border-[#00f59b]/30'
                    : (item.exchange || '').toLowerCase() === 'binance'
                    ? 'bg-[#F0B90B]/15 text-[#F0B90B] border border-[#F0B90B]/30'
                    : isBingX
                    ? 'bg-sky-500/15 text-[#38bdf8] border border-sky-500/30'
                    : 'bg-amber-500/15 text-[#f6a600] border border-amber-500/30'
                }`}
              >
                {(item.exchange || '').toLowerCase() === 'hyperliquid'
                  ? 'Hyperliquid'
                  : (item.exchange || '').toLowerCase() === 'binance'
                  ? 'Binance'
                  : isBingX
                  ? 'BingX'
                  : 'Bybit'}
              </span>
              {item.symbol_type && (
                <span
                  className={`badge-type-label shrink-0 text-[10px] uppercase font-semibold ${item.symbol_type.toLowerCase()}`}
                >
                  {item.symbol_type}
                </span>
              )}
            </div>
          </div>

          <button
            className="icon-btn list-assign-btn-row shrink-0"
            onClick={(e) => {
              e.stopPropagation();
              onAddToList(item.symbol);
            }}
            title={`Asignar ${item.symbol} a listas personalizadas`}
          >
            <FolderPlus size={12} />
          </button>
        </div>
      );

    case 'exchange': {
      const ex = (item.exchange || '').toLowerCase();
      const isHL = ex === 'hyperliquid';
      const isBinance = ex === 'binance';
      return (
        <div key={column.id} className="screener-td text-center">
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
              isHL
                ? 'bg-[#00f59b]/15 text-[#00f59b] border border-[#00f59b]/30'
                : isBinance
                ? 'bg-[#F0B90B]/15 text-[#F0B90B] border border-[#F0B90B]/30'
                : isBingX
                ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30'
                : 'bg-yellow-500/15 text-yellow-400 border border-yellow-500/30'
            }`}
          >
            {isHL ? 'Hyperliquid' : isBinance ? 'Binance' : isBingX ? 'BingX' : 'Bybit'}
          </span>
        </div>
      );
    }

    case 'last_price':
      return (
        <div
          key={column.id}
          className="screener-td text-right font-mono font-medium"
          title={isMarketClosed ? "Mercado fuera de horario / cerrado. Mostrando último precio de cierre registrado." : undefined}
        >
          <span className={isMarketClosed ? 'text-slate-400' : ''}>
            {formatPrice(livePrice)}
          </span>
        </div>
      );

    case 'price_24h_pct': {
      const chg = item.price_24h_pct;
      if (chg == null) {
        return (
          <div key={column.id} className="screener-td text-right font-mono text-slate-500">
            -
          </div>
        );
      }
      return (
        <div key={column.id} className="screener-td text-right font-mono font-semibold">
          <span className={chg >= 0 ? 'price-up' : 'price-down'}>
            {chg >= 0 ? '+' : ''}
            {chg.toFixed(2)}%
          </span>
        </div>
      );
    }

    case 'live_rate':
      return (
        <div key={column.id} className="screener-td text-right">
          <div className="rate-main-cell">
            <span
              className={`rate-pct-badge ${
                isBull
                  ? 'price-up'
                  : isNeutral
                  ? ''
                  : 'price-down'
              }`}
            >
              {isWsLive && <span className="live-mini-dot" />}
              {formatFundingPct(liveRatePct)}
            </span>
            <span className="rate-sub-apr">
              {formatAprPct(liveApr)}
            </span>
          </div>
        </div>
      );

    case 'settled_rate':
      return (
        <div key={column.id} className="screener-td text-right">
          <div className="rate-main-cell">
            <span
              className={`settled-pct ${
                settledRatePct > 0
                  ? 'price-up'
                  : settledRatePct < 0
                  ? 'price-down'
                  : ''
              }`}
            >
              {formatFundingPct(settledRatePct)}
            </span>
            <span className="settled-sub-apr">
              {settledApr.toFixed(2)}% APR
            </span>
          </div>
        </div>
      );

    case 'funding_interval': {
      const mins = item.funding_interval || 480;
      const hours = mins < 60 ? mins : Math.round(mins / 60);
      const isMinutes = mins < 60;
      const unitLabel = isMinutes ? `${mins}m` : `${hours}h`;
      const timesPerDay = Math.round(1440 / mins);

      const badgeClass =
        mins <= 60
          ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
          : mins <= 240
          ? 'bg-indigo-500/15 text-indigo-400 border border-indigo-500/30'
          : 'bg-slate-700/40 text-slate-300 border border-slate-600/40';

      return (
        <div key={column.id} className="screener-td text-center">
          <span
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-semibold tracking-wide ${badgeClass}`}
            title={`Liquidación de fondeo: cada ${isMinutes ? `${mins} minutos` : `${hours} hora${hours > 1 ? 's' : ''}`} (${timesPerDay} cortes al día)`}
          >
            <span>{unitLabel}</span>
            <span className="text-[9px] opacity-70">({timesPerDay}x/d)</span>
          </span>
        </div>
      );
    }

    case 'turnover_24h':
      return (
        <div key={column.id} className="screener-td text-right font-mono font-medium">
          <span>{formatUsdCompact(item.turnover_24h)}</span>
        </div>
      );

    case 'volume_24h':
      return (
        <div key={column.id} className="screener-td text-right font-mono font-medium">
          <span>{formatCompactVolume(item.volume_24h)}</span>
        </div>
      );

    case 'open_interest_value':
      return (
        <div key={column.id} className="screener-td text-right font-mono font-medium">
          {item.open_interest_value !== null && item.open_interest_value !== undefined ? (
            <span>{formatUsdCompact(item.open_interest_value)}</span>
          ) : (
            <span
              className="text-muted"
              title={isBingX ? 'Open Interest masivo no provisto por API de BingX' : 'No disponible'}
            >
              -
            </span>
          )}
        </div>
      );

    case 'oi_vol_ratio':
      return (
        <div key={column.id} className="screener-td text-right font-mono font-semibold">
          {item.oi_vol_ratio !== null && item.oi_vol_ratio !== undefined ? (
            <span
              className={
                (item.oi_vol_ratio ?? 0) > 2.0
                  ? 'price-amber'
                  : 'text-secondary'
              }
            >
              {`${item.oi_vol_ratio.toFixed(2)}x`}
            </span>
          ) : (
            <span
              className="text-muted"
              title={isBingX ? 'Requiere Open Interest (no provisto por BingX)' : 'No disponible'}
            >
              -
            </span>
          )}
        </div>
      );

    case 'sum_7d':
      return (
        <div key={column.id} className="screener-td text-right font-mono font-semibold">
          <span
            className={
              (item.sum_7d_pct ?? 0) > 0
                ? 'price-up'
                : (item.sum_7d_pct ?? 0) < 0
                ? 'price-down'
                : ''
            }
          >
            {formatFundingPct(item.sum_7d_pct, 3)}
          </span>
        </div>
      );

    case 'sum_30d':
      return (
        <div key={column.id} className="screener-td text-right font-mono font-semibold">
          <span
            className={
              (item.sum_30d_pct ?? 0) > 0
                ? 'price-up'
                : (item.sum_30d_pct ?? 0) < 0
                ? 'price-down'
                : ''
            }
          >
            {formatFundingPct(item.sum_30d_pct, 3)}
          </span>
        </div>
      );

    case 'sum_90d':
      return (
        <div key={column.id} className="screener-td text-right font-mono font-semibold">
          <span
            className={
              (item.sum_90d_pct ?? 0) > 0
                ? 'price-up'
                : (item.sum_90d_pct ?? 0) < 0
                ? 'price-down'
                : ''
            }
          >
            {formatFundingPct(item.sum_90d_pct, 3)}
          </span>
        </div>
      );

    case 'sum_180d':
      return (
        <div key={column.id} className="screener-td text-right font-mono font-semibold">
          <span
            className={
              (item.sum_180d_pct ?? 0) > 0
                ? 'price-up'
                : (item.sum_180d_pct ?? 0) < 0
                ? 'price-down'
                : ''
            }
          >
            {formatFundingPct(item.sum_180d_pct, 2)}
          </span>
        </div>
      );

    case 'sum_1y':
      return (
        <div key={column.id} className="screener-td text-right font-mono font-semibold">
          <span
            className={
              (item.sum_1y_pct ?? 0) > 0
                ? 'price-up'
                : (item.sum_1y_pct ?? 0) < 0
                ? 'price-down'
                : ''
            }
          >
            {formatFundingPct(item.sum_1y_pct, 2)}
          </span>
        </div>
      );

    case 'sum_total':
      return (
        <div key={column.id} className="screener-td text-right font-mono font-semibold">
          <span
            className={
              (item.sum_total_pct ?? 0) > 0
                ? 'price-up'
                : (item.sum_total_pct ?? 0) < 0
                ? 'price-down'
                : ''
            }
          >
            {formatFundingPct(item.sum_total_pct, 2)}
          </span>
        </div>
      );

    case 'avg_7d': {
      const val = item.avg_7d_pct ?? 0;
      const intervalsPerDay = item.funding_interval && item.funding_interval > 0 ? 1440 / item.funding_interval : 3;
      const apr = val * intervalsPerDay * 365;
      return (
        <div key={column.id} className="screener-td text-right">
          <div className="rate-main-cell">
            <span
              className={`rate-pct-badge ${
                val > 0 ? 'price-up' : val < 0 ? 'price-down' : ''
              }`}
            >
              {formatFundingPct(val, 4)}
            </span>
            <span className="rate-sub-apr">
              {formatAprPct(apr)}
            </span>
          </div>
        </div>
      );
    }

    case 'avg_30d': {
      const val = item.avg_30d_pct ?? 0;
      const intervalsPerDay = item.funding_interval && item.funding_interval > 0 ? 1440 / item.funding_interval : 3;
      const apr = val * intervalsPerDay * 365;
      return (
        <div key={column.id} className="screener-td text-right">
          <div className="rate-main-cell">
            <span
              className={`rate-pct-badge ${
                val > 0 ? 'price-up' : val < 0 ? 'price-down' : ''
              }`}
            >
              {formatFundingPct(val, 4)}
            </span>
            <span className="rate-sub-apr">
              {formatAprPct(apr)}
            </span>
          </div>
        </div>
      );
    }

    case 'avg_90d': {
      const val = item.avg_90d_pct ?? 0;
      const intervalsPerDay = item.funding_interval && item.funding_interval > 0 ? 1440 / item.funding_interval : 3;
      const apr = val * intervalsPerDay * 365;
      return (
        <div key={column.id} className="screener-td text-right">
          <div className="rate-main-cell">
            <span
              className={`rate-pct-badge ${
                val > 0 ? 'price-up' : val < 0 ? 'price-down' : ''
              }`}
            >
              {formatFundingPct(val, 4)}
            </span>
            <span className="rate-sub-apr">
              {formatAprPct(apr)}
            </span>
          </div>
        </div>
      );
    }

    case 'avg_180d': {
      const val = item.avg_180d_pct ?? 0;
      const intervalsPerDay = item.funding_interval && item.funding_interval > 0 ? 1440 / item.funding_interval : 3;
      const apr = val * intervalsPerDay * 365;
      return (
        <div key={column.id} className="screener-td text-right">
          <div className="rate-main-cell">
            <span
              className={`rate-pct-badge ${
                val > 0 ? 'price-up' : val < 0 ? 'price-down' : ''
              }`}
            >
              {formatFundingPct(val, 4)}
            </span>
            <span className="rate-sub-apr">
              {formatAprPct(apr)}
            </span>
          </div>
        </div>
      );
    }

    case 'avg_1y': {
      const val = item.avg_1y_pct ?? 0;
      const intervalsPerDay = item.funding_interval && item.funding_interval > 0 ? 1440 / item.funding_interval : 3;
      const apr = val * intervalsPerDay * 365;
      return (
        <div key={column.id} className="screener-td text-right">
          <div className="rate-main-cell">
            <span
              className={`rate-pct-badge ${
                val > 0 ? 'price-up' : val < 0 ? 'price-down' : ''
              }`}
            >
              {formatFundingPct(val, 4)}
            </span>
            <span className="rate-sub-apr">
              {formatAprPct(apr)}
            </span>
          </div>
        </div>
      );
    }

    case 'avg_total': {
      const val = item.avg_total_pct ?? 0;
      const intervalsPerDay = item.funding_interval && item.funding_interval > 0 ? 1440 / item.funding_interval : 3;
      const apr = val * intervalsPerDay * 365;
      return (
        <div key={column.id} className="screener-td text-right">
          <div className="rate-main-cell">
            <span
              className={`rate-pct-badge ${
                val > 0 ? 'price-up' : val < 0 ? 'price-down' : ''
              }`}
            >
              {formatFundingPct(val, 4)}
            </span>
            <span className="rate-sub-apr">
              {formatAprPct(apr)}
            </span>
          </div>
        </div>
      );
    }

    case 'pos_ratio': {
      const posPct = item.pos_ratio_pct ?? 0;
      const posC = item.pos_count ?? 0;
      const negC = item.neg_count ?? 0;
      const zeroC = item.zero_count ?? 0;
      const totC = item.history_count ?? 0;
      return (
        <div
          key={column.id}
          className="screener-td text-right"
          title={`${posC} cobros positivos, ${negC} negativos, ${zeroC} neutros (0.00%) de ${totC} periodos totales`}
        >
          <div className="rate-main-cell">
            <span
              className={`font-mono font-semibold ${
                posPct >= 80
                  ? 'price-up'
                  : posPct >= 50
                  ? 'price-amber'
                  : 'price-down'
              }`}
            >
              {posPct.toFixed(1)}% Positivo
            </span>
            <span className="settled-sub-apr">
              {zeroC > 0
                ? `${posC} pos / ${negC} neg (${zeroC} en 0%)`
                : `${posC.toLocaleString()} pos / ${negC.toLocaleString()} neg`}
            </span>
          </div>
        </div>
      );
    }

    case 'history_days': {
      const days = item.history_days ?? 0;
      const years = (days / 365).toFixed(1);
      const isMature = days >= 90;
      const isNew = days < 30;
      return (
        <div key={column.id} className="screener-td text-center">
          <div className="history-track-cell">
            <span className="font-mono font-medium" style={{ fontSize: '12px' }}>
              {days >= 365
                ? `${years}A (${Math.round(days)}d)`
                : `${Math.round(days)}d`}
            </span>
            <span
              className={`track-maturity-badge ${
                isMature ? 'mature' : isNew ? 'new' : 'medium'
              }`}
            >
              {isMature
                ? 'Maduro'
                : isNew
                ? 'Nuevo (<30d)'
                : 'Medio'}
            </span>
          </div>
        </div>
      );
    }

    case 'stability_score': {
      const score = item.stability_score ?? 0;
      return (
        <div key={column.id} className="screener-td text-right font-mono font-semibold">
          <span
            className={
              score >= 0.5
                ? 'price-up'
                : score >= 0
                ? 'text-secondary'
                : 'price-down'
            }
          >
            {score.toFixed(2)}{' '}
            {score >= 0.5 ? '⭐' : score < 0 ? '⚠️' : ''}
          </span>
        </div>
      );
    }

    case 'break_even_days': {
      const days = item.break_even_days;
      return (
        <div key={column.id} className="screener-td text-right font-mono font-medium">
          {days !== null && days !== undefined ? (
            <span
              className={
                days <= 3
                  ? 'price-up font-semibold'
                  : 'text-secondary'
              }
            >
              {days.toFixed(1)}d
            </span>
          ) : (
            <span className="text-muted">-</span>
          )}
        </div>
      );
    }

    case 'carry_score': {
      const score = item.carry_quality_score ?? 0;
      return (
        <div key={column.id} className="screener-td text-right font-mono">
          <div className="flex items-center justify-end gap-1.5">
            <span
              className={`font-mono font-bold text-xs ${
                score >= 70
                  ? 'text-emerald-400'
                  : score >= 45
                  ? 'text-sky-400'
                  : score >= 20
                  ? 'text-amber-400'
                  : 'text-rose-400'
              }`}
            >
              {score.toFixed(1)}
            </span>
            <div className="w-8 h-1.5 bg-slate-700/60 rounded-full overflow-hidden flex" title={`Score Calidad Carry: ${score.toFixed(1)}/100`}>
              <div
                className={`h-full ${
                  score >= 70
                    ? 'bg-emerald-500'
                    : score >= 45
                    ? 'bg-sky-500'
                    : score >= 20
                    ? 'bg-amber-500'
                    : 'bg-rose-500'
                }`}
                style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
              />
            </div>
          </div>
        </div>
      );
    }

    case 'funding_trend': {
      const trend = item.funding_trend;
      let badgeClass = 'bg-slate-800 text-slate-400 border-slate-700';
      let label = 'Estable';
      let dot = '🔵';

      if (trend === 'ACCELERATING') {
        badgeClass = 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
        label = 'Acelerando';
        dot = '🟢';
      } else if (trend === 'STEADY') {
        badgeClass = 'bg-sky-500/15 text-sky-400 border-sky-500/30';
        label = 'Estable';
        dot = '🔵';
      } else if (trend === 'DECAYING') {
        badgeClass = 'bg-amber-500/15 text-amber-400 border-amber-500/30';
        label = 'Desinflándose';
        dot = '🟠';
      } else if (trend === 'REVERSAL_RISK') {
        badgeClass = 'bg-rose-500/15 text-rose-400 border-rose-500/30';
        label = 'Riesgo Reversión';
        dot = '🔴';
      }

      return (
        <div key={column.id} className="screener-td text-center">
          <span
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${badgeClass}`}
            title={
              item.decay_ratio !== undefined && item.decay_ratio !== null
                ? `Ratio TWAP 24h / 7d: ${item.decay_ratio.toFixed(2)}x`
                : undefined
            }
          >
            <span>{dot}</span>
            <span>{label}</span>
          </span>
        </div>
      );
    }

    case 'median_7d': {
      const med = item.median_7d_pct;
      return (
        <div key={column.id} className="screener-td text-right font-mono font-medium">
          {med !== undefined && med !== null ? (
            <span className={med > 0 ? 'price-up' : med < 0 ? 'price-down' : 'text-slate-400'}>
              {formatFundingPct(med, 4)}
            </span>
          ) : (
            <span className="text-muted">-</span>
          )}
        </div>
      );
    }

    case 'breakeven_hours': {
      const hrs = item.breakeven_hours;
      return (
        <div key={column.id} className="screener-td text-right font-mono font-medium">
          {hrs !== undefined && hrs !== null ? (
            <span
              className={
                hrs <= 24
                  ? 'price-up font-semibold'
                  : hrs <= 72
                  ? 'text-sky-300'
                  : 'text-slate-400'
              }
            >
              {hrs.toFixed(1)}h
            </span>
          ) : (
            <span className="text-muted">-</span>
          )}
        </div>
      );
    }

    case 'status':
      return (
        <div key={column.id} className="screener-td td-status">
          {isNeutral ? (
            <span className="status-tag tag-neutral">⚪ Neutro</span>
          ) : isBull ? (
            <span className="status-tag tag-bull">🟢 Longs pagan</span>
          ) : (
            <span className="status-tag tag-bear">🔴 Shorts pagan</span>
          )}
        </div>
      );

    case 'actions':
      return (
        <div key={column.id} className="screener-td td-actions text-right sticky-actions">
          <div className="actions-stacked-wrap">
            <button
              className="table-action-btn primary compact"
              onClick={(e) => {
                e.stopPropagation();
                onOpenChart(item.symbol, item.exchange);
              }}
              title={`Abrir gráfico de velas de ${item.symbol}`}
            >
              <CandlestickChart size={11} />
              <span>Gráfico</span>
            </button>

            <button
              className="table-action-btn compact"
              onClick={(e) => {
                e.stopPropagation();
                onAddToCompare(item.symbol, item.exchange);
              }}
              title={`Superponer ${item.symbol} en el Comparador`}
            >
              <Plus size={11} />
              <span>Comparar</span>
            </button>
          </div>
        </div>
      );

    default:
      return null;
  }
};
