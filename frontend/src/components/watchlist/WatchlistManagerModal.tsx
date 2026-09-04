import React, { useState } from 'react';
import {
  X,
  Plus,
  Trash2,
  Edit2,
  Check,
  Download,
  Upload,
  FileText,
  Sliders,
  Star,
  Folder,
} from 'lucide-react';
import { useMarket } from '../../context/MarketContext';
import type { CustomWatchlist } from '../../types';

interface WatchlistManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const WatchlistManagerModal: React.FC<WatchlistManagerModalProps> = ({
  isOpen,
  onClose,
}) => {
  const {
    customWatchlists,
    createCustomWatchlist,
    updateCustomWatchlist,
    deleteCustomWatchlist,
    addSymbolsBatchToCustomWatchlist,
  } = useMarket();

  // Create form
  const [newListName, setNewListName] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  // Edit form state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');

  // Paste / Import symbols modal tab
  const [selectedListForImport, setSelectedListForImport] = useState<number | null>(null);
  const [pastedSymbols, setPastedSymbols] = useState('');
  const [importNotice, setImportNotice] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newListName.trim();
    if (!name) return;

    try {
      setIsCreating(true);
      await createCustomWatchlist(name);
      setNewListName('');
    } catch (err: any) {
      alert(err.message || 'Error al crear lista');
    } finally {
      setIsCreating(false);
    }
  };

  const handleStartEdit = (wl: CustomWatchlist) => {
    setEditingId(wl.id);
    setEditName(wl.name);
  };

  const handleSaveEdit = async (id: number) => {
    if (!editName.trim()) return;
    try {
      await updateCustomWatchlist(id, editName.trim());
      setEditingId(null);
    } catch (err: any) {
      alert(err.message || 'Error al actualizar nombre');
    }
  };

  const handleDelete = async (wl: CustomWatchlist) => {
    if (wl.is_default) return;
    if (confirm(`¿Seguro que deseas eliminar la lista '${wl.name}'?`)) {
      try {
        await deleteCustomWatchlist(wl.id);
      } catch (err: any) {
        alert(err.message || 'Error al eliminar lista');
      }
    }
  };

  const handleImportPasted = async () => {
    if (!selectedListForImport || !pastedSymbols.trim()) return;

    // Parse comma, space, newline separated symbols
    const tokens = pastedSymbols
      .split(/[\s,;\n]+/)
      .map((s) => s.trim().toUpperCase())
      .filter((s) => s.length > 0);

    if (tokens.length === 0) return;

    try {
      await addSymbolsBatchToCustomWatchlist(selectedListForImport, tokens);
      setImportNotice(`¡${tokens.length} activos agregados exitosamente!`);
      setPastedSymbols('');
      setTimeout(() => setImportNotice(null), 3500);
    } catch (err: any) {
      alert(err.message || 'Error al importar activos');
    }
  };

  // Export JSON Backup
  const handleExportBackup = () => {
    const dataStr = JSON.stringify(customWatchlists, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `backup_listas_funding_${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Import JSON Backup
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const content = event.target?.result as string;
        const parsed: CustomWatchlist[] = JSON.parse(content);
        if (!Array.isArray(parsed)) throw new Error('Formato de archivo inválido');

        for (const list of parsed) {
          if (list.name && list.name !== 'Favoritos') {
            try {
              await createCustomWatchlist(list.name, list.symbols || []);
            } catch (err) {
              // Ignore if exists
            }
          }
        }
        alert('¡Respaldo importado correctamente!');
      } catch (err: any) {
        alert('Error al leer archivo de respaldo: ' + err.message);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="watchlist-manager-modal" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="modal-header">
          <div className="modal-header-title">
            <Sliders size={18} color="var(--accent-blue)" />
            <span>Administrador de Listas de Seguimiento</span>
          </div>
          <button className="icon-btn" onClick={onClose} title="Cerrar">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {/* Create new list input */}
          <form className="create-list-form-row" onSubmit={handleCreate}>
            <input
              type="text"
              className="create-list-input"
              placeholder="Nombre de nueva lista (ej. TOP_VOLUMEN, TECH_STOCKS)..."
              value={newListName}
              onChange={(e) => setNewListName(e.target.value)}
              maxLength={50}
            />
            <button
              type="submit"
              className="chip-btn active primary-btn"
              disabled={isCreating || !newListName.trim()}
            >
              <Plus size={14} />
              <span>Crear Lista</span>
            </button>
          </form>

          {/* List of Custom Watchlists */}
          <div className="manager-lists-container">
            <span className="manager-section-title">
              Tus Listas Almacenadas en Base de Datos ({customWatchlists.length})
            </span>

            <div className="manager-lists-table">
              {customWatchlists.map((wl) => {
                const isEditing = editingId === wl.id;

                return (
                  <div key={wl.id} className="manager-list-row">
                    <div className="manager-list-col-name">
                      {wl.is_default ? (
                        <Star size={15} color="#F59E0B" fill="#F59E0B" />
                      ) : (
                        <Folder size={15} color="var(--accent-cyan)" />
                      )}

                      {isEditing ? (
                        <div className="manager-edit-name-wrap">
                          <input
                            type="text"
                            className="manager-edit-input"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            autoFocus
                          />
                          <button
                            className="icon-btn"
                            onClick={() => handleSaveEdit(wl.id)}
                            title="Guardar nombre"
                          >
                            <Check size={14} color="var(--bull-green)" />
                          </button>
                          <button
                            className="icon-btn"
                            onClick={() => setEditingId(null)}
                            title="Cancelar"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      ) : (
                        <span className="manager-list-name">
                          {wl.name}
                          {wl.is_default && (
                            <span className="default-pill">Por Defecto</span>
                          )}
                        </span>
                      )}
                    </div>

                    <div className="manager-list-col-count">
                      <span className="badge-tag badge-cat font-mono">
                        {wl.count} {wl.count === 1 ? 'activo' : 'activos'}
                      </span>
                    </div>

                    <div className="manager-list-col-actions">
                      <button
                        className="chip-btn"
                        onClick={() => {
                          setSelectedListForImport(wl.id);
                          setImportNotice(null);
                        }}
                        title="Pegar / Importar lista de tickers"
                      >
                        <FileText size={12} />
                        <span>Pegar Tickers</span>
                      </button>

                      {!wl.is_default && (
                        <>
                          <button
                            className="icon-btn"
                            onClick={() => handleStartEdit(wl)}
                            title="Renombrar lista"
                          >
                            <Edit2 size={13} />
                          </button>
                          <button
                            className="icon-btn danger"
                            onClick={() => handleDelete(wl)}
                            title="Eliminar lista"
                          >
                            <Trash2 size={13} color="var(--bear-red)" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Paste Tickers Form (if a list is selected) */}
          {selectedListForImport && (
            <div className="paste-tickers-section">
              <div className="paste-header">
                <span className="paste-title">
                  Pegar símbolos a: <strong>{customWatchlists.find((w) => w.id === selectedListForImport)?.name}</strong>
                </span>
                <button
                  className="icon-btn"
                  onClick={() => setSelectedListForImport(null)}
                >
                  <X size={14} />
                </button>
              </div>

              <textarea
                className="paste-textarea"
                rows={3}
                placeholder="Pega aquí los símbolos separados por coma, espacio o renglón (ej: BTCUSDT, ETHUSDT, MARAUSDT, NVDAUSDT)..."
                value={pastedSymbols}
                onChange={(e) => setPastedSymbols(e.target.value)}
              />

              <div className="paste-actions">
                <button
                  className="chip-btn active primary-btn"
                  onClick={handleImportPasted}
                  disabled={!pastedSymbols.trim()}
                >
                  <Plus size={13} />
                  <span>Agregar a la lista</span>
                </button>
                {importNotice && (
                  <span className="import-success-pill">{importNotice}</span>
                )}
              </div>
            </div>
          )}

          {/* Backup / Restore Section */}
          <div className="manager-backup-row">
            <button className="chip-btn" onClick={handleExportBackup} title="Exportar todas las listas en JSON">
              <Download size={13} />
              <span>Exportar Respaldo (JSON)</span>
            </button>

            <label className="chip-btn cursor-pointer" title="Restaurar listas desde archivo JSON">
              <Upload size={13} />
              <span>Restaurar Respaldo</span>
              <input
                type="file"
                accept=".json"
                style={{ display: 'none' }}
                onChange={handleFileUpload}
              />
            </label>
          </div>
        </div>

        <div className="modal-footer">
          <span className="modal-footer-hint">
            Todas tus listas se sincronizan automáticamente con la base de datos PostgreSQL.
          </span>
          <button className="chip-btn active primary-btn" onClick={onClose}>
            <span>Listo</span>
          </button>
        </div>
      </div>
    </div>
  );
};
