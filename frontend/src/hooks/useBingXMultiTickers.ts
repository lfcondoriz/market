import { useEffect, useRef, useState } from 'react';

export interface BingXLiveTickerData {
  symbol: string;
  lastPrice?: number;
  price24hPct?: number;
  highPrice?: number;
  lowPrice?: number;
  volume?: number;
  turnover?: number;
}

interface UseBingXMultiTickersOptions {
  symbols: string[];
  enabled?: boolean;
  onTickerUpdate?: (symbol: string, data: BingXLiveTickerData) => void;
}

export function useBingXMultiTickers({
  symbols,
  enabled = true,
  onTickerUpdate,
}: UseBingXMultiTickersOptions) {
  const [isConnected, setIsConnected] = useState(false);
  const [tickerMap, setTickerMap] = useState<Map<string, BingXLiveTickerData>>(new Map());
  const tickerMapRef = useRef<Map<string, BingXLiveTickerData>>(new Map());

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<number | null>(null);
  const subscribedTopicsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!enabled || symbols.length === 0) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setIsConnected(false);
      return;
    }

    let isMounted = true;
    const wsUrl = 'wss://open-api-swap.bingx.com/swap-market';
    const desiredSymbols = new Set(symbols.filter(Boolean));

    const connect = () => {
      try {
        const ws = new WebSocket(wsUrl);
        ws.binaryType = 'arraybuffer';
        wsRef.current = ws;

        ws.onopen = () => {
          if (!isMounted) return;
          setIsConnected(true);

          desiredSymbols.forEach((sym) => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  id: `sub_${sym}`,
                  reqType: 'sub',
                  dataType: `${sym}@ticker`,
                })
              );
            }
          });
          subscribedTopicsRef.current = new Set(desiredSymbols);
        };

        ws.onmessage = async (event) => {
          if (!isMounted) return;
          try {
            let text = '';
            if (typeof event.data === 'string') {
              text = event.data;
            } else {
              // Binary gzip decompression using browser native DecompressionStream
              const ds = new DecompressionStream('gzip');
              const writer = ds.writable.getWriter();
              await writer.write(new Uint8Array(event.data as ArrayBuffer));
              await writer.close();
              const resp = new Response(ds.readable);
              text = await resp.text();
            }

            if (text === 'Ping') {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send('Pong');
              }
              return;
            }

            const json = JSON.parse(text);
            if (json.data && json.data.s) {
              const sym = json.data.s;
              const lastPrice =
                json.data.c !== undefined && json.data.c !== ''
                  ? parseFloat(json.data.c)
                  : undefined;
              const price24hPct =
                json.data.P !== undefined && json.data.P !== ''
                  ? parseFloat(json.data.P)
                  : undefined;
              const highPrice =
                json.data.h !== undefined && json.data.h !== ''
                  ? parseFloat(json.data.h)
                  : undefined;
              const lowPrice =
                json.data.l !== undefined && json.data.l !== ''
                  ? parseFloat(json.data.l)
                  : undefined;
              const volume =
                json.data.v !== undefined && json.data.v !== ''
                  ? parseFloat(json.data.v)
                  : undefined;
              const turnover =
                json.data.q !== undefined && json.data.q !== ''
                  ? parseFloat(json.data.q)
                  : undefined;

              const existing = tickerMapRef.current.get(sym);
              const merged: BingXLiveTickerData = {
                symbol: sym,
                lastPrice:
                  lastPrice !== undefined && !isNaN(lastPrice)
                    ? lastPrice
                    : existing?.lastPrice,
                price24hPct:
                  price24hPct !== undefined && !isNaN(price24hPct)
                    ? price24hPct
                    : existing?.price24hPct,
                highPrice:
                  highPrice !== undefined && !isNaN(highPrice)
                    ? highPrice
                    : existing?.highPrice,
                lowPrice:
                  lowPrice !== undefined && !isNaN(lowPrice)
                    ? lowPrice
                    : existing?.lowPrice,
                volume:
                  volume !== undefined && !isNaN(volume)
                    ? volume
                    : existing?.volume,
                turnover:
                  turnover !== undefined && !isNaN(turnover)
                    ? turnover
                    : existing?.turnover,
              };

              tickerMapRef.current.set(sym, merged);
              setTickerMap((prev) => {
                const copy = new Map(prev);
                copy.set(sym, merged);
                return copy;
              });

              onTickerUpdate?.(sym, merged);
            }
          } catch {
            // Silently ignore transient parsing frames
          }
        };

        ws.onclose = () => {
          if (!isMounted) return;
          setIsConnected(false);
          reconnectTimeoutRef.current = window.setTimeout(() => {
            if (isMounted) connect();
          }, 4000);
        };

        ws.onerror = (err) => {
          console.warn('BingX Multi-Ticker WebSocket error:', err);
        };
      } catch (e) {
        console.error('BingX WebSocket connection failed:', e);
      }
    };

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      const currentSubs = subscribedTopicsRef.current;
      desiredSymbols.forEach((sym) => {
        if (!currentSubs.has(sym)) {
          wsRef.current?.send(
            JSON.stringify({
              id: `sub_${sym}`,
              reqType: 'sub',
              dataType: `${sym}@ticker`,
            })
          );
        }
      });

      currentSubs.forEach((sym) => {
        if (!desiredSymbols.has(sym)) {
          wsRef.current?.send(
            JSON.stringify({
              id: `unsub_${sym}`,
              reqType: 'unsub',
              dataType: `${sym}@ticker`,
            })
          );
        }
      });

      subscribedTopicsRef.current = new Set(desiredSymbols);
    } else if (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED) {
      connect();
    }

    return () => {
      isMounted = false;
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
    };
  }, [symbols.join(','), enabled, onTickerUpdate]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, []);

  return {
    isConnected,
    tickerMap,
  };
}
