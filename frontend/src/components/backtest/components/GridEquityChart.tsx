import React, { useEffect, useRef, useState } from 'react';
import {
  createChart,
  LineSeries,
  ColorType,
  CrosshairMode,
  LineStyle,
  type IChartApi,
} from 'lightweight-charts';
import type { GridEquityPoint } from '../../../types';
import { TradingViewControls } from '../../chart/TradingViewControls';

interface GridEquityChartProps {
  equityCurve: GridEquityPoint[];
}

export const GridEquityChart: React.FC<GridEquityChartProps> = ({ equityCurve }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartApiRef = useRef<IChartApi | null>(null);
  const [chartInstance, setChartInstance] = useState<IChartApi | null>(null);

  useEffect(() => {
    if (!containerRef.current || !equityCurve || equityCurve.length === 0) return;

    if (chartApiRef.current) {
      chartApiRef.current.remove();
      chartApiRef.current = null;
    }

    const container = containerRef.current;
    const width = container.clientWidth || 800;
    const height = container.clientHeight || 500;

    const chart = createChart(container, {
      width,
      height,
      layout: {
        background: { type: ColorType.Solid, color: '#131722' },
        textColor: '#787b86',
        fontSize: 11,
        fontFamily: "'Inter', sans-serif",
      },
      grid: {
        vertLines: { color: 'rgba(42, 46, 57, 0.35)' },
        horzLines: { color: 'rgba(42, 46, 57, 0.35)' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
      },
      rightPriceScale: {
        borderColor: '#2a2e39',
        autoScale: true,
      },
      timeScale: {
        borderColor: '#2a2e39',
        timeVisible: true,
        secondsVisible: false,
        minBarSpacing: 0.3,
        rightOffset: 8,
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
    });

    // 1. Grid Strategy Equity Curve (Cyan)
    const strategySeries = chart.addSeries(LineSeries, {
      color: '#38bdf8',
      lineWidth: 2,
      title: 'Estrategia Grilla ($)',
    });

    // 2. Buy & Hold Benchmark Curve (Orange)
    const hodlSeries = chart.addSeries(LineSeries, {
      color: '#f59e0b',
      lineWidth: 2,
      lineStyle: LineStyle.Dotted,
      title: 'HODL Benchmark ($)',
    });

    strategySeries.setData(
      equityCurve.map((pt) => ({
        time: pt.time as any,
        value: pt.equity_usd,
      }))
    );

    hodlSeries.setData(
      equityCurve.map((pt) => ({
        time: pt.time as any,
        value: pt.hodl_equity_usd,
      }))
    );

    chart.timeScale().fitContent();
    chartApiRef.current = chart;
    setChartInstance(chart);

    const resizeObserver = new ResizeObserver((entries) => {
      if (!entries || entries.length === 0) return;
      const { width: rw, height: rh } = entries[0].contentRect;
      if (rw > 0 && rh > 0) {
        chart.applyOptions({ width: rw, height: rh });
      }
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
      chartApiRef.current = null;
      setChartInstance(null);
    };
  }, [equityCurve]);

  return (
    <div className="grid-chart-container" style={{ display: 'block' }}>
      <div ref={containerRef} className="grid-chart-canvas" />
      <TradingViewControls chart={chartInstance} position="bottom-center" />
    </div>
  );
};
