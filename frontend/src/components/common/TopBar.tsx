import React from 'react';
import {
  Search,
  CandlestickChart,
  TableProperties,
  LineChart,
  PanelRightClose,
  PanelRightOpen,
  Activity,
  Calendar,
  Bot,
  Zap,
} from 'lucide-react';
import { useMarket } from '../../context/MarketContext';
import { TIMEFRAME_OPTIONS } from '../../constants/timeframes';
import { SyncStatusBadge } from './SyncStatusBadge';
import { DelistingAlertBadge } from './DelistingAlertBadge';

export const TopBar: React.FC = () => {
  const {
    activeSymbol,
    activeInstrument,
    timeframe,
    setTimeframe,
    activeTab,
    setActiveTab,
    showSubChart,
    toggleSubChart,
    showWatchlist,
    toggleWatchlist,
    openSearch,
  } = useMarket();

  const isBingX = activeInstrument?.exchange?.toLowerCase() === 'bingx' || activeSymbol.includes('-');
  const hasCleanDisplayName = Boolean(
    activeInstrument?.display_name &&
      (activeInstrument.symbol.startsWith('NCSK') ||
        activeInstrument.symbol.startsWith('NC') ||
        activeInstrument.display_name !== activeInstrument.symbol)
  );
  const primarySymbol = hasCleanDisplayName ? (activeInstrument?.display_name as string) : activeSymbol;

  return (
    <header className="topbar">
      <div className="topbar-left">
        {/* Symbol Search Trigger Button */}
        <button className="symbol-button" onClick={openSearch} title="Buscar activo (Ctrl + K)">
          <Search size={15} color="var(--text-secondary)" />
          <div className="flex items-center gap-1.5">
            <span className="symbol-name">{primarySymbol}</span>
          </div>
          <span
            className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider ${
              isBingX
                ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30'
                : 'bg-yellow-500/15 text-yellow-400 border border-yellow-500/30'
            }`}
          >
            {isBingX ? 'BingX' : 'Bybit'}
          </span>
          {activeInstrument?.symbol_type && activeInstrument.symbol_type !== 'uncategorized' && (
            <span className={`badge-type-label ${activeInstrument.symbol_type.toLowerCase()}`}>
              {activeInstrument.symbol_type}
            </span>
          )}
        </button>

        <div className="topbar-divider" />

        {/* Timeframe Selector Group (Shown in chart mode) */}
        {activeTab === 'chart' && (
          <div className="timeframe-group">
            {TIMEFRAME_OPTIONS.map((tf) => (
              <button
                key={tf.value}
                className={`tf-btn ${timeframe === tf.value ? 'active' : ''}`}
                onClick={() => setTimeframe(tf.value)}
                title={tf.description}
              >
                {tf.label}
              </button>
            ))}
          </div>
        )}

        {activeTab === 'chart' && <div className="topbar-divider" />}

        {/* Indicators / Sub-pane Toggle */}
        {activeTab === 'chart' && (
          <button
            className={`tab-btn ${showSubChart ? 'active' : ''}`}
            onClick={toggleSubChart}
            title="Mostrar / Ocultar Subgráfico de Funding Rate"
          >
            <Activity size={14} color={showSubChart ? 'var(--accent-blue)' : 'var(--text-secondary)'} />
            <span>Funding Rate Subpanel</span>
          </button>
        )}
      </div>

      {/* Center/Right Tabs & Watchlist Toggle */}
      <div className="topbar-right">
        <nav className="topbar-tabs">
          <button
            className={`tab-btn ${activeTab === 'chart' ? 'active' : ''}`}
            onClick={() => setActiveTab('chart')}
          >
            <CandlestickChart size={14} />
            <span>Gráfico</span>
          </button>

          <button
            className={`tab-btn ${activeTab === 'compare' ? 'active' : ''}`}
            onClick={() => setActiveTab('compare')}
            title="Superponer y comparar Funding Rates entre varios activos"
          >
            <LineChart size={14} />
            <span>Comparador Funding</span>
          </button>

          <button
            className={`tab-btn ${activeTab === 'scanner' ? 'active' : ''}`}
            onClick={() => setActiveTab('scanner')}
            title="Escáner de oportunidades de Funding Rate y APR"
          >
            <TableProperties size={14} />
            <span>Funding Scanner</span>
          </button>

          <button
            className={`tab-btn ${activeTab === 'arbitrage' ? 'active' : ''}`}
            onClick={() => setActiveTab('arbitrage')}
            title="Arbitraje delta-neutral de Funding Rate entre múltiples exchanges (QF, Bybit, BingX, Hyperliquid, Binance)"
          >
            <Zap size={14} color={activeTab === 'arbitrage' ? '#f59e0b' : undefined} />
            <span>Arbitraje General</span>
          </button>

          <button
            className={`tab-btn ${activeTab === 'dividends' ? 'active' : ''}`}
            onClick={() => setActiveTab('dividends')}
            title="Calendario e histórico institucional de dividendos (estilo Thinkorswim)"
          >
            <Calendar size={14} />
            <span>Dividendos</span>
          </button>

          <button
            className={`tab-btn ${activeTab === 'backtest' ? 'active' : ''}`}
            onClick={() => setActiveTab('backtest')}
            title="Backtesting cuantitativo de estrategias de grilla (Grid Trading)"
          >
            <Bot size={14} />
            <span>Grid Backtest</span>
          </button>
        </nav>

        {/* Advance delisting warning alerts from BingX & Bybit */}
        <DelistingAlertBadge />

        {/* Real-time automated data pipeline sync status */}
        <SyncStatusBadge />

        <button
          onClick={toggleWatchlist}
          className={`tab-btn ${showWatchlist ? 'active' : ''}`}
          title={showWatchlist ? 'Ocultar Watchlist' : 'Mostrar Watchlist'}
        >
          {showWatchlist ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
          <span>Watchlist</span>
        </button>
      </div>
    </header>
  );
};
