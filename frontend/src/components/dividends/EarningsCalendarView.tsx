import React, { useState, useEffect, useMemo } from 'react';
import { TrendingUp, RefreshCw, Search, Calendar, AlertCircle, Clock } from 'lucide-react';
import { fetchEarningsCalendar } from '../../services/dividendApi';
import { useMarket } from '../../context/MarketContext';
import type { EarningsEvent } from '../../types/dividend';

export const EarningsCalendarView: React.FC = () => {
  const [events, setEvents] = useState<EarningsEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const { setActiveSymbol, setActiveTab } = useMarket();

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchEarningsCalendar();
      setEvents(data);
    } catch (err: any) {
      setError(err?.message || 'Error al cargar calendario de resultados');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredEvents = useMemo(() => {
    if (!searchTerm.trim()) return events;
    const q = searchTerm.toUpperCase().trim();
    return events.filter((e) => e.shortName.toUpperCase().includes(q));
  }, [events, searchTerm]);

  // Group by Date
  const groupedByDate = useMemo(() => {
    const groups: { dateLabel: string; events: EarningsEvent[] }[] = [];
    const dateMap = new Map<string, EarningsEvent[]>();

    const sorted = [...filteredEvents].sort((a, b) => a.date - b.date);

    for (const ev of sorted) {
      const d = new Date(ev.date);
      const dateKey = d.toLocaleDateString('es-ES', {
        weekday: 'long',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      const label = dateKey.charAt(0).toUpperCase() + dateKey.slice(1);

      if (!dateMap.has(label)) {
        dateMap.set(label, []);
        groups.push({ dateLabel: label, events: dateMap.get(label)! });
      }
      dateMap.get(label)!.push(ev);
    }

    return groups;
  }, [filteredEvents]);

  const handleSelectSymbol = (sym: string) => {
    const clean = sym.split('.')[0].toUpperCase();
    setActiveSymbol(`${clean}USDT`);
    setActiveTab('chart');
  };

  const formatSession = (hour: number): string => {
    if (hour === 1) return 'Antes de apertura';
    if (hour === 2) return 'Después del cierre';
    if (hour === 0) return 'Horario por confirmar';
    return `${hour}:00 UTC`;
  };

  return (
    <div className="earnings-calendar-container">
      {/* Header controls */}
      <div className="earnings-header">
        <div className="earnings-title-area">
          <div className="flex items-center gap-2">
            <TrendingUp className="text-accent" size={20} />
            <h2 className="text-xl font-bold text-primary">Calendario de Resultados Corporativos (Earnings)</h2>
          </div>
          <span className="earnings-subtitle text-muted">
            Reportes trimestrales de beneficios por acción (BPA / EPS) y estimaciones de consenso
          </span>
        </div>

        <div className="earnings-actions">
          {/* Search box */}
          <div className="search-box">
            <Search size={14} className="text-muted" />
            <input
              type="text"
              placeholder="Buscar símbolo (ej. AAPL, NVDA, VFS)..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="earnings-search-input"
            />
          </div>

          {/* Reload button */}
          <button
            className="sync-btn"
            onClick={loadData}
            disabled={loading}
            title="Actualizar resultados"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>{loading ? 'Cargando...' : 'Actualizar'}</span>
          </button>
        </div>
      </div>

      {/* Content Area */}
      {error && (
        <div className="earnings-error-banner">
          <AlertCircle size={16} />
          <span>{error}</span>
          <button onClick={loadData} className="retry-btn">Reintentar</button>
        </div>
      )}

      {loading && events.length === 0 ? (
        <div className="earnings-loading-state">
          <RefreshCw size={32} className="animate-spin text-accent" />
          <p>Cargando calendario de resultados...</p>
        </div>
      ) : groupedByDate.length === 0 ? (
        <div className="earnings-empty-state">
          <Calendar size={40} className="text-muted mb-2" />
          <p className="font-semibold text-primary">No se encontraron reportes de resultados</p>
          <p className="text-muted text-sm">Prueba ajustando el término de búsqueda.</p>
        </div>
      ) : (
        <div className="earnings-groups-list">
          {groupedByDate.map((group) => (
            <div key={group.dateLabel} className="earnings-date-group">
              <div className="earnings-date-header">
                <Calendar size={15} className="text-accent" />
                <span className="font-bold">{group.dateLabel}</span>
                <span className="count-tag">{group.events.length} empresas</span>
              </div>

              <div className="earnings-table-wrapper">
                <table className="earnings-table">
                  <thead>
                    <tr>
                      <th className="col-symbol">Símbolo</th>
                      <th className="col-time">Horario de Publicación</th>
                      <th className="col-estimate text-right">Pronóstico BPA (EPS)</th>
                      <th className="col-actual text-right">BPA Real</th>
                      <th className="col-diff text-right">Sorpresa / Desvío</th>
                      <th className="col-currency text-center">Moneda</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.events.map((ev) => {
                      const baseSym = ev.shortName.split('.')[0];
                      const hasActual = ev.epsActual != null;
                      const hasEstimate = ev.epsEstimate != null;
                      const diff = hasActual && hasEstimate ? ev.epsActual! - ev.epsEstimate! : null;

                      return (
                        <tr key={ev.id} className="earnings-row">
                          <td className="col-symbol symbol-cell">
                            <button
                              className="symbol-badge-link"
                              onClick={() => handleSelectSymbol(baseSym)}
                              title={`Ver gráfico de ${baseSym}`}
                            >
                              <span className="font-bold text-accent">{baseSym}</span>
                              <span className="exchange-tag text-xs font-mono">{ev.shortName}</span>
                            </button>
                          </td>

                          <td className="col-time time-cell font-mono text-muted">
                            <div className="time-cell-box">
                              <Clock size={12} className="text-muted" />
                              <span>{formatSession(ev.hour)}</span>
                            </div>
                          </td>

                          <td className="col-estimate text-right font-mono font-bold text-secondary">
                            {hasEstimate
                              ? `${ev.epsEstimate! >= 0 ? '$' : '-$'}${Math.abs(ev.epsEstimate!).toFixed(2)}`
                              : '-'}
                          </td>

                          <td className="col-actual text-right font-mono font-bold">
                            {hasActual ? (
                              <span className={diff != null && diff >= 0 ? 'text-green' : 'text-red'}>
                                {ev.epsActual! >= 0 ? '$' : '-$'}{Math.abs(ev.epsActual!).toFixed(2)}
                              </span>
                            ) : (
                              <span className="text-muted font-normal">Por reportar</span>
                            )}
                          </td>

                          <td className="col-diff text-right font-mono">
                            {diff != null ? (
                              <span className={`diff-pill ${diff >= 0 ? 'up' : 'down'}`}>
                                {diff >= 0 ? '+' : ''}${diff.toFixed(2)}
                              </span>
                            ) : (
                              <span className="text-muted">-</span>
                            )}
                          </td>

                          <td className="col-currency text-center">
                            <span className="currency-tag font-mono">{ev.currency || 'USD'}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
