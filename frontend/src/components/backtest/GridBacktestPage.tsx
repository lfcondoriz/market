import React from 'react';
import { BarChart3, TrendingUp, ListOrdered, Download } from 'lucide-react';
import './GridBacktest.css';
import { useGridBacktest } from './hooks/useGridBacktest';
import { GridKpiCards } from './components/GridKpiCards';
import { GridSidebar } from './components/GridSidebar';
import { GridCandleChart } from './components/GridCandleChart';
import { GridEquityChart } from './components/GridEquityChart';
import { GridTradesTable } from './components/GridTradesTable';

export const GridBacktestPage: React.FC = () => {
  const {
    symbol,
    setSymbol,
    exchange,
    setExchange,
    interval,
    setInterval,
    minPrice,
    setMinPrice,
    maxPrice,
    setMaxPrice,
    gridLevels,
    setGridLevels,
    gridType,
    setGridType,
    usdBalance,
    setUsdBalance,
    makerFee,
    setMakerFee,
    takerFee,
    setTakerFee,
    startDateTime,
    setStartDateTime,
    evaluateUntilNow,
    setEvaluateUntilNow,
    endDateTime,
    setEndDateTime,
    activePreset,
    setActivePreset,
    applyDatePreset,
    autoCalculateBounds,
    viewMode,
    setViewMode,
    tradeLabelMode,
    setTradeLabelMode,
    visualTimeframe,
    setVisualTimeframe,
    loading,
    result,
    error,
    handleRunBacktest,
    handleExportCSV,
  } = useGridBacktest();

  return (
    <div className="grid-backtest-workspace">
      {/* Top Header / KPI Scorecards */}
      {result?.summary && <GridKpiCards summary={result.summary} />}

      {/* Main Split Layout: Left Controls + Right Workspace */}
      <div className="grid-main-split">
        {/* Left Settings Sidebar */}
        <GridSidebar
          symbol={symbol}
          setSymbol={setSymbol}
          exchange={exchange}
          setExchange={setExchange}
          interval={interval}
          setInterval={setInterval}
          setVisualTimeframe={setVisualTimeframe}
          gridType={gridType}
          setGridType={setGridType}
          startDateTime={startDateTime}
          setStartDateTime={setStartDateTime}
          endDateTime={endDateTime}
          setEndDateTime={setEndDateTime}
          evaluateUntilNow={evaluateUntilNow}
          setEvaluateUntilNow={setEvaluateUntilNow}
          minPrice={minPrice}
          setMinPrice={setMinPrice}
          maxPrice={maxPrice}
          setMaxPrice={setMaxPrice}
          gridLevels={gridLevels}
          setGridLevels={setGridLevels}
          usdBalance={usdBalance}
          setUsdBalance={setUsdBalance}
          makerFee={makerFee}
          setMakerFee={setMakerFee}
          takerFee={takerFee}
          setTakerFee={setTakerFee}
          activePreset={activePreset}
          setActivePreset={setActivePreset}
          applyDatePreset={applyDatePreset}
          autoCalculateBounds={autoCalculateBounds}
          handleRunBacktest={handleRunBacktest}
          loading={loading}
          error={error}
          startPrice={result?.summary?.start_price}
        />

        {/* Right Workspace: Tab Selector + Visualizations */}
        <main className="grid-content-area">
          {/* View Mode Bar */}
          <div className="grid-view-nav">
            <div className="grid-view-tabs">
              <button
                type="button"
                onClick={() => setViewMode('chart')}
                className={`grid-view-tab ${viewMode === 'chart' ? 'active' : ''}`}
              >
                <BarChart3 size={14} />
                <span>Velas & Grilla</span>
              </button>

              <button
                type="button"
                onClick={() => setViewMode('equity')}
                className={`grid-view-tab ${viewMode === 'equity' ? 'active' : ''}`}
              >
                <TrendingUp size={14} />
                <span>Curva de Capital (vs HODL)</span>
              </button>

              <button
                type="button"
                onClick={() => setViewMode('trades')}
                className={`grid-view-tab ${viewMode === 'trades' ? 'active' : ''}`}
              >
                <ListOrdered size={14} />
                <span>Órdenes Ejecutadas ({result?.trades.length || 0})</span>
              </button>
            </div>

            {viewMode === 'trades' && result && (
              <button
                type="button"
                onClick={handleExportCSV}
                className="grid-export-csv-btn"
              >
                <Download size={12} />
                <span>Exportar CSV</span>
              </button>
            )}
          </div>

          {/* Tab 1: Candlestick & Volume Chart with Grid Lines, Vertical Line & Trade Markers */}
          <div style={{ display: viewMode === 'chart' ? 'flex' : 'none', flexDirection: 'column', flex: 1, minHeight: 0 }}>
            <GridCandleChart
              symbol={symbol}
              exchange={exchange}
              visualTimeframe={visualTimeframe}
              setVisualTimeframe={setVisualTimeframe}
              interval={interval}
              startDateTime={startDateTime}
              setStartDateTime={setStartDateTime}
              endDateTime={endDateTime}
              evaluateUntilNow={evaluateUntilNow}
              result={result}
              tradeLabelMode={tradeLabelMode}
              setTradeLabelMode={setTradeLabelMode}
              onClearPreset={() => setActivePreset(null)}
            />
          </div>

          {/* Tab 2: Equity Curve Chart */}
          <div style={{ display: viewMode === 'equity' ? 'flex' : 'none', flexDirection: 'column', flex: 1, minHeight: 0 }}>
            <GridEquityChart equityCurve={result?.equity_curve || []} />
          </div>

          {/* Tab 3: Audit Trades Table (Paginated DataViewer Style) */}
          {viewMode === 'trades' && (
            <GridTradesTable trades={result?.trades || []} />
          )}
        </main>
      </div>
    </div>
  );
};

export default GridBacktestPage;
