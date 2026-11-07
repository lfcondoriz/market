import React from 'react';
import type { CrossArbitrageItem, ExecutionMode } from '../../types';

interface ArbitrageStatsCardsProps {
  stats: {
    total: number;
    profitable24h: number;
    bestItem: CrossArbitrageItem | null;
  };
  mode: ExecutionMode;
}

export const ArbitrageStatsCards: React.FC<ArbitrageStatsCardsProps> = ({ stats, mode }) => {
  return (
    <div className="arbitrage-stats-grid">
      <div className="stat-card">
        <span className="stat-label">Oportunidades Auditadas</span>
        <span className="stat-val">{stats.total} Pares</span>
        <span className="stat-sub">
          Modo: <strong>{mode.toUpperCase()}</strong> ({mode === 'market' ? 'Taker' : 'Maker'})
        </span>
      </div>

      <div className="stat-card">
        <span className="stat-label">🌟 Mayor Spread APR</span>
        <span className="stat-val positive">
          {stats.bestItem ? `+${stats.bestItem.funding_spread_apr_pct.toFixed(2)}%` : '--'}
        </span>
        <span className="stat-sub">
          {stats.bestItem ? `${stats.bestItem.canonical_symbol} (${stats.bestItem.direction_label})` : 'Calculando'}
        </span>
      </div>

      <div className="stat-card">
        <span className="stat-label">📈 Mejor Retorno Neto 24h</span>
        <span className="stat-val positive">
          {stats.bestItem ? `+$${stats.bestItem.total_net_24h_usd.toFixed(2)} USD` : '--'}
        </span>
        <span className="stat-sub">
          {stats.profitable24h} de {stats.total} pares en ganancia neta día 1
        </span>
      </div>
    </div>
  );
};
