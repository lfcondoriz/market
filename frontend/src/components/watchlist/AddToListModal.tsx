import React, { useState } from 'react';
import { X, Check, Plus, FolderPlus, Star, ShieldCheck } from 'lucide-react';
import { useMarket } from '../../context/MarketContext';

interface AddToListModalProps {
  symbol: string | null;
  isOpen: boolean;
  onClose: () => void;
}

export const AddToListModal: React.FC<AddToListModalProps> = ({
  symbol,
  isOpen,
  onClose,
}) => {
  const {
    customWatchlists,
    addSymbolToCustomWatchlist,
    removeSymbolFromCustomWatchlist,
    createCustomWatchlist,
  } = useMarket();

  const [newListName, setNewListName] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [loadingMap, setLoadingMap] = useState<Record<number, boolean>>({});

  if (!isOpen || !symbol) return null;

  const upperSymbol = symbol.toUpperCase();

  const handleToggle = async (watchlistId: number, currentlyInList: boolean) => {
    setLoadingMap((prev) => ({ ...prev, [watchlistId]: true }));
    try {
      if (currentlyInList) {
        await removeSymbolFromCustomWatchlist(watchlistId, upperSymbol);
      } else {
        await addSymbolToCustomWatchlist(watchlistId, upperSymbol);
      }
    } catch (err) {
      console.error('Error toggling symbol in watchlist:', err);
    } finally {
      setLoadingMap((prev) => ({ ...prev, [watchlistId]: false }));
    }
  };

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newListName.trim();
    if (!name) return;

    try {
      setIsCreating(true);
      await createCustomWatchlist(name, [upperSymbol]);
      setNewListName('');
    } catch (err: any) {
      alert(err.message || 'Error al crear lista');
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="add-to-list-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="modal-header-title">
            <FolderPlus size={18} color="var(--accent-blue)" />
            <span>Agregar <strong>{upperSymbol}</strong> a Listas</span>
          </div>
          <button className="icon-btn" onClick={onClose} title="Cerrar">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="lists-assignment-grid">
            {customWatchlists.map((wl) => {
              const isInList = wl.symbols.some((s) => s.toUpperCase() === upperSymbol);
              const isLoading = loadingMap[wl.id];

              return (
                <div
                  key={wl.id}
                  className={`list-assign-item ${isInList ? 'assigned' : ''}`}
                  onClick={() => !isLoading && handleToggle(wl.id, isInList)}
                >
                  <div className="list-assign-left">
                    <div className="list-icon-pill">
                      {wl.is_default ? (
                        <Star size={14} color="#F59E0B" fill="#F59E0B" />
                      ) : (
                        <FolderPlus size={14} color="var(--accent-cyan)" />
                      )}
                    </div>
                    <div className="list-assign-info">
                      <span className="list-assign-name">{wl.name}</span>
                      <span className="list-assign-count">
                        {wl.count} {wl.count === 1 ? 'activo' : 'activos'}
                      </span>
                    </div>
                  </div>

                  <div className={`assign-checkbox ${isInList ? 'checked' : ''}`}>
                    {isInList && <Check size={13} color="#ffffff" />}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Quick inline list creation */}
          <form className="create-list-inline-form" onSubmit={handleCreateList}>
            <input
              type="text"
              className="create-list-input"
              placeholder="Nueva lista (ej. DEFI, ALTAS_TASAS)..."
              value={newListName}
              onChange={(e) => setNewListName(e.target.value)}
              maxLength={50}
            />
            <button
              type="submit"
              className="chip-btn active"
              disabled={isCreating || !newListName.trim()}
            >
              <Plus size={13} />
              <span>Crear y Agregar</span>
            </button>
          </form>
        </div>

        <div className="modal-footer">
          <span className="modal-footer-hint">
            <ShieldCheck size={13} color="var(--bull-green)" />
            Guardado automático en base de datos PostgreSQL
          </span>
          <button className="chip-btn active primary-btn" onClick={onClose}>
            <span>Listo</span>
          </button>
        </div>
      </div>
    </div>
  );
};
