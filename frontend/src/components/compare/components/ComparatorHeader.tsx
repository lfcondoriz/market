import React from 'react';
import {
  LineChart,
  Calendar,
  Layers,
  Trash2,
  CheckSquare,
  Square,
  Sparkles,
  Clock,
  Target,
  Zap,
  Radio,
  RotateCcw,
  Plus,
} from 'lucide-react';
import { formatDateTime } from '../../../utils/formatters';
import type { InstrumentItem } from '../../../types';
import {
  type ScaleMode,
  type TimeRangePreset,
  type ArbitragePairInfo,
  type SpreadInfo,
  type CombinedSeriesData,
  TIME_RANGES,
} from './types';

interface ComparatorHeaderProps {
  compareItemsCount: number;
  firstSymbol?: string;
  previousComparisonCount?: number;
  onRestorePreviousComparison: () => void;
  isConnected: boolean;
  countdown: string;
  arbitragePair: ArbitragePairInfo | null;
  spreadInfo: SpreadInfo | null;
  showCombinedCurve: boolean;
  combinedSeriesData: CombinedSeriesData | null;
  soloSymbol: string | null;
  onToggleSoloSymbol: (sym: string) => void;
  hoverTimestamp: number | null;
  chartTimezone: 'UTC' | 'ARG';
  focusedSymbol: string | null;
  activeRange: TimeRangePreset;
  onApplyTimeRange: (range: TimeRangePreset) => void;
  scaleMode: ScaleMode;
  onSetScaleMode: (mode: ScaleMode) => void;
  onToggleChartTimezone: () => void;
  allVisible: boolean;
  onToggleAllVisibility: (vis: boolean) => void;
  showWeekendDots: boolean;
  onToggleWeekendDots: () => void;
  onToggleCombinedCurve: () => void;
  visibleSeriesCount: number;
  isPickerOpen: boolean;
  onSetIsPickerOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  searchPicker: string;
  onSetSearchPicker: (search: string) => void;
  availableInstruments: InstrumentItem[];
  onAddCompareSymbol: (sym: string, ex?: string) => void;
  onClearCompare: () => void;
}

