import React from 'react';
import {
  X,
  Sliders,
  RotateCcw,
  CheckSquare,
  Square,
  ArrowUp,
  ArrowDown,
  Info,
} from 'lucide-react';
import {
  DIVIDEND_COLUMNS,
  DEFAULT_DIVIDEND_COLUMNS,
} from './dividendColumns';
import type { DividendColumnId } from '../../types/dividend';

interface DividendColumnSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  columnOrder: DividendColumnId[];
  onSetColumnOrder: (cols: DividendColumnId[]) => void;
  visibleColumns: DividendColumnId[];
  onToggleColumn: (colId: DividendColumnId) => void;
  onSetVisibleColumns: (cols: DividendColumnId[]) => void;
}

export const DividendColumnSettingsModal: React.FC<DividendColumnSettingsModalProps> = ({
  isOpen,
  onClose,
  columnOrder,
  onSetColumnOrder,
  visibleColumns,
  onToggleColumn,
  onSetVisibleColumns,
}) => {
  if (!isOpen) return null;

  const handleResetDefaults = () => {
    onSetVisibleColumns(DEFAULT_DIVIDEND_COLUMNS);
    // Also reset order based on DIVIDEND_COLUMNS
    const defaultOrder = DIVIDEND_COLUMNS.map((c) => c.id);
    onSetColumnOrder(defaultOrder);
  };

  const handleSelectAll = () => {
    onSetVisibleColumns(DIVIDEND_COLUMNS.map((c) => c.id));
  };

  const moveColumn = (index: number, direction: 'up' | 'down') => {
    const newIndex = direction === 'up' ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= columnOrder.length) return;

    const updated = [...columnOrder];
    const [moved] = updated.splice(index, 1);
    updated.splice(newIndex, 0, moved);
    onSetColumnOrder(updated);
  };

  const colMap = new Map(DIVIDEND_COLUMNS.map((c) => [c.id, c]));

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="dividend-col-modal-card" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="dividend-col-modal-header">
          <div className="col-modal-title">
            <Sliders size={17} color="var(--accent-blue)" />
            <span>Personalizar y Ordenar Columnas</span>
            <span className="col-modal-pill">
              {visibleColumns.length} de {DIVIDEND_COLUMNS.length} visibles
            </span>
          </div>
          <button className="icon-btn" onClick={onClose} title="Cerrar modal">
            <X size={16} />
          </button>
        </div>

        {/* Quick Actions Bar */}
        <div className="dividend-col-modal-actions">
          <button className="chip-btn" onClick={handleResetDefaults} title="Restablecer a configuración por defecto">
            <RotateCcw size={12} />
            <span>Predeterminadas ({DEFAULT_DIVIDEND_COLUMNS.length})</span>
          </button>
          <button className="chip-btn" onClick={handleSelectAll} title="Mostrar todas las columnas disponibles">
            <CheckSquare size={12} />
            <span>Activar Todas</span>
          </button>
        </div>

        <div className="dividend-col-modal-hint">
          <Info size={13} color="var(--accent-blue)" style={{ flexShrink: 0 }} />
          <span>
            Usa las casillas para mostrar/ocultar columnas y las flechas (↑ / ↓) para reorganizar su posición horizontal en la tabla.
          </span>
        </div>

        {/* Columns Reorderable List */}
        <div className="dividend-col-list">
          {columnOrder.map((colId, index) => {
            const col = colMap.get(colId);
            if (!col) return null;
            const isVisible = visibleColumns.includes(colId);

            return (
              <div
                key={colId}
                className={`dividend-col-item ${isVisible ? 'is-active' : 'is-inactive'}`}
              >
                <div
                  className="col-item-left"
                  onClick={() => onToggleColumn(colId)}
                >
                  <button className="check-icon-btn">
                    {isVisible ? (
                      <CheckSquare size={16} color="var(--accent-blue)" />
                    ) : (
                      <Square size={16} color="var(--text-muted)" />
                    )}
                  </button>
                  <div className="col-item-info">
                    <span className="col-item-label font-bold">{col.label}</span>
                    {col.description && (
                      <span className="col-item-desc text-muted">{col.description}</span>
                    )}
                  </div>
                </div>

                <div className="col-item-order-btns">
                  <button
                    className="order-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      moveColumn(index, 'up');
                    }}
                    disabled={index === 0}
                    title="Mover columna a la izquierda"
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    className="order-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      moveColumn(index, 'down');
                    }}
                    disabled={index === columnOrder.length - 1}
                    title="Mover columna a la derecha"
                  >
                    <ArrowDown size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="dividend-col-modal-footer">
          <span className="footer-save-note">
            💾 Tu configuración de columnas y orden se guarda automáticamente en tu navegador.
          </span>
          <button className="chip-btn active" onClick={onClose}>
            Listo
          </button>
        </div>
      </div>
    </div>
  );
};
