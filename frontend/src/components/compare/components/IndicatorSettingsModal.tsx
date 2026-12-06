import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { CompareSeriesItem } from '../../../types';
import {
  getSeriesKey,
  type ActiveIndicatorConfig,
  type IndicatorLineStyle,
  type MeanRenderMode,
  type MeanWindowUnit,
  type SpreadDirection,
} from './types';
import { formatWindowLabel } from '../utils/comparatorIndicators';

interface IndicatorSettingsModalProps {
  indicator: ActiveIndicatorConfig;
  seriesList: CompareSeriesItem[];
  allIndicators: ActiveIndicatorConfig[];
  onClose: () => void;
  onSave: (updated: ActiveIndicatorConfig) => void;
}

const COLOR_PRESETS = [
  '#f59e0b',
  '#38bdf8',
  '#10b981',
  '#a855f7',
  '#ec4899',
  '#6366f1',
  '#eab308',
  '#94a3b8',
  '#ef4444',
  '#ffffff',
];

const WINDOW_PRESETS: { label: string; value: number; unit: MeanWindowUnit }[] = [
  { label: '7D', value: 7, unit: 'days' },
  { label: '30D', value: 30, unit: 'days' },
  { label: '3M', value: 3, unit: 'months' },
  { label: '6M', value: 6, unit: 'months' },
  { label: '1A', value: 1, unit: 'years' },
  { label: 'Histórico', value: 1, unit: 'all' },
];

