import React from 'react';
import {
  DollarSign,
  Layers,
  Percent,
  TrendingUp,
  AlertTriangle,
  Activity,
  Clock,
} from 'lucide-react';
import type { GridBacktestSummary } from '../../../types';

interface GridKpiCardsProps {
  summary: GridBacktestSummary;
}

export const GridKpiCards: React.FC<GridKpiCardsProps> = ({ summary }) => {
  const isProfit = (summary.total_net_profit ?? 0) >= 0;

  return (
    <div className="grid-kpi-bar">
      {/* Card 1: Total Net Profit */}
      <div className="grid-kpi-card">
        <span className="grid-kpi-label">
          <DollarSign size={13} color="var(--accent-blue, #2962ff)" /> Beneficio Neto
        </span>
        <div className="grid-kpi-value-row">
          <span className={`grid-kpi-main-val ${isProfit ? 'grid-val-profit' : 'grid-val-loss'}`}>
            {isProfit ? '+' : ''}${summary.total_net_profit.toLocaleString()}
          </span>
          <span className={`grid-kpi-sub-val ${isProfit ? 'grid-val-profit' : 'grid-val-loss'}`}>
            ({isProfit ? '+' : ''}{summary.total_net_profit_pct}%)
          </span>
        </div>
      </div>

      {/* Card 2: Grid Profit vs Floating */}
      <div className="grid-kpi-card">
        <span className="grid-kpi-label">
          <Layers size={13} color="#10b981" /> Realizado / Flotante
        </span>
        <div className="grid-kpi-value-row">
          <span className="grid-kpi-main-val grid-val-profit">
            +${summary.grid_realized_profit.toLocaleString()}
          </span>
          <span className={`grid-kpi-sub-val ${summary.floating_pnl >= 0 ? 'grid-val-profit' : 'grid-val-loss'}`}>
            / {summary.floating_pnl >= 0 ? '+' : ''}${summary.floating_pnl.toLocaleString()}
          </span>
        </div>
      </div>

      {/* Card 3: APR Anualizado */}
      <div className="grid-kpi-card">
        <span className="grid-kpi-label">
          <Percent size={13} color="#f59e0b" /> APR Anualizado
        </span>
        <div className="grid-kpi-value-row">
          <span className="grid-kpi-main-val grid-val-warning">
            {summary.apr_pct.toLocaleString()}%
          </span>
          <span className="grid-kpi-sub-val">({summary.duration_days}d)</span>
        </div>
      </div>

      {/* Card 4: Alpha vs HODL */}
      <div className="grid-kpi-card">
        <span className="grid-kpi-label">
          <TrendingUp size={13} color={summary.alpha_vs_hodl_pct >= 0 ? '#10b981' : '#ef4444'} /> vs HODL
        </span>
        <div className="grid-kpi-value-row">
          <span className={`grid-kpi-main-val ${summary.alpha_vs_hodl_pct >= 0 ? 'grid-val-profit' : 'grid-val-loss'}`}>
            {summary.alpha_vs_hodl_pct >= 0 ? '+' : ''}{summary.alpha_vs_hodl_pct}%
          </span>
          <span className="grid-kpi-sub-val">
            (HODL: {summary.hodl_profit_pct}%)
          </span>
        </div>
      </div>

      {/* Card 5: Max Drawdown */}
      <div className="grid-kpi-card">
        <span className="grid-kpi-label">
          <AlertTriangle size={13} color="#ef4444" /> Max Drawdown
        </span>
        <div className="grid-kpi-value-row">
          <span className="grid-kpi-main-val grid-val-loss">
            -{summary.max_drawdown_pct}%
          </span>
        </div>
      </div>

      {/* Card 6: Trades Ejecutados */}
      <div className="grid-kpi-card">
        <span className="grid-kpi-label">
          <Activity size={13} color="#38bdf8" /> Órdenes Llenadas
        </span>
        <div className="grid-kpi-value-row">
          <span className="grid-kpi-main-val grid-val-accent">
            {summary.total_trades}
          </span>
          <span className="grid-kpi-sub-val">
            ({summary.buy_trades}B / {summary.sell_trades}S)
          </span>
        </div>
      </div>

      {/* Card 7: Comisiones */}
      <div className="grid-kpi-card">
        <span className="grid-kpi-label">
          <Clock size={13} color="var(--text-muted, #787b86)" /> Comisiones Pagadas
        </span>
        <div className="grid-kpi-value-row">
          <span className="grid-kpi-main-val" style={{ color: 'var(--text-secondary, #9aa0b0)' }}>
            ${summary.total_fees}
          </span>
        </div>
      </div>
    </div>
  );
};
