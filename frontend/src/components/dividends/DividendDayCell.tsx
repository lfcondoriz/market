import React from 'react';
import type { DividendItem } from '../../types/dividend';

export interface CalendarDayData {
  dateStr: string;
  dayNumber: number;
  isCurrentMonth: boolean;
  events: DividendItem[];
}

interface DividendDayCellProps {
  cell: CalendarDayData;
  isSelected: boolean;
  isToday: boolean;
  onSelectDay: (dateStr: string) => void;
  onOpenHistory: (symbol: string) => void;
}

export const DividendDayCell: React.FC<DividendDayCellProps> = ({
  cell,
  isSelected,
  isToday,
  onSelectDay,
  onOpenHistory,
}) => {
  const hasEvents = cell.events.length > 0;

  return (
    <div
      className={`calendar-day-cell ${!cell.isCurrentMonth ? 'faded' : ''} ${
        isSelected ? 'selected' : ''
      } ${isToday ? 'today' : ''} ${hasEvents ? 'has-events' : ''}`}
      onClick={() => onSelectDay(cell.dateStr)}
    >
      <div className="day-cell-header">
        <div className="day-number-badge-box">
          <span className={`day-number ${isToday ? 'is-today-pill' : ''}`}>
            {cell.dayNumber}
          </span>
          {isToday && <span className="today-badge-chip">HOY</span>}
        </div>
        {hasEvents && (
          <span className="day-event-count">{cell.events.length}</span>
        )}
      </div>

      {/* Event Badges inside Cell */}
      <div className="day-cell-events">
        {cell.events.slice(0, 5).map((ev) => (
          <div
            key={ev.id}
            className={`event-badge ${
              ev.is_projected
                ? 'is-projected'
                : ev.bybit_symbol && ev.bingx_symbol
                ? 'is-both'
                : ev.bybit_symbol
                ? 'is-bybit'
                : ev.bingx_symbol
                ? 'is-bingx'
                : ''
            }`}
            onClick={(e) => {
              e.stopPropagation();
              onOpenHistory(ev.symbol);
            }}
            title={`${ev.is_projected ? '[PROYECTADO] ' : ''}${ev.symbol} (${
              ev.company_name || 'Stock'
            })\nMonto: $${
              typeof ev.amount === 'number' ? ev.amount.toFixed(3) : '-'
            } ${ev.is_projected ? '(Estimado)' : ''}\nEx-Date: ${
              ev.ex_dividend_date
            }\nPay Date: ${ev.payment_date || '-'}${
              ev.bybit_symbol ? '\nBybit: ' + ev.bybit_symbol : ''
            }${ev.bingx_symbol ? '\nBingX: ' + ev.bingx_symbol : ''}`}
          >
            <span className="badge-dollar-icon">
              {ev.is_projected ? '~' : '$'}
            </span>
            <span className="badge-sym-text">{ev.symbol}</span>
            {ev.is_projected && (
              <span className="badge-projected-tag">Est.</span>
            )}
            {ev.bingx_symbol && !ev.bybit_symbol && !ev.is_projected && (
              <span className="badge-tiny-tag">BX</span>
            )}
          </div>
        ))}

        {cell.events.length > 5 && (
          <div
            className="event-badge-more"
            onClick={(e) => {
              e.stopPropagation();
              onSelectDay(cell.dateStr);
            }}
          >
            +{cell.events.length - 5} más
          </div>
        )}
      </div>
    </div>
  );
};