export const IndicatorSettingsModal: React.FC<IndicatorSettingsModalProps> = ({
  indicator,
  seriesList,
  allIndicators,
  onClose,
  onSave,
}) => {
  const [tab, setTab] = useState<'inputs' | 'style'>('inputs');
  const [targetKey, setTargetKey] = useState<string>(
    indicator.targetKey || (seriesList[0] ? getSeriesKey(seriesList[0]) : '')
  );
  const [period, setPeriod] = useState<number>(indicator.period ?? 21);
  const [stdMult, setStdMult] = useState<number>(indicator.stdMult ?? 2);
  const [windowValue, setWindowValue] = useState<number>(indicator.windowValue ?? 30);
  const [windowUnit, setWindowUnit] = useState<MeanWindowUnit>(indicator.windowUnit || 'days');
  const [meanMode, setMeanMode] = useState<MeanRenderMode>(indicator.meanMode || 'fixed');
  const [spreadDirection, setSpreadDirection] = useState<SpreadDirection>(
    indicator.spreadDirection === 'b_minus_a' ? 'b_minus_a' : 'a_minus_b'
  );
  const [color, setColor] = useState<string>(indicator.color);
  const [lineStyle, setLineStyle] = useState<IndicatorLineStyle>(
    indicator.lineStyle || (indicator.kind === 'mean' || indicator.kind === 'bollinger' ? 'dashed' : 'solid')
  );
  const [lineWidth, setLineWidth] = useState<1 | 2 | 3 | 4>(
    indicator.lineWidth ||
      (indicator.kind === 'spread' || indicator.kind === 'sum' || indicator.kind === 'spread_cumulative'
        ? 3
        : 2)
  );

  // Filter out self and descendants to prevent circular dependencies
  const validSourceIndicators = useMemo(() => {
    const dependsOnSelf = (candidateId: string, visited = new Set<string>()): boolean => {
      if (candidateId === indicator.id) return true;
      if (visited.has(candidateId)) return false;
      visited.add(candidateId);
      const item = allIndicators.find((i) => i.id === candidateId);
      if (item?.targetKey?.startsWith('ind:')) {
        return dependsOnSelf(item.targetKey.slice(4), visited);
      }
      return false;
    };
    return allIndicators.filter((i) => !dependsOnSelf(i.id) && !i.kind.includes('cumulative'));
  }, [allIndicators, indicator.id]);

  const isSingleKind =
    indicator.kind === 'sma' ||
    indicator.kind === 'ema' ||
    indicator.kind === 'mean' ||
    indicator.kind === 'bollinger' ||
    indicator.kind === 'cumulative';
  const isSpreadKind = indicator.kind === 'spread' || indicator.kind === 'spread_cumulative';
  const hasPeriod = indicator.kind === 'sma' || indicator.kind === 'ema' || indicator.kind === 'bollinger';

  const getSourceShortName = (tKey: string): string => {
    if (tKey.startsWith('ind:')) {
      const indItem = allIndicators.find((i) => i.id === tKey.slice(4));
      return indItem ? indItem.label : tKey.slice(4);
    }
    const base = seriesList.find((s) => getSeriesKey(s) === tKey);
    if (!base) return tKey;
    return `${base.symbol.replace(/USDT|-USDT/gi, '')} ${(base.exchange || 'BYB').slice(0, 3).toUpperCase()}`;
  };

  const handleSave = () => {
    let nextLabel = indicator.label;
    if (indicator.kind === 'mean') {
      const winLabel = formatWindowLabel(windowValue, windowUnit);
      nextLabel = `Promedio (${winLabel}) • ${getSourceShortName(targetKey)}`;
    } else if (hasPeriod) {
      const prefix =
        indicator.kind === 'sma'
          ? `SMA (${period})`
          : indicator.kind === 'ema'
          ? `EMA (${period})`
          : `Bandas ±${stdMult}σ (${period})`;
      nextLabel = `${prefix} • ${getSourceShortName(targetKey)}`;
    } else if (indicator.kind === 'cumulative') {
      nextLabel = `Acumulado % • ${getSourceShortName(targetKey)}`;
    }

    onSave({
      ...indicator,
      label: nextLabel,
      targetKey: isSingleKind ? targetKey : indicator.targetKey,
      period: hasPeriod ? Math.max(2, Math.round(period || 2)) : indicator.period,
      stdMult: indicator.kind === 'bollinger' ? Math.max(0.5, Number(stdMult) || 2) : indicator.stdMult,
      windowValue:
        indicator.kind === 'mean' ? Math.max(1, Math.round(windowValue || 1)) : indicator.windowValue,
      windowUnit: indicator.kind === 'mean' ? windowUnit : indicator.windowUnit,
      meanMode: indicator.kind === 'mean' ? meanMode : indicator.meanMode,
      spreadDirection: isSpreadKind ? spreadDirection : indicator.spreadDirection,
      color,
      lineStyle,
      lineWidth,
    });
    onClose();
  };

  const pairLabels = useMemo(() => {
    const legA =
      (indicator.pairKeys?.[0] && seriesList.find((s) => getSeriesKey(s) === indicator.pairKeys?.[0])) ||
      seriesList[0];
    const legB =
      (indicator.pairKeys?.[1] && seriesList.find((s) => getSeriesKey(s) === indicator.pairKeys?.[1])) ||
      seriesList.find((s) => legA && getSeriesKey(s) !== getSeriesKey(legA)) ||
      seriesList[1];
    return {
      a: (legA?.exchange || 'BYBIT').toUpperCase(),
      b: (legB?.exchange || 'BINGX').toUpperCase(),
    };
  }, [indicator.pairKeys, seriesList]);

  return (
    <div className="tv-modal-backdrop" onClick={onClose}>
      <div className="tv-settings-modal" onClick={(e) => e.stopPropagation()}>
        <div className="tv-settings-header">
          <span className="tv-settings-title">{indicator.label}</span>
          <button type="button" className="tv-settings-close" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="tv-settings-tabs">
          <button
            type="button"
            className={`tv-settings-tab ${tab === 'inputs' ? 'active' : ''}`}
            onClick={() => setTab('inputs')}
          >
            Inputs
          </button>
          <button
            type="button"
            className={`tv-settings-tab ${tab === 'style' ? 'active' : ''}`}
            onClick={() => setTab('style')}
          >
            Estilo
          </button>
        </div>

        <div className="tv-settings-body">
          {tab === 'inputs' ? (
            <>
              {isSingleKind && (
                <div className="tv-form-row">
                  <label className="tv-form-label">Curva Origen (Source)</label>
                  <select
                    className="tv-form-control"
                    value={targetKey}
                    onChange={(e) => setTargetKey(e.target.value)}
                  >
                    <optgroup label="Curvas Base">
                      {seriesList.map((s) => {
                        const k = getSeriesKey(s);
                        return (
                          <option key={k} value={k}>
                            {s.symbol} ({(s.exchange || 'bybit').toUpperCase()})
                          </option>
                        );
                      })}
                    </optgroup>
                    {validSourceIndicators.length > 0 && (
                      <optgroup label="Indicadores Activos">
                        {validSourceIndicators.map((ind) => (
                          <option key={ind.id} value={`ind:${ind.id}`}>
                            ƒx {ind.label}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>
              )}

              {indicator.kind === 'mean' && (
                <>
                  <div className="tv-form-row">
                    <label className="tv-form-label">Presets de Ventana</label>
                    <div className="flex items-center gap-1 flex-wrap justify-end">
                      {WINDOW_PRESETS.map((preset) => {
                        const isActive =
                          windowUnit === preset.unit &&
                          (preset.unit === 'all' || windowValue === preset.value);
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            className={`indicator-period-pill ${isActive ? 'active' : ''}`}
                            onClick={() => {
                              setWindowValue(preset.value);
                              setWindowUnit(preset.unit);
                            }}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="tv-form-row">
                    <label className="tv-form-label">Ventana Personalizada</label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={1}
                        max={3650}
                        disabled={windowUnit === 'all'}
                        className="tv-form-control w-20 text-center"
                        value={windowValue}
                        onChange={(e) => setWindowValue(Math.max(1, Number(e.target.value) || 1))}
                      />
                      <select
                        className="tv-form-control"
                        value={windowUnit}
                        onChange={(e) => setWindowUnit(e.target.value as MeanWindowUnit)}
                      >
                        <option value="days">Días</option>
                        <option value="months">Meses</option>
                        <option value="years">Años</option>
                        <option value="all">Todo el Histórico</option>
                      </select>
                    </div>
                  </div>

                  <div className="tv-form-row">
                    <label className="tv-form-label">Tipo de Línea</label>
                    <div className="scale-mode-toggle">
                      <button
                        type="button"
                        className={`scale-toggle-btn ${meanMode === 'fixed' ? 'active' : ''}`}
                        onClick={() => setMeanMode('fixed')}
                        title="Recta horizontal fija dibujada solo en el tramo seleccionado"
                      >
                        Recta Fija
                      </button>
                      <button
                        type="button"
                        className={`scale-toggle-btn ${meanMode === 'rolling' ? 'active' : ''}`}
                        onClick={() => setMeanMode('rolling')}
                        title="Curva móvil temporal que evoluciona en cada punto"
                      >
                        Móvil (Rolling)
                      </button>
                    </div>
                  </div>
                </>
              )}

              {hasPeriod && (
                <div className="tv-form-row">
                  <label className="tv-form-label">Length / Período</label>
                  <input
                    type="number"
                    min={2}
                    max={500}
                    className="tv-form-control w-24 text-center"
                    value={period}
                    onChange={(e) => setPeriod(Math.max(2, Number(e.target.value) || 2))}
                  />
                </div>
              )}

              {indicator.kind === 'bollinger' && (
                <div className="tv-form-row">
                  <label className="tv-form-label">Desviación (±σ)</label>
                  <input
                    type="number"
                    step={0.5}
                    min={0.5}
                    max={5}
                    className="tv-form-control w-24 text-center"
                    value={stdMult}
                    onChange={(e) => setStdMult(Math.max(0.5, Number(e.target.value) || 2))}
                  />
                </div>
              )}

              {isSpreadKind && (
                <div className="tv-form-row">
                  <label className="tv-form-label">Resta Direccional</label>
                  <div className="scale-mode-toggle">
                    <button
                      type="button"
                      className={`scale-toggle-btn ${spreadDirection === 'a_minus_b' ? 'active' : ''}`}
                      onClick={() => setSpreadDirection('a_minus_b')}
                    >
                      {pairLabels.a} − {pairLabels.b}
                    </button>
                    <button
                      type="button"
                      className={`scale-toggle-btn ${spreadDirection === 'b_minus_a' ? 'active' : ''}`}
                      onClick={() => setSpreadDirection('b_minus_a')}
                    >
                      {pairLabels.b} − {pairLabels.a}
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="tv-form-row">
                <label className="tv-form-label">Color</label>
                <div className="flex items-center gap-1.5 flex-wrap justify-end">
                  {COLOR_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`tv-color-swatch ${color === c ? 'active' : ''}`}
                      style={{ backgroundColor: c }}
                      onClick={() => setColor(c)}
                    />
                  ))}
                  <input
                    type="color"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="w-6 h-6 bg-transparent border-0 cursor-pointer"
                    title="Color personalizado"
                  />
                </div>
              </div>

              <div className="tv-form-row">
                <label className="tv-form-label">Estilo de Línea</label>
                <div className="scale-mode-toggle">
                  {(
                    [
                      ['solid', 'Sólida'],
                      ['dashed', 'Discontinua'],
                      ['dotted', 'Punteada'],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      className={`scale-toggle-btn ${lineStyle === val ? 'active' : ''}`}
                      onClick={() => setLineStyle(val)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="tv-form-row">
                <label className="tv-form-label">Grosor</label>
                <div className="scale-mode-toggle">
                  {([1, 2, 3, 4] as const).map((w) => (
                    <button
                      key={w}
                      type="button"
                      className={`scale-toggle-btn ${lineWidth === w ? 'active' : ''}`}
                      onClick={() => setLineWidth(w)}
                    >
                      {w}px
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="tv-settings-footer">
          <button type="button" className="chip-btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="chip-btn active primary-btn" onClick={handleSave}>
            Aceptar
          </button>
        </div>
      </div>
    </div>
  );
};
