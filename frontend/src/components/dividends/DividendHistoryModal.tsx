import React, { useEffect, useState } from 'react';
import './dividends.css';
import {
  X,
  DollarSign,
  TrendingUp,
  Calendar,
  Layers,
  ExternalLink,
  Plus,
} from 'lucide-react';
import { fetchSymbolDividendHistory } from '../../services/dividendApi';
import { useMarket } from '../../context/MarketContext';
import type { DividendHistoryResponse } from '../../types/dividend';

interface DividendHistoryModalProps {
  symbol: string | null;
  onClose: () => void;
}

export const DividendHistoryModal: React.FC<DividendHistoryModalProps> = ({
  symbol,
  onClose,
}) => {
  const { setActiveSymbol, addCompareSymbol, setActiveTab } = useMarket();
  const [data, setData] = useState<DividendHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!symbol) return;

    let isMounted = true;
    setLoading(true);
    setError(null);

    fetchSymbolDividendHistory(symbol)
      .then((res) => {
        if (isMounted) setData(res);
      })
      .catch((err) => {
        if (isMounted) setError(err.message || 'Error cargando historial de dividendos');
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [symbol]);

  if (!symbol) return null;

  const handleOpenChart = () => {
    const target = data?.bybit_symbol || `${symbol}USDT`;
    setActiveSymbol(target);
    setActiveTab('chart');
    onClose();
  };

  const handleAddToCompare = () => {
    const target = data?.bybit_symbol || `${symbol}USDT`;
    addCompareSymbol(target, 'bybit');
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="dividend-modal-card" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="dividend-modal-header">
          <div className="dividend-modal-title-left">
            <div className="div-icon-circle">
              <DollarSign size={18} color="#10B981" />
            </div>
            <div>
              <div className="div-title-row">
                <span className="div-symbol">{symbol}</span>
                {data?.bybit_symbol && (
                  <span className="badge-bybit-live">
                    Bybit: {data.bybit_symbol}
                  </span>
                )}
                {data?.bingx_symbol && (
                  <span className="badge-bingx-live">
                    BingX: {data.bingx_symbol}
                  </span>
                )}
              </div>
              <span className="div-subtitle">
                {data?.company_name || 'Historial de Dividendos y Distribuciones'}
              </span>
            </div>
          </div>

          <div className="dividend-modal-actions">
            {data?.bybit_symbol && (
              <>
                <button
                  className="chip-btn"
                  onClick={handleAddToCompare}
                  title="Agregar al Comparador de Funding"
                >
                  <Plus size={12} />
                  <span>Comparador</span>
                </button>
                <button
                  className="chip-btn active"
                  onClick={handleOpenChart}
                  title="Abrir gráfico interactivo"
                >
                  <ExternalLink size={12} />
                  <span>Ver Gráfico</span>
                </button>
              </>
            )}
            <button className="icon-btn" onClick={onClose} title="Cerrar (Esc)">
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="dividend-modal-body">
          {loading ? (
            <div className="state-center">
              <div className="spinner" />
              <span>Consultando registros de dividendos...</span>
            </div>
          ) : error ? (
            <div className="state-center text-error">
              <p>{error}</p>
            </div>
          ) : data ? (
            <>
              {/* Metric Summary Cards */}
              <div className="dividend-metrics-grid">
                <div className="dividend-metric-card">
                  <div className="div-m-label">
                    <DollarSign size={13} color="var(--accent-green)" />
                    <span>Dividendo Anualizado</span>
                  </div>
                  <div className="div-m-value">
                    {data.annualized_amount !== null && data.annualized_amount !== undefined
                      ? `$${data.annualized_amount.toFixed(2)}`
                      : '-'}
                  </div>
                  <span className="div-m-hint">Por acción / año</span>
                </div>

                <div className="dividend-metric-card">
                  <div className="div-m-label">
                    <TrendingUp size={13} color="var(--accent-blue)" />
                    <span>Dividend Yield Estimado</span>
                  </div>
                  <div className="div-m-value">
                    {data.current_yield_pct !== null && data.current_yield_pct !== undefined
                      ? `${data.current_yield_pct.toFixed(2)}%`
                      : '-'}
                  </div>
                  <span className="div-m-hint">Rendimiento anual</span>
                </div>

                <div className="dividend-metric-card">
                  <div className="div-m-label">
                    <Calendar size={13} color="var(--accent-yellow)" />
                    <span>Frecuencia</span>
                  </div>
                  <div className="div-m-value">{data.frequency || 'Quarterly'}</div>
                  <span className="div-m-hint">Periodicidad de pago</span>
                </div>

                <div className="dividend-metric-card">
                  <div className="div-m-label">
                    <Layers size={13} color="var(--accent-purple)" />
                    <span>Pagos Registrados</span>
                  </div>
                  <div className="div-m-value">{data.total_recorded_payments}</div>
                  <span className="div-m-hint">Eventos históricos</span>
                </div>
              </div>

              {/* Bar visualization of historical payments */}
              {data.history.length > 0 && (
                <div className="dividend-bars-container">
                  <div className="dividend-section-title">
                    <span>Evolución de Pagos Recientes</span>
                  </div>
                  <div className="dividend-bars-chart">
                    {data.history.slice(0, 16).reverse().map((h, i) => {
                      const maxAmt = Math.max(...data.history.slice(0, 16).map((x) => x.amount)) || 1;
                      const barHeightPct = Math.max(15, (h.amount / maxAmt) * 100);
                      const yearLabel = h.ex_dividend_date.substring(2, 7);

                      return (
                        <div key={i} className="div-bar-col" title={`Ex: ${h.ex_dividend_date} | Monto: $${typeof h.amount === 'number' ? h.amount.toFixed(3) : '-'}`}>
                          <span className="div-bar-amt">${typeof h.amount === 'number' ? h.amount.toFixed(2) : '-'}</span>
                          <div className="div-bar-track">
                            <div
                              className="div-bar-fill"
                              style={{ height: `${barHeightPct}%` }}
                            />
                          </div>
                          <span className="div-bar-date">{yearLabel}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* History Table */}
              <div className="dividend-history-table-box">
                <div className="dividend-section-title">
                  <span>Registro Detallado de Dividendos</span>
                </div>
                <div className="dividend-table-wrapper">
                  <table className="dividend-data-table">
                    <thead>
                      <tr>
                        <th>Fecha Ex-Div</th>
                        <th>Monto</th>
                        <th>Tipo</th>
                        <th>Fecha Anuncio</th>
                        <th>Fecha Registro</th>
                        <th>Fecha Pago</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.history.map((row, idx) => (
                        <tr key={idx}>
                          <td className="font-mono highlight">{row.ex_dividend_date}</td>
                          <td className="font-mono text-green font-bold">
                            ${typeof row.amount === 'number' ? row.amount.toFixed(4) : '-'}
                          </td>
                          <td>
                            <span className="badge-tag badge-cat">{row.dividend_type}</span>
                          </td>
                          <td className="font-mono text-muted">{row.announcement_date || '-'}</td>
                          <td className="font-mono text-muted">{row.record_date || '-'}</td>
                          <td className="font-mono text-muted">{row.payment_date || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
