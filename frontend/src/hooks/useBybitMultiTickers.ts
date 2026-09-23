import { useEffect, useRef, useState, useMemo } from 'react';
import type { LiveTickerData } from './useBybitWebSocket';

interface UseBybitMultiTickersOptions {
  symbols: string[];
  enabled?: boolean;
  onTickerUpdate?: (symbol: string, data: LiveTickerData) => void;
}

export interface SpreadInfo {
  maxApr: number;
  minApr: number;
  spreadApr: number;
  highestSymbol: string;
  lowestSymbol: string;
}

export function useBybitMultiTickers({
  symbols,
  enabled = true,
  onTickerUpdate,
}: UseBybitMultiTickersOptions) {
  const [isConnected, setIsConnected] = useState(false);
  const [tickerMap, setTickerMap] = useState<Map<string, LiveTickerData>>(new Map());
  const tickerMapRef = useRef<Map<string, LiveTickerData>>(new Map());
  const [nextFundingTimeMs, setNextFundingTimeMs] = useState<number | null>(null);
  const [countdown, setCountdown] = useState<string>('--:--:--');

  const wsRef = useRef<WebSocket | null>(null);
  const pingIntervalRef = useRef<number | null>(null);
  const reconnectTimeoutRef = useRef<number | null>(null);
  const desiredTopicsRef = useRef<Set<string>>(new Set());
  const subscribedTopicsRef = useRef<Set<string>>(new Set());
  const isEnabledRef = useRef(enabled);
  const desiredTopics = new Set(symbols.map((s) => `tickers.${s.toUpperCase()}`).filter(Boolean));
  desiredTopicsRef.current = desiredTopics;
  // Unified Countdown Timer
  useEffect(() => {
    if (!nextFundingTimeMs) {
      setCountdown('--:--:--');
      return;
    }

    const updateTimer = () => {
      const diffMs = nextFundingTimeMs - Date.now();
      if (diffMs <= 0) {
        setCountdown('00:00:00');
        return;
      }

      const totalSec = Math.floor(diffMs / 1000);
      const hours = Math.floor(totalSec / 3600);
      const minutes = Math.floor((totalSec % 3600) / 60);
      const seconds = totalSec % 60;

      const formatted = `${hours.toString().padStart(2, '0')}:${minutes
        .toString()
        .padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;

      setCountdown(formatted);
    };

    updateTimer();
    const interval = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(interval);
  }, [nextFundingTimeMs]);

  // Main WebSocket Connection & Multi-Topic Subscription
  useEffect(() => {
    if (!enabled || symbols.length === 0) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setIsConnected(false);
      subscribedTopicsRef.current.clear();
      return;
    }

    const wsUrl = 'wss://stream.bybit.com/v5/public/linear';

    const sendInBatches = (ws: WebSocket, op: 'subscribe' | 'unsubscribe', topics: string[]) => {
      for (let i = 0; i < topics.length; i += 10) {
        const chunk = topics.slice(i, i + 10);
        if (chunk.length > 0 && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ op, args: chunk }));
        }
      }
    };

    const connect = () => {
      try {
        if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
          return;
        }

        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          if (!isEnabledRef.current) {
            ws.close();
            return;
          }
          setIsConnected(true);

          const topicsArray = Array.from(desiredTopicsRef.current);
          if (topicsArray.length > 0) {
            sendInBatches(ws, 'subscribe', topicsArray);
            subscribedTopicsRef.current = new Set(topicsArray);
          }

          // Heartbeat Ping every 20 seconds
          if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
          pingIntervalRef.current = window.setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ op: 'ping' }));
            }
          }, 20000);
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (msg.op === 'pong') return;

            if (msg.topic && msg.topic.startsWith('tickers.')) {
              const data = msg.data;
              if (data && data.symbol) {
                const sym = data.symbol.toUpperCase();
                const rawFRate =
                  data.fundingRate !== undefined && data.fundingRate !== ''
                    ? parseFloat(data.fundingRate)
                    : undefined;
                const fRate =
                  rawFRate !== undefined && !isNaN(rawFRate) ? rawFRate : undefined;
                const fRatePct = fRate !== undefined ? fRate * 100 : undefined;
                const apr = fRatePct !== undefined ? fRatePct * 3 * 365 : undefined;
                const nextTime = data.nextFundingTime
                  ? parseInt(data.nextFundingTime, 10)
                  : undefined;
                const rawLastPrice =
                  data.lastPrice !== undefined && data.lastPrice !== ''
                    ? parseFloat(data.lastPrice)
                    : undefined;
                const lastPrice =
                  rawLastPrice !== undefined && !isNaN(rawLastPrice) ? rawLastPrice : undefined;
                const rawMarkPrice =
                  data.markPrice !== undefined && data.markPrice !== ''
                    ? parseFloat(data.markPrice)
                    : undefined;
                const markPrice =
                  rawMarkPrice !== undefined && !isNaN(rawMarkPrice) ? rawMarkPrice : undefined;
                const rawPrice24h =
                  data.price24hPcnt !== undefined && data.price24hPcnt !== ''
                    ? parseFloat(data.price24hPcnt) * 100
                    : undefined;
                const price24hPct =
                  rawPrice24h !== undefined && !isNaN(rawPrice24h) ? rawPrice24h : undefined;
                const rawTurnover =
                  data.turnover24h !== undefined && data.turnover24h !== ''
                    ? parseFloat(data.turnover24h)
                    : undefined;
                const turnover24h =
                  rawTurnover !== undefined && !isNaN(rawTurnover) ? rawTurnover : undefined;
                const rawVolume =
                  data.volume24h !== undefined && data.volume24h !== ''
                    ? parseFloat(data.volume24h)
                    : undefined;
                const volume24h =
                  rawVolume !== undefined && !isNaN(rawVolume) ? rawVolume : undefined;

                if (nextTime && (!nextFundingTimeMs || nextTime > Date.now())) {
                  setNextFundingTimeMs(nextTime);
                }

                const existing = tickerMapRef.current.get(sym);
                const merged: LiveTickerData = {
                  symbol: sym,
                  lastPrice: lastPrice !== undefined ? lastPrice : existing?.lastPrice,
                  markPrice: markPrice !== undefined ? markPrice : existing?.markPrice,
                  price24hPct: price24hPct !== undefined ? price24hPct : existing?.price24hPct,
                  fundingRate: fRate !== undefined ? fRate : existing?.fundingRate,
                  fundingRatePct: fRatePct !== undefined ? fRatePct : existing?.fundingRatePct,
                  nextFundingTimeMs: nextTime !== undefined ? nextTime : existing?.nextFundingTimeMs,
                  aprEstimate: apr !== undefined ? apr : existing?.aprEstimate,
                  turnover24h: turnover24h !== undefined ? turnover24h : existing?.turnover24h,
                  volume24h: volume24h !== undefined ? volume24h : existing?.volume24h,
                };

                tickerMapRef.current.set(sym, merged);
                setTickerMap((prev) => {
                  const copy = new Map(prev);
                  copy.set(sym, merged);
                  return copy;
                });

                onTickerUpdate?.(sym, merged);
              }
            }
          } catch (err) {
            console.error('Error parsing Bybit Multi-Ticker message:', err);
          }
        };

        ws.onclose = () => {
          setIsConnected(false);
          subscribedTopicsRef.current.clear();
          if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);

          if (isEnabledRef.current) {
            reconnectTimeoutRef.current = window.setTimeout(() => {
              if (isEnabledRef.current) connect();
            }, 3000);
          }
        };

        ws.onerror = (err) => {
          console.warn('Bybit Multi-Ticker WebSocket error:', err);
          ws.close();
        };
      } catch (e) {
        console.error('WebSocket connection failed:', e);
      }
    };

    // If WebSocket is already open, adjust subscriptions dynamically
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      const current = subscribedTopicsRef.current;
      const toSubscribe = Array.from(desiredTopics).filter((t) => !current.has(t));
      const toUnsubscribe = Array.from(current).filter((t) => !desiredTopics.has(t));

      if (toSubscribe.length > 0) {
        sendInBatches(wsRef.current, 'subscribe', toSubscribe);
      }
      if (toUnsubscribe.length > 0) {
        sendInBatches(wsRef.current, 'unsubscribe', toUnsubscribe);
      }
      subscribedTopicsRef.current = desiredTopics;
    } else if (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED) {
      connect();
    }

    return () => {
      if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
    };
  }, [symbols.join(','), enabled]);

  // Clean up on component unmount
  useEffect(() => {
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, []);

  // Compute Live Arbitrage Spread among active symbols
  const spreadInfo = useMemo<SpreadInfo | null>(() => {
    const validEntries: { symbol: string; apr: number }[] = [];

    symbols.forEach((sym) => {
      const t = tickerMap.get(sym.toUpperCase());
      if (t?.aprEstimate !== undefined && !isNaN(t.aprEstimate)) {
        validEntries.push({ symbol: sym, apr: t.aprEstimate });
      }
    });

    if (validEntries.length < 2) return null;

    validEntries.sort((a, b) => b.apr - a.apr);
    const highest = validEntries[0];
    const lowest = validEntries[validEntries.length - 1];

    return {
      maxApr: highest.apr,
      minApr: lowest.apr,
      spreadApr: highest.apr - lowest.apr,
      highestSymbol: highest.symbol,
      lowestSymbol: lowest.symbol,
    };
  }, [tickerMap, symbols]);

  return {
    isConnected,
    tickerMap,
    countdown,
    spreadInfo,
  };
}
