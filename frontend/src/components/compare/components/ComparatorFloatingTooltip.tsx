import React from 'react';
import { Clock } from 'lucide-react';
import { formatFundingPct, formatAprPct, formatDateTime } from '../../../utils/formatters';
import type { FloatingTooltipState } from './types';

interface ComparatorFloatingTooltipProps {
  tooltip: FloatingTooltipState | null;
  chartTimezone: 'UTC' | 'ARG';
}

export const ComparatorFloatingTooltip: React.FC<ComparatorFloatingTooltipProps> = ({
  tooltip,
  chartTimezone,
}) => {
  if (!tooltip) return null;

  return (
    <div
      className="chart-floating-card"
      style={{
        left: `${tooltip.x}px`,
        top: `${tooltip.y}px`,
        borderLeftColor: tooltip.color,
      }}
    >
      <div className="floating-card-main-row">
        <span
          className="floating-color-indicator"
          style={{ backgroundColor: tooltip.color }}
        />
        <span className="floating-symbol-title">
          {tooltip.displayName}
        </span>
        <span className={`legend-exchange-badge mini ${tooltip.exchange.toLowerCase()}`}>
          {tooltip.exchange}
        </span>
        <span className={`floating-rate-value ${tooltip.ratePct >= 0 ? 'pos' : 'neg'}`}>
          {formatFundingPct(tooltip.ratePct)}
        </span>
      </div>
      <div className="floating-card-sub-row">
        <span className="floating-sub-apr">
          {tooltip.isCumulative ? 'Carry Acum. (%)' : `APR: ${formatAprPct(tooltip.aprPct)}`}
        </span>
        <span className="floating-sub-dot">•</span>
        <Clock size={9} style={{ opacity: 0.6 }} />
        <span className="floating-sub-time">{formatDateTime(tooltip.time, chartTimezone)}</span>
      </div>
    </div>
  );
};
