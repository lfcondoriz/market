from unittest.mock import MagicMock, patch
import json
from app.services.live_tickers import get_bybit_live_tickers, get_bingx_live_tickers


def test_get_bybit_live_tickers_caching():
    mock_cm = MagicMock()
    mock_response = MagicMock()
    mock_payload = {
        "result": {
            "list": [
                {"symbol": "BTCUSDT", "lastPrice": "68000"},
                {"symbol": "ETHUSDT", "lastPrice": "3500"},
            ]
        }
    }
    mock_response.read.return_value = json.dumps(mock_payload).encode("utf-8")
    mock_cm.__enter__.return_value = mock_response

    with patch("urllib.request.urlopen", return_value=mock_cm):
        # Force cache invalidation by setting old timestamp
        import app.services.live_tickers as lt
        lt._BYBIT_TICKERS_CACHE = {"timestamp": 0.0, "data": {}}
        data = get_bybit_live_tickers(category="linear")
        assert "BTCUSDT" in data
        assert data["BTCUSDT"]["lastPrice"] == "68000"


def test_get_bingx_live_tickers_caching():
    mock_cm_ticker = MagicMock()
    mock_ticker_resp = MagicMock()
    mock_ticker_payload = {
        "data": [
            {"symbol": "BTC-USDT", "lastPrice": "68100", "priceChangePercent": "1.5"},
        ]
    }
    mock_ticker_resp.read.return_value = json.dumps(mock_ticker_payload).encode("utf-8")
    mock_cm_ticker.__enter__.return_value = mock_ticker_resp

    mock_cm_pi = MagicMock()
    mock_pi_resp = MagicMock()
    mock_pi_payload = {
        "data": [
            {"symbol": "BTC-USDT", "lastFundingRate": "0.0001", "markPrice": "68105"},
        ]
    }
    mock_pi_resp.read.return_value = json.dumps(mock_pi_payload).encode("utf-8")
    mock_cm_pi.__enter__.return_value = mock_pi_resp

    with patch("urllib.request.urlopen", side_effect=[mock_cm_ticker, mock_cm_pi]):
        import app.services.live_tickers as lt
        lt._BINGX_TICKERS_CACHE = {"timestamp": 0.0, "data": {}}
        data = get_bingx_live_tickers()
        assert "BTC-USDT" in data
        assert data["BTC-USDT"]["lastPrice"] == "68100"
        assert data["BTC-USDT"]["fundingRate"] == "0.0001"
