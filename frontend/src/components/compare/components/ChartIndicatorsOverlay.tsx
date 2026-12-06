import React from 'react';
import { ArrowLeftRight, Eye, EyeOff, Settings, Target, Trash2 } from 'lucide-react';
import { formatAprPct, formatFundingPct } from '../../../utils/formatters';
import type { ComputedIndicatorSeries, ScaleMode } from './types';

interface ChartIndicatorsOverlayProps {
  computedIndicators: ComputedIndicatorSeries[];
  soloIndicatorId: string | null;
  hoveredIndicatorId: string | null;
  hoverTimestamp: number | null;
  hoverValues: Map<string, number>;
  scaleMode: ScaleMode;
  onSetHoveredIndicatorId: (id: string | null) => void;
  onToggleIndicatorVisibility: (id: string) => void;
  onToggleSoloIndicator: (id: string) => void;
  onOpenSettings: (id: string) => void;
  onCycleSpreadDirection: (id: string) => void;
  onRemoveIndicator: (id: string) => void;
}

export const ChartIndicatorsOverlay: React.FC<ChartIndicatorsOverlayProps> = ({
  computedIndicators,
  soloIndicatorId,
  hoveredIndicatorId,
  hoverTimestamp,
  hoverValues,
  scaleMode,
  onSetHoveredIndicatorId,
  onToggleIndicatorVisibility,
  onToggleSoloIndicator,
  onOpenSettings,
  onCycleSpreadDirection,
  onRemoveIndicator,
}) => {
  if (computedIndicators.length === 0) return null;

  return (
    <div className="chart-indicators-overlay">
      {computedIndicators.map((ind) => {
        const { config } = ind;
        const isSolo = soloIndicatorId === config.id;
        const isDimmed =
          !config.visible || (Boolean(soloIndicatorId) && soloIndicatorId !== config.id);
        const isHovered = hoveredIndicatorId === config.id;
        const hoverKey = `ind_${config.id}`;
        const hasHover = hoverTimestamp !== null && hoverValues.has(hoverKey);
        const rawVal = hasHover ? hoverValues.get(hoverKey)! : ind.latestVal;

        let formattedVal = '';
        let formattedSecondary = '';
        if (ind.isCumulative) {
          formattedVal = `${rawVal >= 0 ? '+' : ''}${rawVal.toFixed(3)}%`;
          formattedSecondary = 'Acum.';
        } else if (scaleMode === 'apr') {
          formattedVal = formatAprPct(rawVal);
        } else {
          formattedVal = formatFundingPct(rawVal);
        }

        const isSpread = config.kind === 'spread' || config.kind === 'spread_cumulative';

        return (
          <div
            key={config.id}
            className={`tv-indicator-row ${isDimmed ? 'dimmed' : ''} ${
              isHovered ? 'hovered' : ''
            } ${isSolo ? 'soloed' : ''}`}
            onMouseEnter={() => onSetHoveredIndicatorId(config.id)}
            onMouseLeave={() => onSetHoveredIndicatorId(null)}
            onDoubleClick={() => onToggleSoloIndicator(config.id)}
            title="Doble clic para Solo • Usa 👁 / 🎯 / ⚙ / 🗑"
          >
            <span
              className="tv-indicator-dot"
              style={{ backgroundColor: isDimmed ? 'var(--text-muted)' : config.color }}
            />

            <span className="tv-indicator-title">{config.label}</span>

            {ind.subtitle && (
              <span className="tv-indicator-params">{ind.subtitle}</span>
            )}

            <span
              className="tv-indicator-val"
              style={{
                color: isDimmed
                  ? 'var(--text-muted)'
                  : rawVal >= 0
                  ? 'var(--bull-green)'
                  : 'var(--bear-red)',
              }}
            >
              {formattedVal}
              {formattedSecondary ? ` ${formattedSecondary}` : ''}
            </span>

            <div className="tv-indicator-actions">
              <button
                type="button"
                className="tv-ind-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleIndicatorVisibility(config.id);
                }}
                title={config.visible ? 'Ocultar curva' : 'Mostrar curva'}
              >
                {config.visible ? <Eye size={12} /> : <EyeOff size={12} />}
              </button>

              <button
                type="button"
                className={`tv-ind-btn ${isSolo ? 'solo-active' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleSoloIndicator(config.id);
                }}
                title={isSolo ? 'Restaurar todas las curvas' : `Ver SOLO ${config.label}`}
              >
                <Target size={11} />
              </button>

              <button
                type="button"
                className="tv-ind-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenSettings(config.id);
                }}
                title="Configuración (Source, Ventana, Estilo)"
              >
                <Settings size={11} />
              </button>

              {isSpread && (
                <button
                  type="button"
                  className="tv-ind-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCycleSpreadDirection(config.id);
                  }}
                  title="Invertir resta (Short A − Long B ⇄ Short B − Long A)"
                >
                  <ArrowLeftRight size={11} />
                </button>
              )}

              <button
                type="button"
                className="tv-ind-btn danger"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveIndicator(config.id);
                }}
                title="Eliminar indicador"
              >
                <Trash2 size={11} />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};
