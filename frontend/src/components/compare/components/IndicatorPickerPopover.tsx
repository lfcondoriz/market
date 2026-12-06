import React, { useEffect, useRef, useState } from 'react';
import { Activity, Layers, Plus, Check, TrendingUp, BarChart2, Sigma, Percent } from 'lucide-react';
import type { CompareSeriesItem } from '../../../types';
import {
  getSeriesKey,
  type ActiveIndicatorConfig,
  type IndicatorKind,
  type MeanRenderMode,
  type MeanWindowUnit,
  type SpreadDirection,
} from './types';
import { formatWindowLabel, getDefaultIndicatorColor } from '../utils/comparatorIndicators';

interface IndicatorPickerPopoverProps {
  seriesList: CompareSeriesItem[];
  focusedSymbol: string | null;
  activeIndicators: ActiveIndicatorConfig[];
  onAddIndicator: (config: ActiveIndicatorConfig) => void;
  onRemoveIndicator: (id: string) => void;
  onSetSpreadDirection: (direction: SpreadDirection, pairKeys: [string, string]) => void;
}

const SINGLE_PERIOD_PRESETS = [7, 14, 21, 30, 50, 90];
const MEAN_WINDOW_PRESETS: { label: string; value: number; unit: MeanWindowUnit }[] = [
  { label: '7D', value: 7, unit: 'days' },
  { label: '30D', value: 30, unit: 'days' },
  { label: '3M', value: 3, unit: 'months' },
  { label: '1A', value: 1, unit: 'years' },
  { label: 'Histórico', value: 1, unit: 'all' },
];

function getDefaultSpreadPair(seriesList: CompareSeriesItem[]): [CompareSeriesItem, CompareSeriesItem] | null {
  if (seriesList.length < 2) return null;
  const bybitItem = seriesList.find((s) => (s.exchange || 'bybit').toLowerCase() === 'bybit');
  const legA = bybitItem || seriesList[0];
  const legB = seriesList.find((s) => getSeriesKey(s) !== getSeriesKey(legA)) || seriesList[1];
  return [legA, legB];
}

