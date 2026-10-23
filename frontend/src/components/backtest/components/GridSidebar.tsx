import React from 'react';
import { Sliders, RotateCcw, Play } from 'lucide-react';
import { formatPrice } from '../../../utils/formatters';

interface GridSidebarProps {
  symbol: string;
  setSymbol: (s: string) => void;
  exchange: string;
  setExchange: (ex: string) => void;
  interval: string;
  setInterval: (it: string) => void;
  setVisualTimeframe: (tf: string) => void;
  gridType: 'arithmetic' | 'geometric';
  setGridType: (gt: 'arithmetic' | 'geometric') => void;
  startDateTime: string;
  setStartDateTime: (dt: string) => void;
  endDateTime: string;
  setEndDateTime: (dt: string) => void;
  evaluateUntilNow: boolean;
  setEvaluateUntilNow: (val: boolean) => void;
  minPrice: number;
  setMinPrice: (p: number) => void;
  maxPrice: number;
  setMaxPrice: (p: number) => void;
  gridLevels: number;
  setGridLevels: (l: number) => void;
  usdBalance: number;
  setUsdBalance: (b: number) => void;
  makerFee: number;
  setMakerFee: (f: number) => void;
  takerFee: number;
  setTakerFee: (f: number) => void;
  activePreset: number | null;
  setActivePreset: (p: number | null) => void;
  applyDatePreset: (days: number) => void;
  autoCalculateBounds: () => void;
  handleRunBacktest: () => void;
  loading: boolean;
  error: string | null;
  startPrice?: number;
}

