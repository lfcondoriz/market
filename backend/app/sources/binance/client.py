import json
import logging
import time
import urllib.parse
import urllib.request
from typing import Any

logger = logging.getLogger(__name__)

BINANCE_FUTURES_BASE_URL = "https://fapi.binance.com"


class BinanceClient:
    """
    HTTP client for Binance USDⓈ-M Futures (fapi.binance.com) public market endpoints.
    Requires no authentication for public market data.
    """

    def __init__(self, base_url: str = BINANCE_FUTURES_BASE_URL, timeout: float = 8.0) -> None:
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout

    def _get(self, endpoint: str, params: dict[str, Any] | None = None) -> Any:
        url = f"{self.base_url}{endpoint}"
        if params:
            filtered = {k: v for k, v in params.items() if v is not None}
            if filtered:
                url = f"{url}?{urllib.parse.urlencode(filtered)}"

        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "MarketApp/1.0",
                "Accept": "application/json",
            },
        )

        for attempt in range(3):
            try:
                with urllib.request.urlopen(req, timeout=self.timeout) as response:
                    return json.loads(response.read().decode("utf-8"))
            except Exception as exc:
                if attempt == 2:
                    logger.error("Binance request failed after 3 attempts: url=%s error=%s", url, exc)
                    raise
                time.sleep(0.3 * (attempt + 1))

    def fetch_exchange_info(self) -> dict[str, Any]:
        """
        Fetch all contract specifications and filter rules from Binance USDⓈ-M Futures.
        """
        data = self._get("/fapi/v1/exchangeInfo")
        return data if isinstance(data, dict) else {}

    def fetch_funding_info(self) -> list[dict[str, Any]]:
        """
        Fetch funding intervals and caps/floors for symbols with non-standard cycles (e.g. 4h, 2h).
        """
        data = self._get("/fapi/v1/fundingInfo")
        return data if isinstance(data, list) else []

    def fetch_premium_index(self, symbol: str | None = None) -> list[dict[str, Any]]:
        """
        Fetch live mark price, index price, next funding time and last funding rate.
        If symbol is None, returns all contracts in one call.
        """
        params = {"symbol": symbol} if symbol else None
        data = self._get("/fapi/v1/premiumIndex", params)
        if isinstance(data, dict):
            return [data]
        return data if isinstance(data, list) else []

    def fetch_tickers_24h(self, symbol: str | None = None) -> list[dict[str, Any]]:
        """
        Fetch 24h ticker statistics (last price, priceChangePercent, volume, quoteVolume).
        If symbol is None, returns all contracts in one call.
        """
        params = {"symbol": symbol} if symbol else None
        data = self._get("/fapi/v1/ticker/24hr", params)
        if isinstance(data, dict):
            return [data]
        return data if isinstance(data, list) else []

    def fetch_funding_history(
        self,
        symbol: str,
        start_time: int | None = None,
        end_time: int | None = None,
        limit: int = 1000,
    ) -> list[dict[str, Any]]:
        """
        Fetch historical funding rate records for a single symbol (e.g. BTCUSDT).
        Returns list of dicts: [{'symbol': 'BTCUSDT', 'fundingTime': 1792656000003, 'fundingRate': '0.00001265', 'markPrice': '81649.44'}, ...]
        Supports pagination backwards using endTime.
        """
        all_records: list[dict[str, Any]] = []
        current_end_time = end_time

        while True:
            remaining = limit - len(all_records)
            if remaining <= 0:
                break
            request_limit = min(remaining, 1000)

            params: dict[str, Any] = {"symbol": symbol.upper().strip(), "limit": request_limit}
            if start_time is not None:
                params["startTime"] = start_time
            if current_end_time is not None:
                params["endTime"] = current_end_time

            data = self._get("/fapi/v1/fundingRate", params)
            if not isinstance(data, list) or not data:
                break

            all_records.extend(data)

            if len(data) < request_limit:
                break

            oldest_ms = data[0].get("fundingTime")
            if not oldest_ms:
                break

            next_end_time = int(oldest_ms) - 1
            if current_end_time == next_end_time:
                break

            if start_time is not None and next_end_time <= start_time:
                break

            current_end_time = next_end_time

        return all_records

    def fetch_klines(
        self,
        symbol: str,
        interval: str = "1h",
        start_time: int | None = None,
        end_time: int | None = None,
        limit: int = 500,
    ) -> list[list[Any]]:
        """
        Fetch candlestick bars for a symbol from Binance Futures.
        Intervals: 1m, 3m, 5m, 15m, 30m, 1h, 2h, 4h, 6h, 8h, 12h, 1d, 1w, 1M.
        """
        # Map generic intervals to Binance format
        interval_map = {
            "1": "1m",
            "3": "3m",
            "5": "5m",
            "15": "15m",
            "30": "30m",
            "60": "1h",
            "120": "2h",
            "240": "4h",
            "D": "1d",
            "W": "1w",
            "M": "1M",
        }
        binance_interval = interval_map.get(interval, interval)
        params: dict[str, Any] = {
            "symbol": symbol.upper().strip(),
            "interval": binance_interval,
            "limit": min(limit, 1500),
        }
        if start_time is not None:
            params["startTime"] = start_time
        if end_time is not None:
            params["endTime"] = end_time

        data = self._get("/fapi/v1/klines", params)
        return data if isinstance(data, list) else []

    def fetch_open_interest(self, symbol: str) -> dict[str, Any]:
        """
        Fetch current open interest for a specific symbol.
        """
        data = self._get("/fapi/v1/openInterest", {"symbol": symbol.upper().strip()})
        return data if isinstance(data, dict) else {}
