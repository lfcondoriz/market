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
                : ev.quantfury_symbol
                ? 'is-quantfury'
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
              ev.bybit_symbol
                ? '\nBybit: ' +
                  ev.bybit_symbol +
                  (ev.bybit_status === 'Delisted'
                    ? ' [DESLISTADO]'
                    : ev.bybit_scheduled_delist_at
                    ? ' [DESLISTE PROG.]'
                    : '')
                : ''
            }${
              ev.bingx_symbol
                ? '\nBingX: ' +
                  ev.bingx_symbol +
                  (ev.bingx_status === 'Delisted'
                    ? ' [DESLISTADO]'
                    : ev.bingx_status === 'Suspended'
                    ? ' [SUSPENDIDO]'
                    : ev.bingx_status === 'Closed'
                    ? ' [CERRADO]'
                    : '')
                : ''
            }${
              ev.quantfury_symbol
                ? '\nQuantfury: ' +
                  ev.quantfury_symbol +
                  (ev.quantfury_status === 'Delisted' ? ' [DESLISTADO]' : '')
                : ''
            }`}
          >
            <span className="badge-dollar-icon">
              {ev.is_projected ? '~' : '$'}
            </span>
            <span className="badge-sym-text">{ev.symbol}</span>
            {ev.is_projected && (
              <span className="badge-projected-tag">Est.</span>
            )}
            {/* Exchange identifier tag in calendar cell */}
            {(() => {
              const count = (ev.bybit_symbol ? 1 : 0) + (ev.bingx_symbol ? 1 : 0) + (ev.quantfury_symbol ? 1 : 0);
              if (count >= 3) {
                return <span className="badge-tiny-tag all" title="Disponible en Bybit, BingX y Quantfury">3X</span>;
              }
              if (count === 2) {
                const names = [
                  ev.bybit_symbol && 'Bybit',
                  ev.bingx_symbol &&
                    (ev.bingx_status === 'Delisted'
                      ? 'BingX (Deslistado)'
                      : ev.bingx_status === 'Suspended'
                      ? 'BingX (Suspendido)'
                      : ev.bingx_status === 'Closed'
                      ? 'BingX (Cerrado)'
                      : 'BingX'),
                  ev.quantfury_symbol && 'Quantfury',
                ]
                  .filter(Boolean)
                  .join(' y ');
                return <span className="badge-tiny-tag both" title={`Disponible en ${names}`}>2X</span>;
              }
              if (ev.bybit_symbol) {
                const bybDel = ev.bybit_status === 'Delisted';
                const bybSoon = !bybDel && Boolean(ev.bybit_scheduled_delist_at);
                return (
                  <span
                    className={`badge-tiny-tag bybit ${bybDel || bybSoon ? 'paused' : ''}`}
                    title={`Bybit${bybDel ? ' (Deslistado)' : bybSoon ? ' (Desliste programado)' : ''}`}
                  >
                    {bybDel ? 'BY🚫' : bybSoon ? 'BY⏳' : 'BY'}
                  </span>
                );
              }
              if (ev.bingx_symbol) {
                const bxDel = ev.bingx_status === 'Delisted';
                const bxSoon = !bxDel && Boolean(ev.bingx_scheduled_delist_at);
                const bxSusp = ev.bingx_status === 'Suspended';
                const bxPaused = ev.bingx_status === 'Closed';
                return (
                  <span
                    className={`badge-tiny-tag bingx ${bxDel || bxSoon || bxSusp || bxPaused ? 'paused' : ''}`}
                    title={`BingX${bxDel ? ' (Deslistado de Perps)' : bxSoon ? ' (Desliste programado)' : bxSusp ? ' (Suspendido)' : bxPaused ? ' (Cerrado/Pausado)' : ''}`}
                  >
                    {bxDel ? 'BX🚫' : bxSoon ? 'BX⏳' : bxSusp ? 'BX⚠' : bxPaused ? 'BX⏸' : 'BX'}
                  </span>
                );
              }
              if (ev.quantfury_symbol) {
                const qfDel = ev.quantfury_status === 'Delisted';
                return (
                  <span
                    className={`badge-tiny-tag quantfury ${qfDel ? 'paused' : ''}`}
                    title={qfDel ? 'Quantfury (Retirado del catálogo)' : 'Disponible en Quantfury'}
                  >
                    {qfDel ? 'QF🚫' : 'QF'}
                  </span>
                );
              }
              return null;
            })()}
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
