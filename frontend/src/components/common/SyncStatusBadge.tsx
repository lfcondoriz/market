import React, { useEffect, useState, useRef } from 'react';
import { RefreshCw, CheckCircle2, AlertCircle, Clock, Zap, Database } from 'lucide-react';
import { fetchSyncStatus, triggerPipelineSync, type SyncStatusResponse } from '../../services/api';

export const SyncStatusBadge: React.FC = () => {
  const [data, setData] = useState<SyncStatusResponse | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [triggering, setTriggering] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  const loadStatus = async () => {
    try {
      const res = await fetchSyncStatus();
      setData(res);
    } catch {
      // Ignore network errors on background poll
    }
  };

  useEffect(() => {
    loadStatus();
    const interval = setInterval(loadStatus, 30000); // Poll every 30s
    return () => clearInterval(interval);
  }, []);

  // Close popover when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const handleManualSync = async (pipeline: string = 'funding') => {
    try {
      setTriggering(true);
      await triggerPipelineSync(pipeline, 'all');
      setTimeout(() => {
        loadStatus();
        setTriggering(false);
      }, 1500);
    } catch (err) {
      console.error('Error triggering sync:', err);
      setTriggering(false);
    }
  };

  // Determine aggregate state
  const isRunning =
    triggering ||
    Object.values(data?.health || {}).some((h) => h.last_status === 'running') ||
    data?.recent_runs.some((r) => r.status === 'running');

  const hasFailure = Object.values(data?.health || {}).some((h) => h.last_status === 'failed');

  const formatTimeAgo = (isoString?: string | null) => {
    if (!isoString) return 'Pendiente';
    const diff = (Date.now() - new Date(isoString).getTime()) / 1000;
    if (diff < 60) return 'hace segundos';
    if (diff < 3600) return `hace ${Math.floor(diff / 60)}m`;
    if (diff < 86400) return `hace ${Math.floor(diff / 3600)}h`;
    return `hace ${Math.floor(diff / 86400)}d`;
  };

  return (
    <div className="relative inline-block text-left" ref={popoverRef}>
      {/* Trigger Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium transition-all bg-[#1a1e29] hover:bg-[#252a38] border border-[#2a2e39] text-[#9ca3af]"
        title="Estado de los pipelines de ingesta automática de datos"
      >
        {isRunning ? (
          <>
            <RefreshCw size={12} className="animate-spin text-sky-400" />
            <span className="text-sky-300 font-semibold">Sincronizando...</span>
          </>
        ) : hasFailure ? (
          <>
            <AlertCircle size={12} className="text-amber-400" />
            <span className="text-amber-300">Pipeline Sync</span>
          </>
        ) : (
          <>
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span className="text-emerald-400 font-medium">Al día</span>
          </>
        )}
      </button>

      {/* Popover Dropdown */}
      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 rounded-lg bg-[#181c27] border border-[#2d3242] shadow-2xl p-3 z-50 text-xs">
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#2d3242]">
            <div className="flex items-center gap-1.5 font-semibold text-gray-200">
              <Database size={13} className="text-blue-400" />
              <span>Pipelines de Ingesta de Mercado</span>
            </div>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950/60 text-emerald-400 border border-emerald-800/40">
              Scheduler Activo
            </span>
          </div>

          {/* Exchanges Health Cards */}
          <div className="space-y-2 mb-3">
            {/* Bybit Funding */}
            <div className="flex items-center justify-between p-2 rounded bg-[#131620] border border-[#242938]">
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-yellow-400">Bybit Fondeo</span>
                  <span className="text-[10px] text-gray-400">
                    {formatTimeAgo(data?.health['funding:bybit']?.last_run_at || data?.health['funding:all']?.last_run_at)}
                  </span>
                </div>
                <div className="text-[10px] text-gray-400 mt-0.5">
                  Estado:{' '}
                  <span
                    className={
                      data?.health['funding:bybit']?.last_status === 'failed'
                        ? 'text-rose-400'
                        : 'text-emerald-400 font-medium'
                    }
                  >
                    {data?.health['funding:bybit']?.last_status || 'OK'}
                  </span>
                </div>
              </div>
              <CheckCircle2 size={14} className="text-emerald-400" />
            </div>

            {/* BingX Funding */}
            <div className="flex items-center justify-between p-2 rounded bg-[#131620] border border-[#242938]">
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-sky-400">BingX Fondeo</span>
                  <span className="text-[10px] text-gray-400">
                    {formatTimeAgo(data?.health['funding:bingx']?.last_run_at || data?.health['funding:all']?.last_run_at)}
                  </span>
                </div>
                <div className="text-[10px] text-gray-400 mt-0.5">
                  Estado:{' '}
                  <span
                    className={
                      data?.health['funding:bingx']?.last_status === 'failed'
                        ? 'text-rose-400'
                        : 'text-emerald-400 font-medium'
                    }
                  >
                    {data?.health['funding:bingx']?.last_status || 'OK'}
                  </span>
                </div>
              </div>
              <CheckCircle2 size={14} className="text-emerald-400" />
            </div>
          </div>

          {/* Automated Schedule Info */}
          <div className="p-2 rounded bg-[#131620]/60 border border-[#242938]/60 text-[10px] text-gray-400 space-y-1 mb-3">
            <div className="flex items-center gap-1 text-gray-300 font-medium">
              <Clock size={11} className="text-blue-400" />
              <span>Próximas Liquidaciones Automáticas:</span>
            </div>
            <div>• Fondeo 8h: 00:02, 08:02, 16:02 UTC</div>
            <div>• Barrido incremental: cada 1 hora</div>
            <div>• Catálogo de instrumentos: 00:05 UTC</div>
          </div>

          {/* Manual Trigger Buttons */}
          <div className="flex items-center gap-2 pt-1 border-t border-[#2d3242]">
            <button
              onClick={() => handleManualSync('funding')}
              disabled={isRunning}
              className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-medium text-[11px] transition-colors"
            >
              <RefreshCw size={11} className={isRunning ? 'animate-spin' : ''} />
              <span>Sincronizar Fondeo</span>
            </button>
            <button
              onClick={() => handleManualSync('instruments')}
              disabled={isRunning}
              className="flex items-center justify-center gap-1 py-1.5 px-2 rounded bg-[#242938] hover:bg-[#2e3448] disabled:opacity-50 text-gray-300 font-medium text-[11px] transition-colors"
              title="Sincronizar catálogo de instrumentos"
            >
              <Zap size={11} />
              <span>Catálogo</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
