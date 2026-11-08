import React from 'react';
import {
  X,
  CheckSquare,
  Square,
  RotateCcw,
  Sliders,
  Tag,
  Radio,
  BarChart2,
  Database,
  ShieldCheck,
  HelpCircle,
} from 'lucide-react';
import {
  SCREENER_COLUMNS,
  SCREENER_COLUMN_GROUPS,
  DEFAULT_VISIBLE_COLUMNS,
  TIMEFRAME_COLUMN_PRESETS,
} from '../../constants/screenerColumns';
import type { ScreenerColumnId } from '../../types';

interface ColumnSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  visibleColumns: ScreenerColumnId[];
  onToggleColumn: (colId: ScreenerColumnId) => void;
  onSetVisibleColumns: (cols: ScreenerColumnId[]) => void;
}

export const ColumnSettingsModal: React.FC<ColumnSettingsModalProps> = ({
  isOpen,
  onClose,
  visibleColumns,
  onToggleColumn,
  onSetVisibleColumns,
}) => {
  if (!isOpen) return null;

  const handleSelectAll = () => {
    const allIds = SCREENER_COLUMNS.map((c) => c.id);
    onSetVisibleColumns(allIds);
  };

  const handleResetDefaults = () => {
    onSetVisibleColumns(DEFAULT_VISIBLE_COLUMNS);
  };

  const getGroupIcon = (groupId: string) => {
    switch (groupId) {
      case 'price':
        return <Tag size={14} color="var(--accent-blue)" />;
      case 'funding':
        return <Radio size={14} color="var(--bull-green)" />;
      case 'quality':
        return <ShieldCheck size={14} color="var(--accent-cyan)" />;
      case 'liquidity':
        return <BarChart2 size={14} color="var(--accent-amber)" />;
      case 'historical':
        return <Database size={14} color="var(--accent-purple)" />;
      default:
        return <Sliders size={14} />;
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="column-modal-container" onClick={(e) => e.stopPropagation()}>
        {/* Modal Header */}
        <div className="column-modal-header">
          <div className="column-modal-title">
            <Sliders size={18} color="var(--accent-blue)" />
            <span>Personalizar Columnas del Screener</span>
            <span className="column-active-count">
              ({visibleColumns.length} de {SCREENER_COLUMNS.length} activas)
            </span>
          </div>
          <button className="icon-btn" onClick={onClose} title="Cerrar modal">
            <X size={16} />
          </button>
        </div>

        {/* Modal Quick Actions & Timeframe Presets */}
        <div className="column-modal-actions flex flex-wrap gap-2 items-center">
          <button className="chip-btn" onClick={handleResetDefaults} title="Restablecer predeterminadas">
            <RotateCcw size={12} />
            <span>Predeterminadas ({DEFAULT_VISIBLE_COLUMNS.length})</span>
          </button>
          {TIMEFRAME_COLUMN_PRESETS.filter(p => p.id !== 'default').map(preset => (
            <button
              key={preset.id}
              className="chip-btn"
              onClick={() => onSetVisibleColumns(preset.columns)}
              title={preset.tooltip}
            >
              <span>{preset.shortLabel}</span>
            </button>
          ))}
          <button className="chip-btn" onClick={handleSelectAll} title="Activar todas las columnas">
            <CheckSquare size={12} />
            <span>Activar Todas ({SCREENER_COLUMNS.length})</span>
          </button>
        </div>

        {/* Column Groups List */}
        <div className="column-modal-body">
          {SCREENER_COLUMN_GROUPS.map((group) => {
            const groupCols = SCREENER_COLUMNS.filter((c) => c.group === group.id);
            if (groupCols.length === 0) return null;

            return (
              <div key={group.id} className="column-group-section">
                <div className="column-group-header">
                  {getGroupIcon(group.id)}
                  <span className="column-group-title">{group.label}</span>
                </div>

                <div className="column-checkbox-grid">
                  {groupCols.map((col) => {
                    const isChecked = visibleColumns.includes(col.id);
                    const isRequired = col.id === 'symbol'; // Symbol should not be easily disabled
                    const isBybitOnly = col.id === 'open_interest_value' || col.id === 'oi_vol_ratio' || col.id === 'volume_24h';

                    return (
                      <div
                        key={col.id}
                        className={`column-checkbox-item ${isChecked ? 'active' : ''}`}
                        onClick={() => {
                          if (!isRequired) onToggleColumn(col.id);
                        }}
                      >
                        <div className="checkbox-icon-wrap">
                          {isChecked ? (
                            <CheckSquare size={15} color="var(--accent-blue)" />
                          ) : (
                            <Square size={15} color="var(--text-muted)" />
                          )}
                        </div>
                        <div className="column-item-info">
                          <div className="column-item-label-row">
                            <span className="column-item-label">{col.label}</span>
                            <div className="flex items-center gap-1.5">
                              {col.defaultVisible && (
                                <span className="column-default-pill">Default</span>
                              )}
                              {isBybitOnly ? (
                                <span
                                  className="column-exchange-pill bybit"
                                  title="Dato provisto por la API de Bybit (BingX no dispone de API masiva de Open Interest)"
                                >
                                  Solo Bybit
                                </span>
                              ) : (
                                <span
                                  className="column-exchange-pill both"
                                  title="Soportado en Bybit y BingX"
                                >
                                  Bybit + BingX
                                </span>
                              )}
                            </div>
                          </div>
                          <span className="column-item-tooltip">{col.tooltip}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Modal Footer */}
        <div className="column-modal-footer">
          <span className="modal-footer-hint">
            <HelpCircle size={13} /> Tu selección se guarda automáticamente en tu navegador.
          </span>
          <button className="chip-btn active primary-btn" onClick={onClose}>
            <span>Listo</span>
          </button>
        </div>
      </div>
    </div>
  );
};
