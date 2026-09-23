import json
import logging
import time
import urllib.parse
import urllib.request
from typing import Any

logger = logging.getLogger(__name__)

BINGX_BASE_URL = "https://open-api.bingx.com"


class BingXClient:
    """
    HTTP client for BingX Swap V2 and V3 public market endpoints.
    """

    def __init__(self, base_url: str = BINGX_BASE_URL, timeout: float = 10.0) -> None:
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout

    def _get(self, endpoint: str, params: dict[str, Any] | None = None) -> Any:
        url = f"{self.base_url}{endpoint}"
        if params:
            # Filter out None values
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
                    payload = json.loads(response.read().decode("utf-8"))
                    code = payload.get("code")
                    if code != 0:
                        logger.warning(
                            "BingX API non-zero code=%s for url=%s: %s",
                            code,
                            url,
                            payload.get("msg"),
                        )
                    return payload.get("data")
            except Exception as exc:
                if attempt == 2:
                    logger.error("BingX request failed after 3 attempts: url=%s error=%s", url, exc)
                    raise
                time.sleep(0.5 * (attempt + 1))

    def fetch_contracts(self) -> list[dict[str, Any]]:
        """
        Fetch all Swap V2 contracts specifications.
        """
        data = self._get("/openApi/swap/v2/quote/contracts")
        return data if isinstance(data, list) else []

    def fetch_premium_index(self) -> list[dict[str, Any]]:
        """
        Fetch live funding rates and premium index for all perpetual contracts in one call.
        """
        data = self._get("/openApi/swap/v2/quote/premiumIndex")
        return data if isinstance(data, list) else []

    def fetch_tickers(self) -> list[dict[str, Any]]:
        """
        Fetch 24h ticker data (prices, 24h volume/turnover, price change) for all perpetual contracts.
        """
        data = self._get("/openApi/swap/v2/quote/ticker")
        return data if isinstance(data, list) else []

    def fetch_funding_history(
        self,
        symbol: str,
        start_time: int | None = None,
        end_time: int | None = None,
        limit: int | None = 1000,
    ) -> list[dict[str, Any]]:
        """
        Fetch historical funding rate records for a specific symbol (e.g. BTC-USDT).
        Supports automatic pagination backward via endTime.
        Returns list of dicts: {'symbol': 'BTC-USDT', 'fundingRate': '0.00001300', 'fundingTime': 1789776000000, ...}
        """
        all_records: list[dict[str, Any]] = []
        current_end_time = end_time

        while True:
            if limit is not None:
                remaining = limit - len(all_records)
                if remaining <= 0:
                    break
                request_limit = min(remaining, 1000)
            else:
                request_limit = 1000

            params: dict[str, Any] = {"symbol": symbol, "limit": request_limit}
            if start_time is not None:
                params["startTime"] = start_time
            if current_end_time is not None:
                params["endTime"] = current_end_time

            data = self._get("/openApi/swap/v2/quote/fundingRate", params)
            if not isinstance(data, list) or not data:
                break

            all_records.extend(data)

            if len(data) < request_limit:
                break

            oldest_ms = data[-1].get("fundingTime")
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
        limit: int = 1000,
    ) -> list[dict[str, Any]]:
        """
        Fetch candlestick OHLCV data for a specific symbol.
        """
        params: dict[str, Any] = {"symbol": symbol, "interval": interval, "limit": min(limit, 1000)}
        if start_time is not None:
            params["startTime"] = start_time
        if end_time is not None:
            params["endTime"] = end_time

        data = self._get("/openApi/swap/v3/quote/klines", params)
        return data if isinstance(data, list) else []
