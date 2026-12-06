import React from 'react';
import { Eye, EyeOff, Target, X } from 'lucide-react';
import { formatFundingPct, formatAprPct } from '../../../utils/formatters';
import type { InstrumentItem, CompareSeriesItem } from '../../../types';
import { type ScaleMode, getSeriesKey } from './types';

interface ComparatorLegendProps {
  seriesList: CompareSeriesItem[];
  hoveredLegendSymbol: string | null;
  onSetHoveredLegendSymbol: (sym: string | null) => void;
  focusedSymbol: string | null;
  onSetFocusedSymbol: (sym: string | null) => void;
  soloSymbol: string | null;
  onToggleSoloSymbol: (sym: string, ex?: string) => void;
  onToggleCompareVisibility: (sym: string, ex?: string) => void;
  onRemoveCompareSymbol: (sym: string, ex?: string) => void;
  bybitTickerMap: Map<string, any>;
  hoverTimestamp: number | null;
  hoverValues: Map<string, number>;
  scaleMode: ScaleMode;
  getIntervalsPerDay: (sym: string, ex?: string) => number;
  instrumentMap: Map<string, InstrumentItem>;
  soloIndicatorId: string | null;
}

export const ComparatorLegend: React.FC<ComparatorLegendProps> = ({
  seriesList,
  hoveredLegendSymbol,
  onSetHoveredLegendSymbol,
  focusedSymbol,
  onSetFocusedSymbol,
  soloSymbol,
  onToggleSoloSymbol,
  onToggleCompareVisibility,
  onRemoveCompareSymbol,
  bybitTickerMap,
  hoverTimestamp,
  hoverValues,
  scaleMode,
  getIntervalsPerDay,
  instrumentMap,
  soloIndicatorId,
}) => {
  return (
    <div className="compare-legend-chips">
        {seriesList.map((item) => {
          const itemKey = getSeriesKey(item);
          const isCanvasVisible = item.visible && !soloIndicatorId;
          const isHovered = hoveredLegendSymbol === itemKey || hoveredLegendSymbol === item.symbol;
          const isFocused = focusedSymbol === item.symbol;
          const isSolo = !soloIndicatorId && (soloSymbol === itemKey || soloSymbol === item.symbol);
        const ex = (item.exchange || '').toLowerCase();
        const isHL = ex === 'hyperliquid';
        const isBingX = ex === 'bingx';
        const isBinance = ex === 'binance';
        const exchangeClass = isHL ? 'hyperliquid' : isBinance ? 'binance' : isBingX ? 'bingx' : 'bybit';
        const exchangeLabel = isHL ? 'Hyperliquid' : isBinance ? 'Binance' : isBingX ? 'BingX' : 'Bybit';

        // Live WebSocket Ticker
        const bybitT = isBingX || isBinance || isHL ? undefined : bybitTickerMap.get(item.symbol);
        const liveRatePct = bybitT?.fundingRatePct ?? item.latestPct ?? 0;
        const liveApr = bybitT?.aprEstimate ?? item.latestApr ?? 0;

        // Use synchronized hover value if mouse is over chart (#2)
        const hasHover = hoverTimestamp !== null && (hoverValues.has(itemKey) || hoverValues.has(item.symbol));
        const displayRawValue = hasHover
          ? (hoverValues.get(itemKey) ?? hoverValues.get(item.symbol)!)
          : scaleMode === 'apr'
          ? liveApr
          : liveRatePct;

        const intervals = getIntervalsPerDay(item.symbol, item.exchange);
        const displayPct =
          scaleMode === 'apr'
            ? displayRawValue / (intervals * 365)
            : displayRawValue;
        const displayApr =
          scaleMode === 'apr'
            ? displayRawValue
            : displayRawValue * intervals * 365;

        return (
          <div
            key={itemKey}
            className={`compare-legend-card ${!isCanvasVisible ? 'dimmed' : ''} ${
              isHovered ? 'hovered' : ''
            } ${isFocused ? 'focused' : ''} ${isSolo ? 'soloed' : ''}`}
            style={{
              borderLeft: `3px solid ${isCanvasVisible ? item.color : 'var(--text-muted)'}`,
            }}
            onMouseEnter={() => onSetHoveredLegendSymbol(itemKey)}
            onMouseLeave={() => onSetHoveredLegendSymbol(null)}
            onClick={() => onSetFocusedSymbol(isFocused ? null : item.symbol)}
            onDoubleClick={() => onToggleSoloSymbol(item.symbol, item.exchange)}
            title={
              isSolo
                ? 'Modo Solo activo (Doble clic para restaurar)'
                : 'Clic para enfocar • Doble clic para Modo Solo'
            }
          >
            <div className="legend-sym-row">
              <div className="legend-sym-info">
                <button
                  className="legend-eye-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleCompareVisibility(item.symbol, item.exchange);
                  }}
                  title={item.visible ? 'Ocultar curva en el gráfico' : 'Mostrar curva en el gráfico'}
                >
                  {item.visible ? (
                    <Eye size={13} color={item.color} />
                  ) : (
                    <EyeOff size={13} color="var(--text-muted)" />
                  )}
                </button>
                {(() => {
                  const inst = instrumentMap.get(itemKey) || instrumentMap.get(item.symbol.toUpperCase());
                  const hasCleanDisplayName = Boolean(
                    inst?.display_name &&
                      (item.symbol.startsWith('NCSK') ||
                        item.symbol.startsWith('NC') ||
                        inst.display_name !== item.symbol)
                  );
                  const primarySym = hasCleanDisplayName && inst?.display_name ? inst.display_name : item.symbol;
                  const intervalHrs = inst?.funding_interval ? Math.round(inst.funding_interval / 60) : 8;

                  return (
                    <div className="flex flex-col min-w-0">
                      <div className="flex items-center min-w-0 gap-1">
                        <span
                          className="legend-sym-name"
                          style={{ color: item.visible ? 'var(--text-bright)' : 'var(--text-muted)' }}
                          title={primarySym}
                        >
                          {primarySym}
                        </span>
                        <span
                          className={`legend-exchange-badge ${exchangeClass}`}
                          title={`Exchange: ${exchangeLabel}`}
                        >
                          {exchangeLabel}
                        </span>
                        <span
                          className="legend-interval-badge"
                          title={`Liquidación de fondeo: cada ${intervalHrs} horas`}
                        >
                          {intervalHrs}h
                        </span>
                        {isFocused && (
                          <span className="focused-indicator-dot ml-0.5" style={{ backgroundColor: item.color }} />
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="legend-sym-actions">
                {/* Solo Button (Icon-only) */}
                <button
                  className={`legend-solo-btn ${isSolo ? 'active' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleSoloSymbol(item.symbol, item.exchange);
                  }}
                  title={
                    isSolo
                      ? 'Restaurar todas las curvas'
                      : `Aislar ${item.symbol} (Modo Solo)`
                  }
                >
                  <Target size={11} />
                </button>

                <button
                  className="legend-remove-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveCompareSymbol(item.symbol, item.exchange);
                  }}
                  title="Quitar de la comparativa"
                >
                  <X size={12} />
                </button>
              </div>
            </div>

            <div className="legend-stats-row">
              {scaleMode === 'nominal' ? (
                <>
                  <span
                    className="legend-pct"
                    style={{
                      color: !item.visible
                        ? 'var(--text-muted)'
                        : displayPct >= 0
                        ? 'var(--bull-green)'
                        : 'var(--bear-red)',
                    }}
                  >
                    {formatFundingPct(displayPct)}
                  </span>
                  <span className="legend-apr">
                    APR: {displayApr.toFixed(2)}%
                  </span>
                </>
              ) : (
                <>
                  <span
                    className="legend-pct"
                    style={{
                      color: !item.visible
                        ? 'var(--text-muted)'
                        : displayApr >= 0
                        ? 'var(--bull-green)'
                        : 'var(--bear-red)',
                    }}
                  >
                    {formatAprPct(displayApr)}
                  </span>
                  <span className="legend-apr">
                    8h: {formatFundingPct(displayPct)}
                  </span>
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
