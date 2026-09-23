import React from 'react';
import type { DividendItem, DividendColumnId } from '../../../types/dividend';
import type { TargetExchangeAndPrice } from '../utils/resolveTargetPrice';
import { SymbolCell } from './SymbolCell';
import { LivePriceCell } from './LivePriceCell';
import { Volume24hCell } from './Volume24hCell';
import { PayoutInvestCell } from './PayoutInvestCell';
import { ExchangesCell } from './ExchangesCell';
import { ActionsCell } from './ActionsCell';

interface InspectorCellProps {
  item: DividendItem;
  colId: DividendColumnId;
  isTodayRow: boolean;
  target: TargetExchangeAndPrice | null;
  investmentCapital: number;
  onOpenHistory: (symbol: string) => void;
  onAddCompare: (symbol: string) => void;
  onViewChart: (symbol: string) => void;
}

export const InspectorCell: React.FC<InspectorCellProps> = ({
  item,
  colId,
  isTodayRow,
  target,
  investmentCapital,
  onOpenHistory,
  onAddCompare,
  onViewChart,
}) => {
  switch (colId) {
    case 'symbol':
      return <SymbolCell item={item} />;

    case 'current_price':
      return <LivePriceCell item={item} target={target} />;

    case 'volume_24h':
      return <Volume24hCell item={item} target={target} />;

    case 'payout_per_investment':
      return (
        <PayoutInvestCell
          item={item}
          target={target}
          investmentCapital={investmentCapital}
        />
      );

    case 'exchanges':
      return <ExchangesCell item={item} />;

    case 'actions':
      return (
        <ActionsCell
          item={item}
          onOpenHistory={onOpenHistory}
          onAddCompare={onAddCompare}
          onViewChart={onViewChart}
        />
      );

    case 'company_name':
      return (
        <td className="text-secondary font-medium">
          {item.company_name || '-'}
        </td>
      );

    case 'amount':
      return (
        <td className="font-mono font-bold text-green">
          ${typeof item.amount === 'number' ? item.amount.toFixed(4) : '-'}
          {item.is_projected && (
            <span
              className="badge-projected-pill"
              title="Monto y fecha proyectados según periodicidad histórica del fondo"
            >
              Est.
            </span>
          )}
        </td>
      );

    case 'dividend_yield_pct':
      return (
        <td className="font-mono text-yellow font-bold">
          {item.dividend_yield_pct != null
            ? `${Number(item.dividend_yield_pct).toFixed(2)}%`
            : item.indicated_annual_dividend != null
            ? `$${Number(item.indicated_annual_dividend).toFixed(2)} / año`
            : '-'}
        </td>
      );

    case 'indicated_annual_dividend':
      return (
        <td className="font-mono text-yellow">
          {item.indicated_annual_dividend != null
            ? `$${Number(item.indicated_annual_dividend).toFixed(2)}`
            : '-'}
        </td>
      );

    case 'announcement_date':
      return (
        <td className="font-mono text-muted">
          {item.announcement_date ? (
            item.announcement_date
          ) : item.is_projected ? (
            <span
              className="badge-pending-announcement"
              title="Pendiente de reunión de directorio y declaración formal ante la SEC"
            >
              Por Anunciar
            </span>
          ) : (
            '-'
          )}
        </td>
      );

    case 'ex_dividend_date':
      return (
        <td className="font-mono font-bold highlight">
          <div className="ex-date-box">
            <span>{item.ex_dividend_date}</span>
            {isTodayRow && <span className="today-badge-chip">HOY</span>}
          </div>
        </td>
      );

    case 'record_date':
      return (
        <td className="font-mono text-muted">
          {item.record_date ? (
            <div className="record-date-box">
              <span>{item.record_date}</span>
              {item.is_projected && (
                <span
                  className="badge-projected-pill"
                  title="Fecha de corte estimada (regla T+1)"
                >
                  Est.
                </span>
              )}
            </div>
          ) : (
            '-'
          )}
        </td>
      );

    case 'payment_date':
      return (
        <td className="font-mono text-muted">
          {item.payment_date ? (
            <div className="payment-date-box">
              <span>{item.payment_date}</span>
              {item.is_projected && (
                <span
                  className="badge-projected-pill"
                  title="Fecha de pago estimada según ciclos de liquidación"
                >
                  Est.
                </span>
              )}
            </div>
          ) : (
            '-'
          )}
        </td>
      );

    case 'frequency':
      return (
        <td>
          <span className="badge-tag badge-frequency">
            {item.frequency || 'Trimestral'}
          </span>
        </td>
      );

    case 'asset_type':
      return (
        <td>
          <span className={`badge-tag ${item.asset_type === 'etf' ? 'badge-etf' : 'badge-cat'}`}>
            {(item.asset_type || 'stock').toUpperCase()}
          </span>
        </td>
      );

    case 'dividend_type':
      return (
        <td className="text-secondary text-capitalize">
          {item.dividend_type || 'Cash'}
        </td>
      );

    default:
      return <td>-</td>;
  }
};
