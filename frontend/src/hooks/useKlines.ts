import { useState, useEffect, useCallback, useRef } from 'react';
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

  const klinesRef = useRef<KlinePoint[]>([]);
  klinesRef.current = klines;

  const loadingMoreRef = useRef(false);
  const hasMoreHistoryRef = useRef(true);
  hasMoreHistoryRef.current = hasMoreHistory;

  useEffect(() => {
    if (!symbol) return;

    let isMounted = true;
    hasMoreHistoryRef.current = true;
    setHasMoreHistory(true);
    loadingMoreRef.current = false;
    setLoadingMore(false);

    const loadKlines = async () => {
      try {
        setLoading(true);
        setError(null);
        // Load initial 1,500 candles for optimal 60fps performance without saturation
        const res = await fetchKlines(symbol, timeframe, category, 1500, exchange);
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

  const loadMoreHistory = useCallback(async () => {
    if (
      loadingMoreRef.current ||
      !hasMoreHistoryRef.current ||
      klinesRef.current.length === 0 ||
      !symbol
    ) {
      return;
    }

    try {
      loadingMoreRef.current = true;
      setLoadingMore(true);

      const oldestCandle = klinesRef.current[0];
      // Subtract 1 second to fetch the preceding batch
      const endDate = new Date((oldestCandle.time - 1) * 1000).toISOString();
      const res = await fetchKlines(symbol, timeframe, category, 1000, exchange, endDate);

      if (res.data && res.data.length > 0) {
        setKlines((prev) => {
          const prevTimes = new Set(prev.map((k) => k.time));
          const uniqueNew = res.data.filter((k) => !prevTimes.has(k.time));
          if (uniqueNew.length === 0) {
            hasMoreHistoryRef.current = false;
            setHasMoreHistory(false);
            return prev;
          }
          return [...uniqueNew, ...prev];
        });
      } else {
        hasMoreHistoryRef.current = false;
        setHasMoreHistory(false);
      }
    } catch (err) {
      console.error('Error fetching older klines:', err);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [symbol, timeframe, category, exchange]);

  return { klines, loading, loadingMore, hasMoreHistory, loadMoreHistory, error };
}
