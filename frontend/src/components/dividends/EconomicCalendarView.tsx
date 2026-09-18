import React, { useState, useEffect, useMemo } from 'react';
import { Globe, RefreshCw, Filter, Calendar, AlertCircle } from 'lucide-react';
import { fetchEconomicCalendar } from '../../services/dividendApi';
import type { EconomicEvent } from '../../types/dividend';

const COUNTRY_FLAGS: Record<string, string> = {
  US: '🇺🇸',
  USA: '🇺🇸',
  JP: '🇯🇵',
  JAPAN: '🇯🇵',
  UK: '🇬🇧',
  GB: '🇬🇧',
  DE: '🇩🇪',
  GERMANY: '🇩🇪',
  EU: '🇪🇺',
  FR: '🇫🇷',
  CA: '🇨🇦',
  CN: '🇨🇳',
  AU: '🇦🇺',
};

export const EconomicCalendarView: React.FC = () => {
  const [events, setEvents] = useState<EconomicEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [countryFilter, setCountryFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchEconomicCalendar();
      setEvents(data);
    } catch (err: any) {
      setError(err?.message || 'Error al cargar datos económicos');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const countries = useMemo(() => {
    const set = new Set<string>();
    events.forEach((e) => {
      if (e.country) set.add(e.country);
    });
    return Array.from(set).sort();
  }, [events]);

  const filteredEvents = useMemo(() => {
    return events.filter((e) => {
      if (countryFilter !== 'all' && e.country !== countryFilter) return false;
      if (searchTerm) {
        const q = searchTerm.toLowerCase();
        const matchEvent = e.event?.toLowerCase().includes(q);
        const matchCountry = e.country?.toLowerCase().includes(q);
        if (!matchEvent && !matchCountry) return false;
      }
      return true;
    });
  }, [events, countryFilter, searchTerm]);

  // Group by Date formatted string
  const groupedByDate = useMemo(() => {
    const groups: { dateLabel: string; events: EconomicEvent[] }[] = [];
    const dateMap = new Map<string, EconomicEvent[]>();

    const sorted = [...filteredEvents].sort((a, b) => a.date - b.date);

    for (const ev of sorted) {
      const d = new Date(ev.date);
      const dateKey = d.toLocaleDateString('es-ES', {
        weekday: 'long',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      // Capitalize first letter
      const label = dateKey.charAt(0).toUpperCase() + dateKey.slice(1);

      if (!dateMap.has(label)) {
        dateMap.set(label, []);
        groups.push({ dateLabel: label, events: dateMap.get(label)! });
      }
      dateMap.get(label)!.push(ev);
    }

    return groups;
  }, [filteredEvents]);

  return (
    <div className="economic-calendar-container">
      {/* Header controls */}
      <div className="economic-header">
        <div className="economic-title-area">
          <div className="flex items-center gap-2">
            <Globe className="text-accent" size={20} />
            <h2 className="text-xl font-bold text-primary">Datos Económicos Globales</h2>
          </div>
          <span className="economic-subtitle text-muted">
            Monitoreo macroeconómico en tiempo real (Bancos Centrales, PMIs, Inflación, Empleo)
          </span>
        </div>

        <div className="economic-actions">
          {/* Search input */}
          <div className="search-box">
            <input
              type="text"
              placeholder="Buscar indicador o país..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="economic-search-input"
            />
          </div>

          {/* Country filter */}
          <div className="filter-box">
            <Filter size={14} className="text-muted" />
            <select
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              className="economic-select"
            >
              <option value="all">Todos los Países</option>
              {countries.map((c) => (
                <option key={c} value={c}>
                  {COUNTRY_FLAGS[c.toUpperCase()] || '🌐'} {c}
                </option>
              ))}
            </select>
          </div>

          {/* Reload button */}
          <button
            className="sync-btn"
            onClick={loadData}
            disabled={loading}
            title="Actualizar indicadores"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>{loading ? 'Cargando...' : 'Actualizar'}</span>
          </button>
        </div>
      </div>

      {/* Content Area */}
      {error && (
        <div className="economic-error-banner">
          <AlertCircle size={16} />
          <span>{error}</span>
          <button onClick={loadData} className="retry-btn">Reintentar</button>
        </div>
      )}

      {loading && events.length === 0 ? (
        <div className="economic-loading-state">
          <RefreshCw size={32} className="animate-spin text-accent" />
          <p>Cargando datos macroeconómicos globales...</p>
        </div>
      ) : groupedByDate.length === 0 ? (
        <div className="economic-empty-state">
          <Calendar size={40} className="text-muted mb-2" />
          <p className="font-semibold text-primary">No se encontraron eventos económicos</p>
          <p className="text-muted text-sm">Prueba ajustando los filtros de búsqueda o país.</p>
        </div>
      ) : (
        <div className="economic-groups-list">
          {groupedByDate.map((group) => (
            <div key={group.dateLabel} className="economic-date-group">
              <div className="economic-date-header">
                <Calendar size={15} className="text-accent" />
                <span className="font-bold">{group.dateLabel}</span>
                <span className="count-tag">{group.events.length} eventos</span>
              </div>

              <div className="economic-table-wrapper">
                <table className="economic-table">
                  <thead>
                    <tr>
                      <th className="col-country">País</th>
                      <th className="col-time">Hora (UTC)</th>
                      <th className="col-indicator">Indicador Macroeconómico</th>
                      <th className="col-forecast text-right">Pronóstico</th>
                      <th className="col-prev text-right">Anterior</th>
                      <th className="col-unit text-center">Unidad</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.events.map((ev) => {
                      const d = new Date(ev.date);
                      const timeStr = d.toLocaleTimeString('es-ES', {
                        hour: '2-digit',
                        minute: '2-digit',
                        timeZone: 'UTC',
                      });
                      const flag = COUNTRY_FLAGS[ev.countryCodeIso?.toUpperCase()] ||
                                   COUNTRY_FLAGS[ev.country?.toUpperCase()] || '🌐';

                      return (
                        <tr key={ev.id} className="economic-row">
                          <td className="col-country country-cell">
                            <div className="country-box">
                              <span className="country-flag">{flag}</span>
                              <span className="country-name font-medium">{ev.country}</span>
                              <span className="country-iso text-muted font-mono">{ev.countryCodeIso}</span>
                            </div>
                          </td>
                          <td className="col-time time-cell font-mono text-muted">
                            {timeStr} UTC
                          </td>
                          <td className="col-indicator event-cell font-semibold text-primary">
                            {ev.event}
                          </td>
                          <td className="col-forecast text-right font-mono font-bold text-accent">
                            {ev.estimate != null ? `${ev.estimate} ${ev.unit || ''}` : '-'}
                          </td>
                          <td className="col-prev text-right font-mono text-secondary">
                            {ev.prev != null ? `${ev.prev} ${ev.unit || ''}` : '-'}
                          </td>
                          <td className="col-unit text-center">
                            <span className="unit-badge">{ev.unit || '-'}</span>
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
