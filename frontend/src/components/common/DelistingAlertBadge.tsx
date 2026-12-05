import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Bell, ExternalLink, RefreshCw, Clock, Ban } from 'lucide-react';
import {
  fetchDelistingAnnouncements,
  type DelistingAnnouncementsResponse,
} from '../../services/api';

function formatLocalDateTime(iso: string | null): string {
  if (!iso) return '-';
  try {
    const d = new Date(iso);
    return d.toLocaleString('es-AR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    return iso;
  }
}

export const DelistingAlertBadge: React.FC = () => {
  const [data, setData] = useState<DelistingAnnouncementsResponse | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  const loadAlerts = async (force = false) => {
    try {
      if (force) setRefreshing(true);
      const res = await fetchDelistingAnnouncements(force);
      setData(res);
    } catch {
      // Ignore background poll errors
    } finally {
      if (force) setRefreshing(false);
    }
  };

  useEffect(() => {
    loadAlerts(false);
    const interval = setInterval(() => loadAlerts(false), 300000); // every 5 min
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const upcomingCount = data?.upcoming_count || 0;
  const closeOnlyCount = data?.close_only_count || 0;
  const items = data?.items || [];

  const upcomingSymbolsCount = items
    .filter((i) => i.phase === 'upcoming' || i.phase === 'close_only')
    .reduce((sum, i) => sum + i.symbols.length, 0);

  return (
    <div className="relative" ref={popoverRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`tab-btn flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold transition-all ${
          closeOnlyCount > 0
            ? 'bg-red-500/20 text-red-300 border border-red-500/50 animate-pulse'
            : upcomingCount > 0
            ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40'
            : 'text-gray-400 hover:text-gray-200'
        }`}
        title={
          upcomingCount > 0
            ? `Alertas anticipadas de desliste: ${upcomingSymbolsCount} activos afectados próximamente`
            : 'Monitor de anuncios y retiros de desliste (BingX / Bybit / Quantfury)'
        }
      >
        {upcomingCount > 0 ? (
          <AlertTriangle size={14} className={closeOnlyCount > 0 ? 'text-red-400' : 'text-amber-400'} />
        ) : (
          <Bell size={14} />
        )}
        <span>
          {upcomingCount > 0
            ? `Deslistes (${upcomingSymbolsCount})`
            : 'Avisos'}
        </span>
      </button>

      {isOpen && (
        <div
          className="absolute right-0 mt-2 w-[430px] max-w-[92vw] rounded-lg border border-[#2a2e39] bg-[#131722] shadow-2xl z-50 overflow-hidden"
          style={{ maxHeight: '75vh', display: 'flex', flexDirection: 'column' }}
        >
          <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[#2a2e39] bg-[#1a1f2e]">
            <div className="flex items-center gap-2">
              <AlertTriangle size={15} className="text-amber-400" />
              <span className="text-xs font-bold text-gray-100 uppercase tracking-wider">
                Alertas Oficiales de Desliste
              </span>
            </div>
            <button
              type="button"
              onClick={() => loadAlerts(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-white/5 hover:bg-white/10 text-gray-300 border border-white/10"
              title="Consultar ahora BingX Announcement Center y Bybit"
            >
              <RefreshCw size={11} className={refreshing ? 'animate-spin' : ''} />
              <span>Actualizar</span>
            </button>
          </div>

          <div className="overflow-y-auto p-2.5 space-y-2.5">
            {items.length === 0 ? (
              <div className="text-center py-6 text-xs text-gray-400">
                No hay anuncios de desliste recientes.
              </div>
            ) : (
              items.map((item, idx) => {
                const isCloseOnly = item.phase === 'close_only';
                const isUpcoming = item.phase === 'upcoming';
                const isDelisted = item.phase === 'delisted';

                return (
                  <div
                    key={`${item.url}-${idx}`}
                    className={`rounded-md p-2.5 border text-xs ${
                      isCloseOnly
                        ? 'bg-red-950/30 border-red-500/50'
                        : isUpcoming
                        ? 'bg-amber-950/25 border-amber-500/40'
                        : 'bg-[#1a1e29] border-[#2a2e39] opacity-80'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                            item.exchange === 'bingx'
                              ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                              : item.exchange === 'quantfury'
                              ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                              : 'bg-yellow-500/20 text-yellow-300 border border-yellow-500/30'
                          }`}
                        >
                          {item.exchange}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            isCloseOnly
                              ? 'bg-red-500/25 text-red-300'
                              : isUpcoming
                              ? 'bg-amber-500/25 text-amber-300'
                              : 'bg-gray-700/60 text-gray-300'
                          }`}
                        >
                          {isDelisted ? <Ban size={10} /> : <Clock size={10} />}
                          {isCloseOnly
                            ? 'SOLO CIERRE'
                            : isUpcoming
                            ? 'PROGRAMADO'
                            : isDelisted
                            ? 'DESLISTADO'
                            : 'AVISO'}
                        </span>
                        {item.countdown && (
                          <span className="text-[11px] font-mono font-semibold text-amber-200">
                            {item.countdown}
                          </span>
                        )}
                      </div>
                      {item.url && (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sky-400 hover:text-sky-300 shrink-0"
                          title="Abrir comunicado oficial"
                        >
                          <ExternalLink size={13} />
                        </a>
                      )}
                    </div>

                    <div className="text-[11px] font-medium text-gray-200 mb-1.5 leading-snug">
                      {item.title}
                    </div>

                    <div className="flex flex-wrap gap-1 mb-1.5">
                      {item.symbols.map((sym) => (
                        <span
                          key={sym}
                          className="px-1.5 py-0.5 rounded bg-black/30 border border-white/10 font-mono text-[10px] text-gray-100"
                        >
                          {sym}
                        </span>
                      ))}
                    </div>

                    {(item.close_only_at || item.scheduled_delist_at) && (
                      <div className="text-[10px] text-gray-400 font-mono flex flex-wrap gap-x-3 gap-y-0.5">
                        {item.close_only_at && (
                          <span>Solo-cierre (ART): {formatLocalDateTime(item.close_only_at)}</span>
                        )}
                        {item.scheduled_delist_at && (
                          <span>Cierre auto / Retiro (ART): {formatLocalDateTime(item.scheduled_delist_at)}</span>
                        )}
                      </div>
                    )}

                    {item.impacted_dividends && item.impacted_dividends.length > 0 && (
                      <div className="mt-1.5 pt-1.5 border-t border-white/10 text-[10px] text-amber-300">
                        <span className="font-bold">Dividendos próximos impactados: </span>
                        {item.impacted_dividends
                          .map((d) => `${d.symbol} (${d.ex_date}, $${d.amount.toFixed(2)})`)
                          .join(' · ')}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
