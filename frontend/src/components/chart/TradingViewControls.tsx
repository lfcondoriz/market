import React, { useCallback } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Minus,
  Maximize2,
  ChevronsRight,
} from 'lucide-react';
import type { IChartApi } from 'lightweight-charts';
import './TradingViewControls.css';

interface TradingViewControlsProps {
  chart: IChartApi | null;
  onFitContent?: () => void;
  position?: 'bottom-center' | 'bottom-left' | 'bottom-right';
  showRealtimeBtn?: boolean;
}

export const TradingViewControls: React.FC<TradingViewControlsProps> = ({
  chart,
  onFitContent,
  position = 'bottom-center',
  showRealtimeBtn = true,
}) => {
  // 1. Pan Left (Scroll back in time)
  const handleScrollLeft = useCallback(() => {
    if (!chart) return;
    const ts = chart.timeScale();
    const range = ts.getVisibleLogicalRange();
    if (!range) return;
    const delta = range.to - range.from;
    const step = Math.max(3, Math.round(delta * 0.25));
    ts.setVisibleLogicalRange({
      from: range.from - step,
      to: range.to - step,
    });
  }, [chart]);

  // 2. Zoom In (+)
  const handleZoomIn = useCallback(() => {
    if (!chart) return;
    const ts = chart.timeScale();
    const range = ts.getVisibleLogicalRange();
    if (!range) return;
    const delta = range.to - range.from;
    if (delta <= 6) return;
    const step = Math.max(1, Math.round(delta * 0.15));
    ts.setVisibleLogicalRange({
      from: range.from + step,
      to: range.to - step,
    });
  }, [chart]);

  // 3. Center Adjust Button (Fit Content & Reset AutoScale)
  const handleAdjust = useCallback(() => {
    if (!chart) return;
    chart.timeScale().fitContent();
    try {
      chart.priceScale('right').applyOptions({ autoScale: true });
    } catch {}
    if (onFitContent) {
      onFitContent();
    }
  }, [chart, onFitContent]);

  // 4. Zoom Out (-)
  const handleZoomOut = useCallback(() => {
    if (!chart) return;
    const ts = chart.timeScale();
    const range = ts.getVisibleLogicalRange();
    if (!range) return;
    const delta = range.to - range.from;
    const step = Math.max(2, Math.round(delta * 0.2));
    ts.setVisibleLogicalRange({
      from: range.from - step,
      to: range.to + step,
    });
  }, [chart]);

  // 5. Pan Right (Scroll forward in time)
  const handleScrollRight = useCallback(() => {
    if (!chart) return;
    const ts = chart.timeScale();
    const range = ts.getVisibleLogicalRange();
    if (!range) return;
    const delta = range.to - range.from;
    const step = Math.max(3, Math.round(delta * 0.25));
    ts.setVisibleLogicalRange({
      from: range.from + step,
      to: range.to + step,
    });
  }, [chart]);

  // 6. Jump to Latest / Real-time Bar
  const handleScrollToRealtime = useCallback(() => {
    if (!chart) return;
    try {
      chart.timeScale().scrollToRealTime();
    } catch {}
  }, [chart]);

  return (
    <div className={`tv-floating-controls ${position}`}>
      {/* Scroll Left Button */}
      <button
        type="button"
        className="tv-control-btn"
        onClick={handleScrollLeft}
        title="Desplazar a la izquierda (historial)"
      >
        <ChevronLeft size={15} />
      </button>

      {/* Zoom In (+) */}
      <button
        type="button"
        className="tv-control-btn"
        onClick={handleZoomIn}
        title="Aumentar zoom (+)"
      >
        <Plus size={14} />
      </button>

      <div className="tv-control-divider" />

      {/* Center Adjust Button */}
      <button
        type="button"
        className="tv-control-btn adjust-btn"
        onClick={handleAdjust}
        title="Ajustar gráfico a pantalla (Resetear escala y centrar)"
      >
        <Maximize2 size={13} />
        <span>Ajustar</span>
      </button>

      <div className="tv-control-divider" />

      {/* Zoom Out (-) */}
      <button
        type="button"
        className="tv-control-btn"
        onClick={handleZoomOut}
        title="Alejar zoom (-)"
      >
        <Minus size={14} />
      </button>

      {/* Scroll Right Button */}
      <button
        type="button"
        className="tv-control-btn"
        onClick={handleScrollRight}
        title="Desplazar a la derecha"
      >
        <ChevronRight size={15} />
      </button>

      {/* Real-time Jump (Optional) */}
      {showRealtimeBtn && (
        <>
          <div className="tv-control-divider" />
          <button
            type="button"
            className="tv-control-btn"
            onClick={handleScrollToRealtime}
            title="Ir a la vela más reciente (Tiempo real)"
          >
            <ChevronsRight size={15} />
          </button>
        </>
      )}
    </div>
  );
};

export default TradingViewControls;
