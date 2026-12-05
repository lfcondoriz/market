from datetime import datetime, timezone
from app.services.announcements_service import (
    parse_bingx_delisting_article,
    parse_bybit_delisting_article,
)


def test_parse_bingx_perpetual_delisting_article():
    raw = {
        "title": "BingX Delists NKEUSDT, WENUSUSDT, IBKRUSDT, KOUSUSDT, MCDUSDT, LMTUSUSDT and SKHYUSDT for Perpetual Futures",
        "url": "https://bingx.com/en-us/support/articles/18551371193103",
        "releaseTime": "2026-11-27T18:33:03.000+08:00",
        "content": (
            "<p>Dear Users, the Perpetual Futures for specific pairs will be temporarily delisted from "
            "28 November 2026 11:00 (UTC). 1. Starting from 28 November 2026 02:00 (UTC), users will not be able "
            "to open new positions. 2. The affected pairs will be delisted at 28 November 2026 11:00 (UTC).</p>"
            "<p>Affected Pairs: Perpetual Futures: NKEUSDT, WENUSUSDT, IBKRUSDT, KOUSUSDT, MCDUSDT, LMTUSUSDT, SKHYUSDT Please note:</p>"
        ),
    }
    parsed = parse_bingx_delisting_article(raw)
    assert parsed["exchange"] == "bingx"
    assert parsed["product_type"] == "perpetual_futures"
    assert parsed["symbols"] == [
        "NKEUSDT",
        "WENUSUSDT",
        "IBKRUSDT",
        "KOUSUSDT",
        "MCDUSDT",
        "LMTUSUSDT",
        "SKHYUSDT",
    ]
    assert parsed["_close_only_dt"] == datetime(2026, 11, 28, 2, 0, tzinfo=timezone.utc)
    assert parsed["_delist_dt"] == datetime(2026, 11, 28, 11, 0, tzinfo=timezone.utc)


def test_parse_bybit_perpetual_and_inverse_delisting_articles():
    raw_perp = {
        "title": "Delisting of STORJUSDT Perpetual Contract",
        "description": "Bybit will be delisting the STORJUSDT Perpetual Contract at Nov 27, 2026, 9:00AM UTC.",
        "url": "https://announcements.bybit.com/en-US/article/delisting-of-storjusdt-perpetual-contract--art8f76cda93234/",
        "dateTimestamp": 1795700000000,
    }
    parsed = parse_bybit_delisting_article(raw_perp)
    assert parsed["exchange"] == "bybit"
    assert parsed["product_type"] == "perpetual_futures"
    assert parsed["symbols"] == ["STORJUSDT"]
    assert parsed["_delist_dt"] == datetime(2026, 11, 27, 9, 0, tzinfo=timezone.utc)

    raw_inv = {
        "title": "Delisting of ETCUSD, APTUSD & OPUSD Inverse Perpetual Contracts",
        "description": "Delisting of ETCUSD, APTUSD & OPUSD Inverse Perpetual Contracts on Dec 2, 2026",
        "url": "https://announcements.bybit.com/en-US/article/delisting-of-etcusd-aptusd-opusd--art57df/",
        "dateTimestamp": 1795737600000,
    }
    parsed_inv = parse_bybit_delisting_article(raw_inv)
    assert parsed_inv["product_type"] == "inverse"
    assert parsed_inv["symbols"] == ["ETCUSD", "APTUSD", "OPUSD"]
    assert parsed_inv["_delist_dt"] == datetime(2026, 12, 2, 8, 0, tzinfo=timezone.utc)
