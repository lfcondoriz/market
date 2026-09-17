import React from 'react';
import { Info, ExternalLink } from 'lucide-react';
import type { SearchedAssetSummary } from '../../types/dividend';

interface DividendSearchBannerProps {
  summary: SearchedAssetSummary;
  onOpenHistory: (symbol: string) => void;
}

export const DividendSearchBanner: React.FC<DividendSearchBannerProps> = ({
  summary,
  onOpenHistory,
}) => {
  return (
    <div className="dividend-search-summary-card">
      <div className="search-summary-left">
        <div className="search-summary-header">
          <span className="search-summary-symbol">{summary.symbol}</span>
          {summary.company_name && (
            <span className="search-summary-name">{summary.company_name}</span>
          )}
          <div className="search-summary-badges">
            {summary.bybit_symbol && (
              <span className="badge-exchange-bybit">
                Bybit: {summary.bybit_symbol}
              </span>
            )}
            {summary.bingx_symbol && (
              <span className="badge-exchange-bingx">
                BingX: {summary.bingx_symbol}
              </span>
            )}
          </div>
        </div>

        <div className="search-summary-note">
          <Info size={13} color="#60a5fa" style={{ flexShrink: 0, marginTop: 1 }} />
          <span className="summary-note-text">{summary.status_note}</span>
        </div>
      </div>

      <div className="search-summary-right">
        <div className="search-summary-metrics">
          <div className="metric-pill">
            <span className="metric-lbl">Historial</span>
            <span className="metric-val">
              {summary.total_recorded_payments} pagos
            </span>
          </div>
          {summary.latest_dividend_amount != null && (
            <div className="metric-pill">
              <span className="metric-lbl">Último Pago</span>
              <span className="metric-val text-green">
                ${summary.latest_dividend_amount.toFixed(3)}
              </span>
            </div>
          )}
        </div>

        <button
          className="summary-history-btn"
          onClick={() => onOpenHistory(summary.symbol)}
          title="Ver todos los dividendos históricos registrados en la base de datos"
        >
          <ExternalLink size={13} />
          <span>Ver Historial Completo</span>
        </button>
      </div>
    </div>
  );
};
