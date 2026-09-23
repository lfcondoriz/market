import React from 'react';
import { Plus, ExternalLink, TrendingUp } from 'lucide-react';
import type { DividendItem } from '../../../types/dividend';

interface ActionsCellProps {
  item: DividendItem;
  onOpenHistory: (symbol: string) => void;
  onAddCompare: (symbol: string) => void;
  onViewChart: (symbol: string) => void;
}

export const ActionsCell: React.FC<ActionsCellProps> = ({
  item,
  onOpenHistory,
  onAddCompare,
  onViewChart,
}) => {
  return (
    <td className="text-right">
      <div className="row-actions" onClick={(e) => e.stopPropagation()}>
        {item.bybit_symbol ? (
          <>
            <button
              className="watchlist-action-mini-btn"
              onClick={() => onAddCompare(item.bybit_symbol!)}
              title="Agregar a comparador"
            >
              <Plus size={12} />
            </button>
            <button
              className="watchlist-action-mini-btn"
              onClick={() => onViewChart(item.bybit_symbol!)}
              title="Ver gráfico interactivo"
            >
              <ExternalLink size={12} />
            </button>
          </>
        ) : (
          <button
            className="watchlist-action-mini-btn"
            onClick={() => onOpenHistory(item.symbol)}
            title="Ver historial de dividendos"
          >
            <TrendingUp size={12} />
          </button>
        )}
      </div>
    </td>
  );
};
