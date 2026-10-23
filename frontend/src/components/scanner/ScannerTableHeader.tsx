import React, { memo } from 'react';
import { ArrowUpDown, ArrowUp, ArrowDown, Plus } from 'lucide-react';
import type { ScreenerColumnId } from '../../types';
import type { ColumnDefinition } from '../../constants/screenerColumns';

export interface ScannerTableHeaderProps {
  gridTemplateStyle: string;
  activeColumnsList: ColumnDefinition[];
  sortColumn: string;
  sortDirection: 'asc' | 'desc';
  onSort: (columnId: ScreenerColumnId) => void;
  onOpenColumnModal: () => void;
}

export const ScannerTableHeader: React.FC<ScannerTableHeaderProps> = memo(({
  gridTemplateStyle,
  activeColumnsList,
  sortColumn,
  sortDirection,
  onSort,
  onOpenColumnModal,
}) => {
  return (
    <div
      className="screener-tr screener-thead"
      style={{ gridTemplateColumns: gridTemplateStyle }}
    >
      <span className="screener-th th-rank sticky-rank">#</span>

      {activeColumnsList.map((col) => {
        const isSorted = sortColumn === col.id;
        const isPinnedSym = col.id === 'symbol';
        const isPinnedActions = col.id === 'actions';

        if (isPinnedActions) {
          return (
            <span
              key={col.id}
              className={`screener-th sticky-actions ${
                col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
              }`}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '4px' }}
              title={col.tooltip}
            >
              <span onClick={() => onSort(col.id)} style={{ cursor: 'pointer' }}>
                {col.shortLabel || col.label}
              </span>
              <button
                type="button"
                className="header-add-col-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenColumnModal();
                }}
                title="Personalizar y agregar columnas (+)"
              >
                <Plus size={11} />
              </button>
            </span>
          );
        }

        return (
          <span
            key={col.id}
            className={`screener-th ${
              col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
            } ${isPinnedSym ? 'sticky-sym' : ''}`}
            onClick={() => onSort(col.id)}
            title={col.tooltip}
          >
            <span className="truncate">{col.shortLabel || col.label}</span>
            {isSorted ? (
              sortDirection === 'asc' ? (
                <ArrowUp size={11} className="shrink-0" />
              ) : (
                <ArrowDown size={11} className="shrink-0" />
              )
            ) : (
              <ArrowUpDown size={10} className="dim-sort shrink-0" />
            )}
          </span>
        );
      })}
    </div>
  );
});

ScannerTableHeader.displayName = 'ScannerTableHeader';
