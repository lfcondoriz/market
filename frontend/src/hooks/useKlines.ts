import { useState, useEffect } from 'react';
import { fetchKlines } from '../services/api';
import type { BybitCategory, KlinePoint, Timeframe } from '../types';

export function useKlines(
  symbol: string,
  timeframe: Timeframe = '1',
  category: BybitCategory = 'linear',
  exchange: string = 'bybit'
) {
  const [klines, setKlines] = useState<KlinePoint[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [hasMoreHistory, setHasMoreHistory] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!symbol) return;

    let isMounted = true;
    setHasMoreHistory(true);

    const loadKlines = async () => {
      try {
        setLoading(true);
        setError(null);
        // Load initial 2,000 candles for immediate context
        const res = await fetchKlines(symbol, timeframe, category, 2000, exchange);
        if (isMounted) {
          setKlines(res.data || []);
        }
      } catch (err: any) {
        if (isMounted) {
          console.error(`Error loading klines for ${symbol}:`, err);
          setError(err.message || 'Error cargando velas');
          setKlines([]);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    loadKlines();

    return () => {
      isMounted = false;
    };
  }, [symbol, timeframe, category, exchange]);

  const loadMoreHistory = async () => {
    if (loadingMore || !hasMoreHistory || klines.length === 0 || !symbol) return;

    try {
      setLoadingMore(true);
      const oldestCandle = klines[0];
      // Subtract 1 second to fetch the preceding batch
      const endDate = new Date((oldestCandle.time - 1) * 1000).toISOString();
      const res = await fetchKlines(symbol, timeframe, category, 1500, exchange, endDate);

      if (res.data && res.data.length > 0) {
        setKlines((prev) => {
          const prevTimes = new Set(prev.map((k) => k.time));
          const uniqueNew = res.data.filter((k) => !prevTimes.has(k.time));
          if (uniqueNew.length === 0) {
            setHasMoreHistory(false);
            return prev;
          }
          return [...uniqueNew, ...prev];
        });
      } else {
        setHasMoreHistory(false);
      }
    } catch (err) {
      console.error('Error fetching older klines:', err);
    } finally {
      setLoadingMore(false);
    }
  };

  return { klines, loading, loadingMore, hasMoreHistory, loadMoreHistory, error };
}
