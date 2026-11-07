import React, { useEffect, useState, useMemo } from 'react';
import type { CrossArbitrageItem, CrossArbitrageResponse, ExecutionMode } from '../../types';
import { fetchCrossArbitrage } from '../../services/api';
import { ArbitrageHeader } from './ArbitrageHeader';
import { ArbitrageStatsCards } from './ArbitrageStatsCards';
import { ArbitrageControlsBar } from './ArbitrageControlsBar';
import { ArbitrageTable, type SortField } from './ArbitrageTable';
import './ArbitragePage.css';

const ALL_EXCHANGES: { key: string; label: string }[] = [
  { key: 'bybit', label: 'Bybit' },
  { key: 'bingx', label: 'BingX' },
  { key: 'hyperliquid', label: 'Hyperliquid' },
  { key: 'binance', label: 'Binance' },
  { key: 'quantfury', label: 'Quantfury' },
];

export const ArbitragePage: React.FC = () => {
  const [data, setData] = useState<CrossArbitrageResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Core Simulation Controls
  const [capital, setCapital] = useState<number>(10000);
  const [leverage, setLeverage] = useState<number>(1);
  const [mode, setMode] = useState<ExecutionMode>('market');
  const [exchangePair, setExchangePair] = useState<string>('best_global');
  const [excludedExchanges, setExcludedExchanges] = useState<string[]>([]);
  const [category, setCategory] = useState<'all' | 'crypto' | 'stocks' | 'etfs'>('all');
  const [referralDiscount, setReferralDiscount] = useState<number>(45);

  // UI Filtering & Sorting
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortField, setSortField] = useState<SortField | null>('net_24h');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [showDetailedSpreads, setShowDetailedSpreads] = useState<boolean>(false);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [selectedItem, setSelectedItem] = useState<CrossArbitrageItem | null>(null);

  const fetchData = async (force: boolean = false) => {
    try {
      if (!data) {
        setLoading(true);
      } else {
        setRefreshing(true);
      }
      const json = await fetchCrossArbitrage(
        capital,
        leverage,
        mode,
        exchangePair,
        excludedExchanges,
        category,
        referralDiscount,
        force
      );
      setData(json);
      setError(null);
    } catch (err: any) {
      console.error('Error fetching cross-exchange arbitrage data:', err);
      setError(err?.message || 'Error al conectar con el backend de arbitraje');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData(false);
  }, [capital, leverage, mode, exchangePair, excludedExchanges, category, referralDiscount]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      fetchData(false);
    }, 15000);
    return () => clearInterval(interval);
  }, [autoRefresh, capital, leverage, mode, exchangePair, excludedExchanges, category, referralDiscount]);

  // Toggle exclusion of an exchange
  const toggleExchangeExclusion = (exKey: string) => {
    setExcludedExchanges((prev) => {
      if (prev.includes(exKey)) {
        return prev.filter((k) => k !== exKey);
      } else {
        // Prevent excluding all exchanges
        if (prev.length >= ALL_EXCHANGES.length - 2) return prev;
        return [...prev, exKey];
      }
    });
  };

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'desc' ? 'asc' : 'desc');
    } else {
      setSortField(field);
      setSortDirection(field === 'symbol' ? 'asc' : 'desc');
    }
  };

  const displayItems = useMemo(() => {
    if (!data?.items) return [];
    let items = [...data.items];

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      items = items.filter(
        (it) =>
          it.canonical_symbol.toLowerCase().includes(q) ||
          it.asset_name.toLowerCase().includes(q) ||
          it.long_leg.symbol.toLowerCase().includes(q) ||
          it.short_leg.symbol.toLowerCase().includes(q)
      );
    }

    if (!sortField) return items;

    return items.sort((a, b) => {
      let valA: any = 0;
      let valB: any = 0;
      switch (sortField) {
        case 'symbol':
          valA = a.canonical_symbol;
          valB = b.canonical_symbol;
          return sortDirection === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
        case 'funding_spread':
          valA = a.funding_spread_apr_pct;
          valB = b.funding_spread_apr_pct;
          break;
        case 'basis':
          valA = a.basis_in_pct;
          valB = b.basis_in_pct;
          break;
        case 'fee':
          valA = a.fee_total_usd;
          valB = b.fee_total_usd;
          break;
        case 'net_24h':
          valA = a.total_net_24h_usd;
          valB = b.total_net_24h_usd;
          break;
        case 'net_72h':
          valA = a.total_net_72h_usd;
          valB = b.total_net_72h_usd;
          break;
        case 'breakeven':
          valA = a.breakeven_hours;
          valB = b.breakeven_hours;
          break;
        default:
          return 0;
      }
      return sortDirection === 'asc' ? valA - valB : valB - valA;
    });
  }, [data, searchQuery, sortField, sortDirection]);

  // Summary Stats
  const stats = useMemo(() => {
    if (!data?.items || data.items.length === 0) {
      return { total: 0, profitable24h: 0, bestItem: null };
    }
    const prof24 = data.items.filter((it) => it.is_profitable_24h).length;
    return {
      total: data.items.length,
      profitable24h: prof24,
      bestItem: data.items[0],
    };
  }, [data]);

  return (
    <div className="arbitrage-container">
      {/* Header Banner & Mode Selector */}
      <ArbitrageHeader mode={mode} setMode={setMode} />

      {/* Quick Stats Grid */}
      <ArbitrageStatsCards stats={stats} mode={mode} />

      {/* Interactive Controls Bar */}
      <ArbitrageControlsBar
        capital={capital}
        setCapital={setCapital}
        referralDiscount={referralDiscount}
        setReferralDiscount={setReferralDiscount}
        leverage={leverage}
        setLeverage={setLeverage}
        exchangePair={exchangePair}
        setExchangePair={setExchangePair}
        allExchanges={ALL_EXCHANGES}
        excludedExchanges={excludedExchanges}
        toggleExchangeExclusion={toggleExchangeExclusion}
        category={category}
        setCategory={setCategory}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        showDetailedSpreads={showDetailedSpreads}
        setShowDetailedSpreads={setShowDetailedSpreads}
        autoRefresh={autoRefresh}
        setAutoRefresh={setAutoRefresh}
        loading={loading}
        refreshing={refreshing}
        onRefresh={() => fetchData(true)}
      />

      {/* Main Sortable Table & Execution Modal */}
      <ArbitrageTable
        items={displayItems}
        loading={loading}
        hasData={Boolean(data)}
        error={error}
        sortField={sortField}
        sortDirection={sortDirection}
        onSort={handleSort}
        showDetailedSpreads={showDetailedSpreads}
        selectedItemId={selectedItem?.id || null}
        onToggleExpand={(item) => setSelectedItem(selectedItem?.id === item.id ? null : item)}
        capital={capital}
        leverage={leverage}
        mode={mode}
      />
    </div>
  );
};