export const ComparatorHeader: React.FC<ComparatorHeaderProps> = ({
  compareItemsCount,
  firstSymbol,
  previousComparisonCount,
  onRestorePreviousComparison,
  isConnected,
  countdown,
  arbitragePair,
  spreadInfo,
  showCombinedCurve,
  combinedSeriesData,
  soloSymbol,
  onToggleSoloSymbol,
  hoverTimestamp,
  chartTimezone,
  focusedSymbol,
  activeRange,
  onApplyTimeRange,
  scaleMode,
  onSetScaleMode,
  onToggleChartTimezone,
  allVisible,
  onToggleAllVisibility,
  showWeekendDots,
  onToggleWeekendDots,
  onToggleCombinedCurve,
  visibleSeriesCount,
  isPickerOpen,
  onSetIsPickerOpen,
  searchPicker,
  onSetSearchPicker,
  availableInstruments,
  onAddCompareSymbol,
  onClearCompare,
}) => {
  return (
    <div className="compare-title-row">
      <div className="compare-title">
        <LineChart size={16} color="var(--accent-blue)" />
        <span>
          {compareItemsCount === 1
            ? `Funding Rate (${firstSymbol || ''})`
            : `Comparativa de Funding (${compareItemsCount} activos superpuestos)`}
        </span>

        {compareItemsCount === 1 && (
          <span className="text-[11px] text-gray-400 font-normal px-2 py-0.5 rounded bg-white/5 border border-white/10 hidden md:inline-flex items-center gap-1.5">
            <span>Modo individual</span>
            <span className="text-gray-500">•</span>
            <span className="text-sky-400/90">Arrastra o pulsa '+' para superponer</span>
          </span>
        )}

        {Boolean(previousComparisonCount && previousComparisonCount > 1 && compareItemsCount === 1) && (
          <button
            className="chip-btn restore-btn"
            onClick={onRestorePreviousComparison}
            title={`Restaurar la comparativa previa de ${previousComparisonCount} activos`}
            style={{
              borderColor: 'rgba(56, 189, 248, 0.4)',
              backgroundColor: 'rgba(56, 189, 248, 0.1)',
              color: '#38bdf8',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '3px 8px',
              fontSize: '11px',
            }}
          >
            <RotateCcw size={12} />
            <span>Restaurar Comparativa ({previousComparisonCount})</span>
          </button>
        )}

        {/* Live WebSocket Status Pill */}
        {isConnected && (
          <span className="live-status-pill" title="Stream multi-activo Bybit WebSocket activo">
            <span className="live-dot" />
            <span>EN VIVO</span>
          </span>
        )}

        {/* Live Funding Countdown */}
        {countdown !== '--:--:--' && (
          <span className="live-funding-chip" title="Tiempo restante para el próximo ciclo de Funding">
            <Radio size={11} className="pulse-icon" />
            <span>Próximo Funding: {countdown}</span>
          </span>
        )}

        {/* Live Arbitrage Spread Indicator */}
        {arbitragePair ? (
          <span
            className="live-spread-badge cursor-help"
            title={`Arbitraje Delta-Neutral ${arbitragePair.base}: Short en ${arbitragePair.higherExchange} (${arbitragePair.higherExchange === 'Bybit' ? arbitragePair.bybitApr.toFixed(2) : arbitragePair.bingxApr.toFixed(2)}% APR) + Long en ${arbitragePair.lowerExchange} (${arbitragePair.lowerExchange === 'Bybit' ? arbitragePair.bybitApr.toFixed(2) : arbitragePair.bingxApr.toFixed(2)}% APR)`}
          >
            <Zap size={11} />
            <span>
              Arbitraje {arbitragePair.base}: Spread +{arbitragePair.spreadApr.toFixed(2)}% APR
            </span>
          </span>
        ) : spreadInfo ? (
          <span
            className="live-spread-badge"
            title={`Diferencial máximo entre activos seleccionados (${spreadInfo.highestSymbol} vs ${spreadInfo.lowestSymbol})`}
          >
            <Zap size={11} />
            <span>
              Spread Máx: +{spreadInfo.spreadApr.toFixed(2)}% APR ({spreadInfo.highestSymbol} /{' '}
              {spreadInfo.lowestSymbol})
            </span>
          </span>
        ) : null}

        {/* Combined Basket Indicator (#2) */}
        {showCombinedCurve && combinedSeriesData && (
          <span
            className="live-spread-badge"
            title={`Curva Combinada Promedio calculada sobre ${visibleSeriesCount} activos de la comparativa`}
            style={{
              borderColor: 'rgba(245, 158, 11, 0.4)',
              color: '#f59e0b',
              backgroundColor: 'rgba(245, 158, 11, 0.12)',
            }}
          >
            <Layers size={11} />
            <span>
              Promedio Cesta:{' '}
              {scaleMode === 'apr'
                ? `${combinedSeriesData.latestVal.toFixed(2)}% APR`
                : `${combinedSeriesData.latestVal.toFixed(4)}%`}
            </span>
          </span>
        )}

        {/* Solo Mode Banner Indicator (#5) */}
        {soloSymbol ? (
          <button
            className="solo-active-badge"
            onClick={() => onToggleSoloSymbol(soloSymbol)}
            title="Modo Solo activo. Clic para restaurar todas las curvas"
          >
            <Target size={11} />
            <span>Modo Solo: {soloSymbol.replace(/^(bybit|bingx)_/i, '')} (Restaurar)</span>
          </button>
        ) : hoverTimestamp ? (
          <span className="hover-time-badge">
            <Clock size={11} />
            <span>{formatDateTime(hoverTimestamp, chartTimezone)}</span>
          </span>
        ) : (
          compareItemsCount > 1 &&
          focusedSymbol && (
            <span className="focused-symbol-badge">
              <Sparkles size={11} />
              <span>Enfocado: {focusedSymbol}</span>
            </span>
          )
        )}
      </div>

      <div className="compare-actions">
        {/* Quick Time Range Presets (#4) */}
        <div className="range-preset-group">
          {TIME_RANGES.map((range) => (
            <button
              key={range.id}
              className={`range-btn ${activeRange === range.id ? 'active' : ''}`}
              onClick={() => onApplyTimeRange(range.id)}
              title={`Ver histórico de ${range.label}`}
            >
              {range.label}
            </button>
          ))}
        </div>

        <div className="topbar-divider" />

        {/* Scale Mode Selector: % Nominal vs % APR (#6) */}
        <div className="scale-mode-toggle">
          <button
            className={`scale-toggle-btn ${scaleMode === 'nominal' ? 'active' : ''}`}
            onClick={() => onSetScaleMode('nominal')}
            title="Mostrar tasa nominal por intervalo de liquidación (ej. +0.0100%)"
          >
            % Nominal
          </button>
          <button
            className={`scale-toggle-btn ${scaleMode === 'apr' ? 'active' : ''}`}
            onClick={() => onSetScaleMode('apr')}
            title="Mostrar tasa anualizada estimada APR (ej. +10.95% APR)"
          >
            % APR Anual
          </button>
        </div>

        {/* Timezone Switcher: UTC vs ARG (UTC-3) */}
        <button
          className={`scale-toggle-btn ${chartTimezone === 'ARG' ? 'active' : ''}`}
          onClick={onToggleChartTimezone}
          title={
            chartTimezone === 'ARG'
              ? 'Hora Argentina (UTC-3). Clic para cambiar a UTC'
              : 'Hora UTC. Clic para cambiar a Argentina (UTC-3)'
          }
          style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 8px' }}
        >
          <span>{chartTimezone === 'ARG' ? '🇦🇷 ART' : '🌐 UTC'}</span>
        </button>

        <div className="topbar-divider" />

        {/* Mass visibility toggle */}
        <button
          className="chip-btn"
          onClick={() => onToggleAllVisibility(!allVisible)}
          title={allVisible ? 'Ocultar todas las líneas' : 'Mostrar todas las líneas'}
        >
          {allVisible ? <Square size={13} /> : <CheckSquare size={13} />}
          <span>{allVisible ? 'Ocultar' : 'Mostrar Todo'}</span>
        </button>

        {/* Toggle Weekend Dot Markers */}
        <button
          className={`chip-btn ${showWeekendDots ? 'active' : ''}`}
          onClick={onToggleWeekendDots}
          title="Resaltar registros de fin de semana con puntos del color de cada curva (Sábado y Domingo)"
        >
          <Calendar size={13} />
          <span>Fines de Semana (●)</span>
        </button>

        {/* Toggle Combined / Basket Average Curve (#2) */}
        {compareItemsCount > 1 && (
          <button
            className={`chip-btn ${showCombinedCurve ? 'active' : ''}`}
            onClick={onToggleCombinedCurve}
            title="Superponer la Curva Combinada (promedio aritmético de las curvas de la cesta)"
            style={
              showCombinedCurve
                ? {
                    borderColor: '#f59e0b',
                    color: '#f59e0b',
                    backgroundColor: 'rgba(245, 158, 11, 0.15)',
                  }
                : {}
            }
          >
            <Layers size={13} />
            <span>
              Curva Combinada
              {showCombinedCurve && combinedSeriesData
                ? ` (${scaleMode === 'apr' ? combinedSeriesData.latestVal.toFixed(2) + '% APR' : combinedSeriesData.latestVal.toFixed(4) + '%'})`
                : ''}
            </span>
          </button>
        )}

        {/* Add symbol picker trigger */}
        <div className="picker-wrapper">
          <button
            className="chip-btn active"
            onClick={() => onSetIsPickerOpen((prev) => !prev)}
            title="Agregar activo a la comparación"
          >
            <Plus size={14} />
            <span>Agregar Activo</span>
          </button>

          {isPickerOpen && (
            <div className="picker-dropdown">
              <input
                type="text"
                className="picker-search-input"
                placeholder="Buscar activo (ej. BTC, ARKK, AAL)..."
                value={searchPicker}
                onChange={(e) => onSetSearchPicker(e.target.value)}
                autoFocus
              />
              <div className="picker-list">
                {availableInstruments.length === 0 ? (
                  <div className="picker-empty">No se encontraron activos</div>
                ) : (
                  availableInstruments.map((inst) => {
                    const ex = (inst.exchange || '').toLowerCase();
                    const isHl = ex === 'hyperliquid';
                    const isBinance = ex === 'binance';
                    const isBx = ex === 'bingx' || inst.symbol.includes('-');
                    const hasCleanDisplayName = Boolean(
                      inst.display_name &&
                        (inst.symbol.startsWith('NCSK') ||
                          inst.symbol.startsWith('NC') ||
                          inst.display_name !== inst.symbol)
                    );
                    const primarySym = hasCleanDisplayName ? inst.display_name : inst.symbol;

                    return (
                      <div
                        key={`${inst.exchange || 'x'}_${inst.symbol}`}
                        className="picker-item"
                        onClick={() => {
                          onAddCompareSymbol(inst.symbol, inst.exchange);
                          onSetIsPickerOpen(false);
                          onSetSearchPicker('');
                        }}
                      >
                        <div className="flex flex-col min-w-0">
                          <span className="picker-item-sym">{primarySym}</span>
                        </div>
                        <span
                          className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider ${
                            isHl
                              ? 'bg-[#00f59b]/15 text-[#00f59b] border border-[#00f59b]/30'
                              : isBinance
                              ? 'bg-[#F0B90B]/15 text-[#F0B90B] border border-[#F0B90B]/30'
                              : isBx
                              ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30'
                              : 'bg-yellow-500/15 text-yellow-400 border border-yellow-500/30'
                          }`}
                        >
                          {isHl ? 'Hyperliquid' : isBinance ? 'Binance' : isBx ? 'BingX' : 'Bybit'}
                        </span>
                        {inst.status === 'Delisted' && (
                          <span
                            className="inline-flex items-center px-1 py-0.5 rounded text-[9px] font-bold uppercase bg-red-500/20 text-red-400 border border-red-500/40"
                            title="Contrato deslistado (solo histórico disponible)"
                          >
                            DESLISTADO
                          </span>
                        )}
                        {inst.symbol_type && (
                          <span
                            className={`badge-type-label ${
                              inst.symbol_type ? inst.symbol_type.toLowerCase() : ''
                            }`}
                          >
                            {inst.symbol_type || 'Crypto'}
                          </span>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {compareItemsCount > 0 && (
          <button
            className="icon-btn"
            onClick={onClearCompare}
            title="Limpiar todos los activos de la comparación"
            style={{ padding: '6px' }}
          >
            <Trash2 size={15} />
          </button>
        )}
      </div>
    </div>
  );
};