export const GridSidebar: React.FC<GridSidebarProps> = ({
  symbol,
  setSymbol,
  exchange,
  setExchange,
  interval,
  setInterval,
  setVisualTimeframe,
  gridType,
  setGridType,
  startDateTime,
  setStartDateTime,
  endDateTime,
  setEndDateTime,
  evaluateUntilNow,
  setEvaluateUntilNow,
  minPrice,
  setMinPrice,
  maxPrice,
  setMaxPrice,
  gridLevels,
  setGridLevels,
  usdBalance,
  setUsdBalance,
  makerFee,
  setMakerFee,
  takerFee,
  setTakerFee,
  activePreset,
  setActivePreset,
  applyDatePreset,
  autoCalculateBounds,
  handleRunBacktest,
  loading,
  error,
  startPrice,
}) => {
  return (
    <aside className="grid-sidebar">
      <div className="grid-sidebar-title">
        <Sliders size={16} color="var(--accent-blue, #2962ff)" />
        <span>Configuración de Grilla</span>
      </div>

      {/* Asset & Exchange */}
      <div className="grid-form-row">
        <div className="grid-form-group">
          <label className="grid-form-label">Activo</label>
          <input
            type="text"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value.toUpperCase())}
            className="grid-input"
            style={{ fontWeight: 700 }}
          />
        </div>
        <div className="grid-form-group">
          <label className="grid-form-label">Exchange</label>
          <select
            value={exchange}
            onChange={(e) => setExchange(e.target.value)}
            className="grid-select"
          >
            <option value="bybit">Bybit</option>
            <option value="bingx">BingX</option>
            <option value="binance">Binance</option>
          </select>
        </div>
      </div>

      {/* Timeframe & Grid Type */}
      <div className="grid-form-row">
        <div className="grid-form-group">
          <label className="grid-form-label">
            <span>Temporalidad</span>
            <span style={{ fontSize: '9.5px', color: '#38bdf8' }}>Cálculo Backtest</span>
          </label>
          <select
            value={interval}
            onChange={(e) => {
              setInterval(e.target.value);
              setVisualTimeframe(e.target.value);
            }}
            className="grid-select"
          >
            <option value="1">1 Minuto (Alta Precisión)</option>
            <option value="5">5 Minutos</option>
            <option value="15">15 Minutos</option>
            <option value="60">1 Hora</option>
            <option value="D">1 Día</option>
          </select>
        </div>
        <div className="grid-form-group">
          <label className="grid-form-label">Tipo de Grilla</label>
          <select
            value={gridType}
            onChange={(e) => setGridType(e.target.value as any)}
            className="grid-select"
          >
            <option value="arithmetic">Aritmética (USD)</option>
            <option value="geometric">Geométrica (%)</option>
          </select>
        </div>
      </div>

      {interval === '1' && (
        <div
          style={{
            marginTop: '-4px',
            marginBottom: '10px',
            padding: '6px 8px',
            backgroundColor: 'rgba(16, 185, 129, 0.08)',
            border: '1px solid rgba(16, 185, 129, 0.25)',
            borderRadius: '4px',
            fontSize: '11px',
            color: '#10b981',
            lineHeight: '1.4',
          }}
        >
          ✓ <strong style={{ color: '#ecfdf5' }}>Grano 1m:</strong> Histórico continuo (3.4M de velas) + Sincronización en vivo con el exchange.
        </div>
      )}

      {/* Bot Activation Point (t0) */}
      <div className="grid-form-group">
        <div className="grid-form-label">
          <span>Activación del Bot (t₀)</span>
          {startPrice && (
            <span
              style={{
                fontSize: '11px',
                color: '#38bdf8',
                fontWeight: 700,
              }}
              title="Precio de apertura P0 de la primera vela analizada"
            >
              P₀: ${formatPrice(startPrice)}
            </span>
          )}
        </div>
        <input
          type="datetime-local"
          value={startDateTime}
          onChange={(e) => {
            setStartDateTime(e.target.value);
            setActivePreset(null);
          }}
          className="grid-input"
          style={{ fontWeight: 600 }}
          title="Fecha y hora UTC exacta donde el bot se activa y toma su precio de entrada P0"
        />
        <span
          style={{
            fontSize: '10px',
            color: 'var(--text-muted, #787b86)',
            marginTop: '3px',
            display: 'block',
            lineHeight: '1.3',
          }}
        >
          💡 <span style={{ color: '#9aa0b0' }}>Haz clic en cualquier vela del gráfico</span> para fijar el inicio.
        </span>
      </div>

      {/* Quick Activation Presets */}
      <div className="grid-form-group">
        <div className="grid-form-label">
          <span>Arranque Rápido</span>
          <span style={{ fontSize: '9.5px', color: '#10b981', fontWeight: 600 }}>Hasta Hoy</span>
        </div>
        <div className="grid-preset-btn-row">
          <button
            type="button"
            onClick={() => applyDatePreset(7)}
            className={`grid-preset-btn ${activePreset === 7 ? 'active' : ''}`}
            title="Arrancar hace 7 días y evaluar hasta hoy"
          >
            7D
          </button>
          <button
            type="button"
            onClick={() => applyDatePreset(30)}
            className={`grid-preset-btn ${activePreset === 30 ? 'active' : ''}`}
            title="Arrancar hace 30 días y evaluar hasta hoy"
          >
            30D
          </button>
          <button
            type="button"
            onClick={() => applyDatePreset(90)}
            className={`grid-preset-btn ${activePreset === 90 ? 'active' : ''}`}
            title="Arrancar hace 90 días y evaluar hasta hoy"
          >
            90D
          </button>
          <button
            type="button"
            onClick={() => applyDatePreset(180)}
            className={`grid-preset-btn ${activePreset === 180 ? 'active' : ''}`}
            title="Arrancar hace 180 días y evaluar hasta hoy"
          >
            180D
          </button>
          <button
            type="button"
            onClick={() => applyDatePreset(365)}
            className={`grid-preset-btn highlight ${activePreset === 365 ? 'active' : ''}`}
            title="Arrancar hace 1 año y evaluar hasta hoy"
          >
            1A
          </button>
        </div>
      </div>

      {/* Evaluation Horizon */}
      <div className="grid-form-group">
        <div className="grid-form-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>Horizonte de Evaluación</span>
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              fontSize: '10.5px',
              color: evaluateUntilNow ? '#38bdf8' : 'var(--text-muted, #787b86)',
              cursor: 'pointer',
              fontWeight: evaluateUntilNow ? 600 : 400,
            }}
          >
            <input
              type="checkbox"
              checked={evaluateUntilNow}
              onChange={(e) => {
                setEvaluateUntilNow(e.target.checked);
                if (e.target.checked) setActivePreset(null);
              }}
              style={{ accentColor: '#2962ff', cursor: 'pointer' }}
            />
            <span>Hasta la actualidad</span>
          </label>
        </div>
        {!evaluateUntilNow && (
          <div style={{ marginTop: '4px' }}>
            <span style={{ fontSize: '10px', color: 'var(--text-muted, #787b86)', display: 'block', marginBottom: '2px' }}>
              Fecha y Hora Fin (Corte):
            </span>
            <input
              type="datetime-local"
              value={endDateTime}
              onChange={(e) => {
                setEndDateTime(e.target.value);
                setActivePreset(null);
              }}
              className="grid-input"
            />
          </div>
        )}
      </div>

      {/* Price Range: Min & Max */}
      <div className="grid-form-group">
        <div className="grid-form-label">
          <span>Rango de Precios ($)</span>
          <button
            type="button"
            onClick={autoCalculateBounds}
            style={{ background: 'none', border: 'none', color: '#38bdf8', fontSize: '10.5px', cursor: 'pointer', padding: 0 }}
          >
            Auto ±15%
          </button>
        </div>
        <div className="grid-form-row">
          <div className="grid-form-group">
            <span style={{ fontSize: '10px', color: 'var(--text-muted, #787b86)' }}>Mínimo ($)</span>
            <input
              type="number"
              value={minPrice}
              onChange={(e) => setMinPrice(Number(e.target.value))}
              className="grid-input"
            />
          </div>
          <div className="grid-form-group">
            <span style={{ fontSize: '10px', color: 'var(--text-muted, #787b86)' }}>Máximo ($)</span>
            <input
              type="number"
              value={maxPrice}
              onChange={(e) => setMaxPrice(Number(e.target.value))}
              className="grid-input"
            />
          </div>
        </div>
      </div>

      {/* Grid Levels */}
      <div className="grid-form-group">
        <div className="grid-form-label">
          <span>Niveles de Grilla</span>
          <span style={{ color: '#ffffff', fontWeight: 700 }}>{gridLevels}</span>
        </div>
        <input
          type="range"
          min={5}
          max={100}
          value={gridLevels}
          onChange={(e) => setGridLevels(Number(e.target.value))}
          className="grid-range-slider"
        />
        <div className="grid-slider-meta">
          <span>5</span>
          <span>Paso: ~${((maxPrice - minPrice) / (gridLevels > 1 ? gridLevels - 1 : 1)).toFixed(1)}</span>
          <span>100</span>
        </div>
      </div>

      {/* Capital Balance */}
      <div className="grid-form-group">
        <label className="grid-form-label">Capital Inicial (USD)</label>
        <input
          type="number"
          step="100"
          value={usdBalance}
          onChange={(e) => setUsdBalance(Number(e.target.value))}
          className="grid-input"
        />
      </div>

      {/* Fees */}
      <div className="grid-form-row">
        <div className="grid-form-group">
          <label className="grid-form-label">Maker Fee (%)</label>
          <input
            type="number"
            step="0.01"
            value={makerFee}
            onChange={(e) => setMakerFee(Number(e.target.value))}
            className="grid-input"
          />
        </div>
        <div className="grid-form-group">
          <label className="grid-form-label">Taker Fee (%)</label>
          <input
            type="number"
            step="0.01"
            value={takerFee}
            onChange={(e) => setTakerFee(Number(e.target.value))}
            className="grid-input"
          />
        </div>
      </div>

      {/* Run Button */}
      <button
        type="button"
        onClick={handleRunBacktest}
        disabled={loading}
        className="grid-run-btn"
      >
        {loading ? (
          <>
            <RotateCcw size={14} className="animate-spin" />
            <span>Simulando...</span>
          </>
        ) : (
          <>
            <Play size={14} fill="currentColor" />
            <span>Ejecutar Backtest</span>
          </>
        )}
      </button>

      {error && (
        <div className="grid-error-banner">
          {error}
        </div>
      )}
    </aside>
  );
};
