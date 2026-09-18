import React from 'react';
import { WEEKDAY_NAMES } from './constants';
import { DividendDayCell } from './DividendDayCell';
import type { CalendarDayData } from './DividendDayCell';

interface DividendGridProps {
  days: CalendarDayData[];
  selectedDay: string | null;
  onSelectDay: (dateStr: string) => void;
  onOpenHistory: (symbol: string) => void;
}

export const DividendGrid: React.FC<DividendGridProps> = ({
  days,
  selectedDay,
  onSelectDay,
  onOpenHistory,
}) => {
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  return (
    <div className="dividend-calendar-wrapper">
      {/* Day Headers (Sun - Sat) */}
      <div className="dividend-calendar-header-row">
        {WEEKDAY_NAMES.map((name) => (
          <div key={name} className="calendar-col-header">
            {name}
          </div>
        ))}
      </div>

      {/* Calendar Matrix Grid */}
      <div className="dividend-calendar-grid">
        {days.map((cell, idx) => (
          <DividendDayCell
            key={idx}
            cell={cell}
            isSelected={selectedDay === cell.dateStr}
            isToday={cell.dateStr === todayStr}
            onSelectDay={(dateStr) => {
              if (selectedDay === dateStr) {
                onSelectDay('');
              } else {
                onSelectDay(dateStr);
              }
            }}
            onOpenHistory={onOpenHistory}
          />
        ))}
      </div>
    </div>
  );
};
