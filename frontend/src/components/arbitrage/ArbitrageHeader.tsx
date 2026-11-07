import React from 'react';
import { Zap } from 'lucide-react';
import type { ExecutionMode } from '../../types';

interface ArbitrageHeaderProps {
  mode: ExecutionMode;
  setMode: (m: ExecutionMode) => void;
}

export const ArbitrageHeader: React.FC<ArbitrageHeaderProps> = ({ mode, setMode }) => {
  return (
    <div className="arbitrage-header">
      <div className="arbitrage-title-area">
        <div className="title-row">
          <div className="title-left">
            <div className="badge-qf-zap">
              <Zap size={18} color="#f59e0b" />
            </div>
            <div>
              <h2>Arbitraje General Delta-Neutral (Cross-Exchange)</h2>
              <p className="subtitle">
                Captura de diferenciales de funding entre Bybit, BingX, Hyperliquid, Binance y Quantfury con cobertura total.
              </p>
            </div>
          </div>

          {/* Execution Mode Selector */}
          <div className="mode-toggle-group">
            <button
              className={`btn-mode ${mode === 'market' ? 'active market' : ''}`}
              onClick={() => setMode('market')}
              title="Modo Mercado: Compras al Ask, vendes al Bid. Comisiones Taker. Ejecución instantánea sin riesgo de descalce."
            >
              <span>⚡ Mercado (Taker)</span>
            </button>
            <button
              className={`btn-mode ${mode === 'limit' ? 'active limit' : ''}`}
              onClick={() => setMode('limit')}
              title="Modo Límite: Órdenes pasivas (Bid en Long, Ask en Short). Comisiones Maker reducidas y captura de spread."
            >
              <span>🎯 Límite (Maker)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
