import React from 'react';
import { Activity, TrendingUp, TrendingDown, Zap } from 'lucide-react';
import { formatFundingPct } from '../../utils/formatters';
import type { FundingRateSummaryItem, MarketSummaryResponse } from '../../types';

interface ScannerKpiCardsProps {
  summary: MarketSummaryResponse | null;
  topPos?: FundingRateSummaryItem | null;
  topNeg?: FundingRateSummaryItem | null;
  globalSpread: number;
  onOpenChart: (symbol: string, exchange?: string) => void;
}

export const ScannerKpiCards: React.FC<ScannerKpiCardsProps> = ({
  summary,
  topPos,
  topNeg,
  globalSpread,
  onOpenChart,
}) => {
  if (!summary) return null;

  return (
    <div className="scanner-kpi-grid">
      {/* KPI 1: Tasa Promedio */}
      <div className="scanner-kpi-card">
        <div className="kpi-icon-wrap icon-neutral">
          <Activity size={18} />
        </div>
        <div className="kpi-content">
          <span className="kpi-label">Tasa Promedio Mercado</span>
          <span className="kpi-value">
            {summary.average_funding_rate_pct !== undefined
              ? formatFundingPct(summary.average_funding_rate_pct)
              : '0.0000%'}
          </span>
          <span className="kpi-sub">
            Est. APR: {(summary.average_apr_pct || 0).toFixed(2)}% ({summary.total_symbols} activos)
          </span>
        </div>
      </div>

      {/* KPI 2: Top 1 Long/Carry */}
      {topPos && (
        <div
          className="scanner-kpi-card clickable"
          onClick={() => onOpenChart(topPos.symbol, topPos.exchange)}
          title={`Ver gráfico de ${topPos.symbol}`}
        >
          <div className="kpi-icon-wrap icon-bull">
            <TrendingUp size={18} />
          </div>
          <div className="kpi-content">
            <div className="kpi-header-row">
              <span className="kpi-label">Mayor Tasa (Long Carry)</span>
              <span className="kpi-sym-badge">{topPos.symbol}</span>
            </div>
            <span className="kpi-value price-up">
              +{((topPos.live_annualized_apr_pct ?? topPos.annualized_apr_pct) || 0).toFixed(2)}% APR
            </span>
            <span className="kpi-sub">
              Tasa 8h: {formatFundingPct(topPos.live_funding_rate_pct ?? topPos.latest_funding_rate_pct)}
            </span>
          </div>
        </div>
      )}

      {/* KPI 3: Top 1 Short/Descuento */}
      {topNeg && (
        <div
          className="scanner-kpi-card clickable"
          onClick={() => onOpenChart(topNeg.symbol, topNeg.exchange)}
          title={`Ver gráfico de ${topNeg.symbol}`}
        >
          <div className="kpi-icon-wrap icon-bear">
            <TrendingDown size={18} />
          </div>
          <div className="kpi-content">
            <div className="kpi-header-row">
              <span className="kpi-label">Mayor Tasa Negativa</span>
              <span className="kpi-sym-badge">{topNeg.symbol}</span>
            </div>
            <span className="kpi-value price-down">
              {((topNeg.live_annualized_apr_pct ?? topNeg.annualized_apr_pct) || 0).toFixed(2)}% APR
            </span>
            <span className="kpi-sub">
              Tasa 8h: {formatFundingPct(topNeg.live_funding_rate_pct ?? topNeg.latest_funding_rate_pct)}
            </span>
          </div>
        </div>
      )}

      {/* KPI 4: Spread Máximo */}
      <div className="scanner-kpi-card">
        <div className="kpi-icon-wrap icon-spread">
          <Zap size={18} />
        </div>
        <div className="kpi-content">
          <span className="kpi-label">Spread Máximo Global</span>
          <span className="kpi-value price-cyan">
            +{globalSpread.toFixed(2)}% APR
          </span>
          <span className="kpi-sub">
            Diferencial Arbitraje Carry Trade
          </span>
        </div>
      </div>
    </div>
  );
};
