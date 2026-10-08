import React from 'react';
import { MarketProvider, useMarket } from './context/MarketContext';
import { TopBar } from './components/common/TopBar';
import { SearchModal } from './components/common/SearchModal';
import { CandleChart } from './components/chart/CandleChart';
import { SubChartPane } from './components/chart/SubChartPane';
import { Watchlist } from './components/watchlist/Watchlist';
import { FundingScanner } from './components/scanner/FundingScanner';
import { FundingComparator } from './components/compare/FundingComparator';
import { DividendCalendarPage } from './components/dividends/DividendCalendarPage';
import { GridBacktestPage } from './components/backtest/GridBacktestPage';
import { ArbitragePage } from './components/arbitrage/ArbitragePage';
import { useKlines } from './hooks/useKlines';
import { useFundingRates } from './hooks/useFundingRates';

const MainWorkspace: React.FC = () => {
  const {
    activeSymbol,
    activeExchange,
    category,
    timeframe,
    activeTab,
    showSubChart,
    showWatchlist,
  } = useMarket();

  // Data fetching hooks for active symbol
  const {
    klines,
    loading: loadingKlines,
    loadingMore: loadingMoreKlines,
    hasMoreHistory,
    loadMoreHistory,
  } = useKlines(activeSymbol, timeframe, category, activeExchange);
  const { fundingRates, loading: loadingFunding } = useFundingRates(
    activeSymbol,
    category,
    showSubChart,
    activeExchange
  );

  return (
    <div className="app-container">
      {/* Top Header Bar */}
      <TopBar />

      {/* Main Workspace Layout */}
      <div className="workspace-layout">
        {activeTab === 'chart' && (
          <main className="main-chart-area">
            {/* Primary Candlestick Chart with Volume & Drag-and-Drop */}
            <CandleChart
              data={klines}
              loading={loadingKlines}
              loadingMore={loadingMoreKlines}
              hasMoreHistory={hasMoreHistory}
              onLoadMore={loadMoreHistory}
            />

            {/* Sub-panel: Resizable Funding Rate with Weekend Dot Markers */}
            {showSubChart && (
              <SubChartPane data={fundingRates} loading={loadingFunding} />
            )}
          </main>
        )}

        {/* Multi-Asset Superimposed Funding Comparator */}
        {activeTab === 'compare' && <FundingComparator />}

        {/* Market Screener View */}
        {activeTab === 'scanner' && <FundingScanner />}

        {/* Institutional Dividend Calendar & History (Thinkorswim Style) */}
        {activeTab === 'dividends' && <DividendCalendarPage />}

        {/* Quantitative Grid Backtesting Engine */}
        {activeTab === 'backtest' && <GridBacktestPage />}

        {/* Delta-Neutral Funding Arbitrage Engine (QF vs Exchanges) */}
        {activeTab === 'arbitrage' && <ArbitragePage />}

        {/* Right Watchlist Sidebar (with ETF support, quick add, & drag-and-drop) */}
        {showWatchlist && <Watchlist />}
      </div>

      {/* Global Quick Search Modal */}
      <SearchModal />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <MarketProvider>
      <MainWorkspace />
    </MarketProvider>
  );
};

export default App;