export const IndicatorPickerPopover: React.FC<IndicatorPickerPopoverProps> = ({
  seriesList,
  focusedSymbol,
  activeIndicators,
  onAddIndicator,
  onRemoveIndicator,
  onSetSpreadDirection,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState<number>(21);
  const [windowValue, setWindowValue] = useState<number>(30);
  const [windowUnit, setWindowUnit] = useState<MeanWindowUnit>('days');
  const [meanMode, setMeanMode] = useState<MeanRenderMode>('fixed');
  const [selectedTargetKey, setSelectedTargetKey] = useState<string>('');
  const [spreadDirection, setSpreadDirection] = useState<SpreadDirection>('a_minus_b');
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const existingSpread = activeIndicators.find(
      (i) => (i.kind === 'spread' || i.kind === 'spread_cumulative') && i.spreadDirection
    );
    if (existingSpread?.spreadDirection) {
      setSpreadDirection(existingSpread.spreadDirection === 'b_minus_a' ? 'b_minus_a' : 'a_minus_b');
    }
  }, [activeIndicators]);

  const selectableDerivedSources = activeIndicators.filter((i) => !i.kind.includes('cumulative'));

  useEffect(() => {
    if (seriesList.length === 0) {
      setSelectedTargetKey('');
      return;
    }
    if (selectedTargetKey.startsWith('ind:')) {
      const indId = selectedTargetKey.slice(4);
      if (selectableDerivedSources.some((i) => i.id === indId)) {
        return;
      }
    }
    const focusedMatch = focusedSymbol
      ? seriesList.find((s) => s.symbol.toUpperCase() === focusedSymbol.toUpperCase())
      : undefined;
    if (focusedMatch && !selectedTargetKey) {
      setSelectedTargetKey(getSeriesKey(focusedMatch));
    } else if (!seriesList.some((s) => getSeriesKey(s) === selectedTargetKey)) {
      setSelectedTargetKey(getSeriesKey(focusedMatch || seriesList[0]));
    }
  }, [seriesList, focusedSymbol, selectedTargetKey, selectableDerivedSources]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const derivedTarget = selectedTargetKey.startsWith('ind:')
    ? selectableDerivedSources.find((i) => i.id === selectedTargetKey.slice(4))
    : undefined;
  const effectiveBaseTarget =
    seriesList.find((s) => getSeriesKey(s) === selectedTargetKey) || seriesList[0];
  const targetKey = derivedTarget
    ? `ind:${derivedTarget.id}`
    : effectiveBaseTarget
    ? getSeriesKey(effectiveBaseTarget)
    : '';
  const targetShort = derivedTarget
    ? derivedTarget.label
    : effectiveBaseTarget
    ? `${effectiveBaseTarget.symbol.replace(/USDT|-USDT/gi, '')} ${(effectiveBaseTarget.exchange || 'BYB').slice(0, 3).toUpperCase()}`
    : '';

  const hasMulti = seriesList.length >= 2;
  const activeCount = activeIndicators.filter((i) => i.visible).length;

  const isPresent = (id: string) => activeIndicators.some((i) => i.id === id);

  const handleToggleOrAdd = (kind: IndicatorKind) => {
    if (!targetKey) return;

    if (kind === 'sma' || kind === 'ema' || kind === 'bollinger') {
      const id = `${kind}_${period}_${targetKey}`;
      if (isPresent(id)) {
        onRemoveIndicator(id);
        return;
      }
      const labelPrefix =
        kind === 'sma' ? `SMA (${period})` : kind === 'ema' ? `EMA (${period})` : `Bandas ±2σ (${period})`;
      onAddIndicator({
        id,
        kind,
        label: `${labelPrefix} • ${targetShort}`,
        targetKey,
        period,
        stdMult: kind === 'bollinger' ? 2 : undefined,
        color: getDefaultIndicatorColor(kind),
        visible: true,
      });
      return;
    }

    if (kind === 'mean') {
      const safeVal = windowUnit === 'all' ? 1 : Math.max(1, Math.round(windowValue || 1));
      const id = `mean_${windowUnit}_${safeVal}_${meanMode}_${targetKey}`;
      if (isPresent(id)) {
        onRemoveIndicator(id);
        return;
      }
      const winLabel = formatWindowLabel(safeVal, windowUnit);
      onAddIndicator({
        id,
        kind: 'mean',
        label: `Promedio (${winLabel}) • ${targetShort}`,
        targetKey,
        windowValue: safeVal,
        windowUnit,
        meanMode,
        lineStyle: meanMode === 'fixed' ? 'dashed' : 'solid',
        color: getDefaultIndicatorColor('mean'),
        visible: true,
      });
      return;
    }

    if (kind === 'cumulative') {
      const id = `${kind}_${targetKey}`;
      if (isPresent(id)) {
        onRemoveIndicator(id);
        return;
      }
      onAddIndicator({
        id,
        kind,
        label: `Acumulado % • ${targetShort}`,
        targetKey,
        color: getDefaultIndicatorColor(kind),
        visible: true,
      });
      return;
    }

    // Multi-exchange indicators
    if (!hasMulti) return;
    const id = kind;
    if (isPresent(id)) {
      onRemoveIndicator(id);
      return;
    }
    const defaultPair = getDefaultSpreadPair(seriesList);
    const pairKeys: [string, string] | undefined = defaultPair
      ? [getSeriesKey(defaultPair[0]), getSeriesKey(defaultPair[1])]
      : undefined;
    const multiLabels: Record<'spread' | 'spread_cumulative' | 'sum' | 'average', string> = {
      spread: 'Spread Arbitraje',
      spread_cumulative: 'Carry Acumulado Spread',
      sum: 'Curva Suma (A + B)',
      average: 'Promedio Cesta',
    };
    onAddIndicator({
      id,
      kind,
      label: multiLabels[kind as keyof typeof multiLabels] || kind,
      pairKeys: kind === 'spread' || kind === 'spread_cumulative' ? pairKeys : undefined,
      spreadDirection:
        kind === 'spread' || kind === 'spread_cumulative' ? spreadDirection : undefined,
      color: getDefaultIndicatorColor(kind),
      visible: true,
    });
  };

  const q = search.trim().toLowerCase();
  const singleItems: {
    kind: IndicatorKind;
    title: string;
    desc: string;
    icon: React.ReactNode;
    id: string;
  }[] = [
    {
      kind: 'sma',
      title: `SMA (${period}) — Media Móvil Simple`,
      desc: 'Suaviza ciclos de funding para ver la tendencia real',
      icon: <TrendingUp size={13} className="text-sky-400" />,
      id: `sma_${period}_${targetKey}`,
    },
    {
      kind: 'ema',
      title: `EMA (${period}) — Media Móvil Exponencial`,
      desc: 'Reacciona más rápido a cambios recientes de tasa',
      icon: <Activity size={13} className="text-purple-400" />,
      id: `ema_${period}_${targetKey}`,
    },
    {
      kind: 'mean',
      title: `Promedio (${formatWindowLabel(windowValue, windowUnit)}) — ${meanMode === 'fixed' ? 'Recta Fija' : 'Móvil'}`,
      desc: `Promedio en ${targetShort} (días, meses, años o histórico)`,
      icon: <BarChart2 size={13} className="text-slate-400" />,
      id: `mean_${windowUnit}_${windowUnit === 'all' ? 1 : Math.max(1, Math.round(windowValue || 1))}_${meanMode}_${targetKey}`,
    },
    {
      kind: 'bollinger',
      title: `Bandas ±2σ (${period})`,
      desc: 'Detecta spikes estadísticos de reversión a la media',
      icon: <Layers size={13} className="text-indigo-400" />,
      id: `bollinger_${period}_${targetKey}`,
    },
    {
      kind: 'cumulative',
      title: 'Funding Acumulado (%) • Eje Izq.',
      desc: 'Suma acumulada % de mantener una sola pata en el tiempo',
      icon: <Percent size={13} className="text-green-400" />,
      id: `cumulative_${targetKey}`,
    },
  ];

  const multiItems: {
    kind: IndicatorKind;
    title: string;
    desc: string;
    icon: React.ReactNode;
    id: string;
  }[] = [
    {
      kind: 'spread',
      title: 'Spread Arbitraje (Short − Long)',
      desc: 'Diferencial neto de funding fee entre ambos exchanges',
      icon: <Activity size={13} className="text-amber-400" />,
      id: 'spread',
    },
    {
      kind: 'spread_cumulative',
      title: 'Carry Acumulado Spread (%) • Eje Izq.',
      desc: 'Ganancia acumulada % manteniendo Short/Long día tras día',
      icon: <Percent size={13} className="text-emerald-400" />,
      id: 'spread_cumulative',
    },
    {
      kind: 'sum',
      title: 'Curva Suma (A + B)',
      desc: 'Suma aritmética punto a punto de las curvas activas',
      icon: <Sigma size={13} className="text-pink-400" />,
      id: 'sum',
    },
    {
      kind: 'average',
      title: 'Promedio Cesta (AVG)',
      desc: 'Media aritmética entre los activos superpuestos',
      icon: <Layers size={13} className="text-yellow-400" />,
      id: 'average',
    },
  ];

  const filteredSingle = singleItems.filter(
    (it) => !q || it.title.toLowerCase().includes(q) || it.desc.toLowerCase().includes(q)
  );
  const filteredMulti = multiItems.filter(
    (it) => !q || it.title.toLowerCase().includes(q) || it.desc.toLowerCase().includes(q)
  );

  return (
    <div className="picker-wrapper relative" ref={popoverRef}>
      <button
        type="button"
        className={`chip-btn ${activeIndicators.length > 0 ? 'active' : ''}`}
        onClick={() => setIsOpen((prev) => !prev)}
        title="Agregar indicadores técnicos o curvas de arbitraje estilo TradingView"
        style={
          activeIndicators.length > 0
            ? {
                borderColor: 'rgba(245, 158, 11, 0.55)',
                color: '#fbbf24',
                backgroundColor: 'rgba(245, 158, 11, 0.12)',
              }
            : undefined
        }
      >
        <span style={{ fontFamily: 'serif', fontStyle: 'italic', fontWeight: 700, fontSize: '12px' }}>
          ƒx
        </span>
        <span>
          Indicadores{activeCount > 0 ? ` (${activeCount})` : activeIndicators.length > 0 ? ` (${activeIndicators.length})` : ''}
        </span>
      </button>

      {isOpen && (
        <div className="indicator-popover">
          <div className="indicator-popover-header">
            <span className="text-[11px] font-bold uppercase tracking-wider text-gray-200">
              Indicadores y Curvas
            </span>
            <span className="text-[10px] text-gray-400">Estilo TradingView</span>
          </div>

          <input
            type="text"
            className="picker-search-input"
            placeholder="Buscar (SMA, EMA, Spread, Suma, Acumulado)..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
          />

          {/* Target Curve & Period / Window Config Bar */}
          {seriesList.length > 0 && (
            <div className="indicator-config-bar">
              {(seriesList.length > 1 || selectableDerivedSources.length > 0) && (
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-gray-400 shrink-0">Sobre:</span>
                  <select
                    className="indicator-select"
                    value={targetKey}
                    onChange={(e) => setSelectedTargetKey(e.target.value)}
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
                    {selectableDerivedSources.length > 0 && (
                      <optgroup label="Indicadores Activos">
                        {selectableDerivedSources.map((ind) => (
                          <option key={ind.id} value={`ind:${ind.id}`}>
                            ƒx {ind.label}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>
              )}

              <div className="flex items-center gap-1 flex-wrap">
                <span className="text-[10px] text-gray-400 mr-0.5">Período:</span>
                {SINGLE_PERIOD_PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`indicator-period-pill ${period === p ? 'active' : ''}`}
                    onClick={() => setPeriod(p)}
                  >
                    {p}
                  </button>
                ))}
              </div>

              <div className="flex flex-col gap-1 pt-1 border-t border-white/5">
                <div className="flex items-center gap-1 flex-wrap">
                  <span className="text-[10px] text-gray-400 mr-0.5">Promedio:</span>
                  {MEAN_WINDOW_PRESETS.map((pr) => {
                    const active =
                      windowUnit === pr.unit && (pr.unit === 'all' || windowValue === pr.value);
                    return (
                      <button
                        key={pr.label}
                        type="button"
                        className={`indicator-period-pill ${active ? 'active' : ''}`}
                        onClick={() => {
                          setWindowValue(pr.value);
                          setWindowUnit(pr.unit);
                        }}
                      >
                        {pr.label}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    disabled={windowUnit === 'all'}
                    className="indicator-select w-14 text-center"
                    value={windowValue}
                    onChange={(e) => setWindowValue(Math.max(1, Number(e.target.value) || 1))}
                  />
                  <select
                    className="indicator-select"
                    value={windowUnit}
                    onChange={(e) => setWindowUnit(e.target.value as MeanWindowUnit)}
                  >
                    <option value="days">Días</option>
                    <option value="months">Meses</option>
                    <option value="years">Años</option>
                    <option value="all">Todo Histórico</option>
                  </select>
                  <button
                    type="button"
                    className="indicator-period-pill active ml-auto"
                    onClick={() => setMeanMode((m) => (m === 'fixed' ? 'rolling' : 'fixed'))}
                    title="Alternar entre Recta Fija (tramo elegido) y Promedio Móvil (Rolling)"
                  >
                    {meanMode === 'fixed' ? 'Recta Fija' : 'Móvil'}
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="indicator-popover-list">
            {/* Multi-Exchange Section */}
            {filteredMulti.length > 0 && (
              <div className="indicator-section">
                <div className="indicator-section-title">
                  <span>Estrategia Multi-Exchange ({seriesList.length} curvas)</span>
                  {!hasMulti && (
                    <span className="text-[9px] text-amber-400/90 normal-case font-normal">
                      Agrega 2+ activos
                    </span>
                  )}
                </div>
                {hasMulti && (() => {
                  const defaultPair = getDefaultSpreadPair(seriesList);
                  if (!defaultPair) return null;
                  const [legA, legB] = defaultPair;
                  const pairKeys: [string, string] = [getSeriesKey(legA), getSeriesKey(legB)];
                  const labelA = (legA.exchange || 'bybit').toUpperCase();
                  const labelB = (legB.exchange || 'bingx').toUpperCase();
                  return (
                    <div className="flex items-center gap-1.5 px-0.5 pb-1">
                      <span className="text-[10px] text-gray-400 shrink-0">Resta:</span>
                      <button
                        type="button"
                        className={`indicator-period-pill flex-1 text-center ${
                          spreadDirection === 'a_minus_b' ? 'active' : ''
                        }`}
                        onClick={() => {
                          setSpreadDirection('a_minus_b');
                          onSetSpreadDirection('a_minus_b', pairKeys);
                        }}
                        title={`Short ${labelA} − Long ${labelB}`}
                      >
                        {labelA} − {labelB}
                      </button>
                      <button
                        type="button"
                        className={`indicator-period-pill flex-1 text-center ${
                          spreadDirection === 'b_minus_a' ? 'active' : ''
                        }`}
                        onClick={() => {
                          setSpreadDirection('b_minus_a');
                          onSetSpreadDirection('b_minus_a', pairKeys);
                        }}
                        title={`Short ${labelB} − Long ${labelA}`}
                      >
                        {labelB} − {labelA}
                      </button>
                    </div>
                  );
                })()}
                {filteredMulti.map((it) => {
                  const added = isPresent(it.id);
                  return (
                    <button
                      key={it.id}
                      type="button"
                      disabled={!hasMulti}
                      className={`indicator-option-row ${added ? 'added' : ''} ${
                        !hasMulti ? 'disabled' : ''
                      }`}
                      onClick={() => handleToggleOrAdd(it.kind)}
                    >
                      <div className="indicator-option-icon">{it.icon}</div>
                      <div className="indicator-option-text">
                        <span className="indicator-option-title">{it.title}</span>
                        <span className="indicator-option-desc">{it.desc}</span>
                      </div>
                      <div className="indicator-option-action">
                        {added ? (
                          <Check size={13} className="text-emerald-400" />
                        ) : (
                          <Plus size={13} className="text-gray-400" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Single-Curve Section */}
            {filteredSingle.length > 0 && (
              <div className="indicator-section">
                <div className="indicator-section-title">
                  <span>Análisis Individual (1+ curva)</span>
                </div>
                {filteredSingle.map((it) => {
                  const added = isPresent(it.id);
                  return (
                    <button
                      key={it.id}
                      type="button"
                      disabled={seriesList.length === 0}
                      className={`indicator-option-row ${added ? 'added' : ''}`}
                      onClick={() => handleToggleOrAdd(it.kind)}
                    >
                      <div className="indicator-option-icon">{it.icon}</div>
                      <div className="indicator-option-text">
                        <span className="indicator-option-title">{it.title}</span>
                        <span className="indicator-option-desc">{it.desc}</span>
                      </div>
                      <div className="indicator-option-action">
                        {added ? (
                          <Check size={13} className="text-emerald-400" />
                        ) : (
                          <Plus size={13} className="text-gray-400" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
