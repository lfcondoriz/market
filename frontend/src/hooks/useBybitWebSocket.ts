import { useEffect, useRef, useState } from 'react';
import type { BybitCategory, KlinePoint, Timeframe } from '../types';

export interface LiveTickerData {
  symbol: string;
  lastPrice?: number;
  markPrice?: number;
  price24hPct?: number;
  fundingRate?: number;
  fundingRatePct?: number;
  nextFundingTimeMs?: number;
  aprEstimate?: number;
  turnover24h?: number;
  volume24h?: number;
}

interface UseBybitWebSocketOptions {
  symbol: string;
  category?: BybitCategory;
  timeframe?: Timeframe;
  enabled?: boolean;
  onKlineUpdate?: (point: KlinePoint) => void;
  onTickerUpdate?: (ticker: LiveTickerData) => void;
}

export function useBybitWebSocket({
  symbol,
  category = 'linear',
  timeframe = '1',
  enabled = true,
  onKlineUpdate,
  onTickerUpdate,
}: UseBybitWebSocketOptions) {
  const [isConnected, setIsConnected] = useState(false);
  const [liveTicker, setLiveTicker] = useState<LiveTickerData | null>(null);
  const liveTickerRef = useRef<LiveTickerData | null>(null);
  const [countdown, setCountdown] = useState<string>('--:--:--');

  const wsRef = useRef<WebSocket | null>(null);
  const pingIntervalRef = useRef<number | null>(null);
  const reconnectTimeoutRef = useRef<number | null>(null);

  const activeSubscriptionsRef = useRef<string[]>([]);

  // Calculate live countdown to nextFundingTime
  useEffect(() => {
    if (!liveTicker?.nextFundingTimeMs) {
      setCountdown('--:--:--');
      return;
    }

    const updateTimer = () => {
      const diffMs = liveTicker.nextFundingTimeMs! - Date.now();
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
  }, [liveTicker?.nextFundingTimeMs]);

  // Main WebSocket Connection Lifecycle
  useEffect(() => {
    if (!enabled || !symbol) return;

    let isMounted = true;
    const wsUrl = 'wss://stream.bybit.com/v5/public/linear';

    const connect = () => {
      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          if (!isMounted) return;
          setIsConnected(true);

          // Topics to subscribe
          const tickerTopic = `tickers.${symbol.toUpperCase()}`;
          const klineTopic = `kline.${timeframe}.${symbol.toUpperCase()}`;
          const topics = [tickerTopic, klineTopic];
          activeSubscriptionsRef.current = topics;

          const subMsg = {
            op: 'subscribe',
            args: topics,
          };
          ws.send(JSON.stringify(subMsg));

          // Start Heartbeat Ping every 20 seconds
          pingIntervalRef.current = window.setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ op: 'ping' }));
            }
          }, 20000);
        };

        ws.onmessage = (event) => {
          if (!isMounted) return;
          try {
            const msg = JSON.parse(event.data);

            if (msg.op === 'pong') {
              return;
            }

            // 1. Ticker & Real-Time Funding Rate Stream
            if (msg.topic && msg.topic.startsWith('tickers.')) {
              const data = msg.data;
              if (data) {
                const fRate = data.fundingRate !== undefined ? parseFloat(data.fundingRate) : undefined;
                const fRatePct = fRate !== undefined ? fRate * 100 : undefined;
                const apr = fRatePct !== undefined ? fRatePct * 3 * 365 : undefined;
                const nextTime = data.nextFundingTime ? parseInt(data.nextFundingTime, 10) : undefined;
                const lastPrice =
                  data.lastPrice !== undefined && data.lastPrice !== ''
                    ? parseFloat(data.lastPrice)
                    : undefined;
                const markPrice =
                  data.markPrice !== undefined && data.markPrice !== ''
                    ? parseFloat(data.markPrice)
                    : undefined;
                const price24hPct =
                  data.price24hPcnt !== undefined && data.price24hPcnt !== ''
                    ? parseFloat(data.price24hPcnt) * 100
                    : undefined;
                const turnover24h =
                  data.turnover24h !== undefined && data.turnover24h !== ''
                    ? parseFloat(data.turnover24h)
                    : undefined;
                const volume24h =
                  data.volume24h !== undefined && data.volume24h !== ''
                    ? parseFloat(data.volume24h)
                    : undefined;

                const prev = liveTickerRef.current;
                const merged: LiveTickerData = {
                  symbol: data.symbol || prev?.symbol || symbol,
                  lastPrice: lastPrice !== undefined ? lastPrice : prev?.lastPrice,
                  markPrice: markPrice !== undefined ? markPrice : prev?.markPrice,
                  price24hPct: price24hPct !== undefined ? price24hPct : prev?.price24hPct,
                  fundingRate: fRate !== undefined ? fRate : prev?.fundingRate,
                  fundingRatePct: fRatePct !== undefined ? fRatePct : prev?.fundingRatePct,
                  nextFundingTimeMs: nextTime !== undefined ? nextTime : prev?.nextFundingTimeMs,
                  aprEstimate: apr !== undefined ? apr : prev?.aprEstimate,
                  turnover24h: turnover24h !== undefined ? turnover24h : prev?.turnover24h,
                  volume24h: volume24h !== undefined ? volume24h : prev?.volume24h,
                };
                liveTickerRef.current = merged;
                setLiveTicker(merged);
                onTickerUpdate?.(merged);
              }
            }

            // 2. Real-Time Kline Stream
            if (msg.topic && msg.topic.startsWith('kline.')) {
              const klineList = msg.data;
              if (Array.isArray(klineList) && klineList.length > 0) {
                const k = klineList[0];
                const point: KlinePoint = {
                  time: Math.floor(k.start / 1000), // convert ms to seconds for Lightweight Charts
                  timestamp_iso: new Date(k.start).toISOString(),
                  open: parseFloat(k.open),
                  high: parseFloat(k.high),
                  low: parseFloat(k.low),
                  close: parseFloat(k.close),
                  volume: parseFloat(k.volume),
                  turnover: k.turnover ? parseFloat(k.turnover) : null,
                };

                onKlineUpdate?.(point);
              }
            }
          } catch (err) {
            console.error('Error parsing Bybit WebSocket message:', err);
          }
        };

        ws.onclose = () => {
          if (!isMounted) return;
          setIsConnected(false);
          if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);

          // Reconnect with 3s backoff
          reconnectTimeoutRef.current = window.setTimeout(() => {
            if (isMounted) connect();
          }, 3000);
        };

        ws.onerror = (err) => {
          console.warn('Bybit WebSocket error:', err);
          ws.close();
        };
      } catch (e) {
        console.error('WebSocket connection failed:', e);
      }
    };

    connect();

    return () => {
      isMounted = false;
      if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);

      if (wsRef.current) {
        if (
          wsRef.current.readyState === WebSocket.OPEN &&
          activeSubscriptionsRef.current.length > 0
        ) {
          wsRef.current.send(
            JSON.stringify({
              op: 'unsubscribe',
              args: activeSubscriptionsRef.current,
            })
          );
        }
        wsRef.current.close();
        wsRef.current = null;
      }
      setIsConnected(false);
    };
  }, [symbol, timeframe, category, enabled]);

  return {
    isConnected,
    liveTicker,
    countdown,
  };
}
