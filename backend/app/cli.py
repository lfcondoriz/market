import argparse
import logging

from app.db.create_tables import ensure_tables_exist
from app.ingestion.funding_rates import ingest_funding_rates
from app.ingestion.instruments import ingest_instruments
from app.ingestion.klines import ingest_klines
from app.repositories.instruments_repository import count_instruments

logger = logging.getLogger(__name__)

SYMBOL_TYPES = [
    "ETF",
    "innovation",
    "stock",
    "commodity",
    "uncategorized",
]


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Market data ingestion CLI",
    )

    subparsers = parser.add_subparsers(
        dest="command",
        required=True,
        help="Available commands",
    )

    # ------------------------------------------------------------------
    # Subcommand: instruments
    # ------------------------------------------------------------------
    parser_instruments = subparsers.add_parser(
        "instruments",
        help="Refresh market instruments.",
    )
    parser_instruments.add_argument(
        "--category",
        default="linear",
        help="Category to process (default: linear).",
    )
    parser_instruments.add_argument(
        "--exchange",
        choices=["bybit", "bingx"],
        default="bybit",
        help="Exchange to ingest instruments from (bybit or bingx).",
    )

    # ------------------------------------------------------------------
    # Subcommand: funding
    # ------------------------------------------------------------------
    parser_funding = subparsers.add_parser(
        "funding",
        help="Ingest funding rates.",
    )
    parser_funding.add_argument(
        "--category",
        default="linear",
        help="Category to process (default: linear).",
    )
    parser_funding.add_argument(
        "--exchange",
        choices=["bybit", "bingx"],
        default="bybit",
        help="Exchange to ingest funding rates from (bybit or bingx).",
    )

    funding_target_group = parser_funding.add_mutually_exclusive_group(required=True)
    funding_target_group.add_argument(
        "--symbol",
        nargs="+",
        help=(
            "One or more symbols to ingest funding rates for. "
            "Example: BTCUSDT ETHUSDT."
        ),
    )
    funding_target_group.add_argument(
        "--all",
        action="store_true",
        help="Ingest funding rates for all eligible symbols.",
    )
    funding_target_group.add_argument(
        "--top",
        action="store_true",
        help="Ingest funding rates for top high-liquidity symbols.",
    )

    parser_funding.add_argument(
        "--symbol-type",
        choices=SYMBOL_TYPES,
        help="Filter symbols by Bybit symbol type when using --all.",
    )

    parser_funding.add_argument(
        "--reset-history",
        action="store_true",
        help=(
            "Force a full historical backfill for the selected "
            "funding-rate symbols."
        ),
    )

    # ------------------------------------------------------------------
    # Subcommand: klines
    # ------------------------------------------------------------------
    parser_klines = subparsers.add_parser(
        "klines",
        help="Ingest candlestick (Kline) market data.",
    )
    parser_klines.add_argument(
        "--category",
        required=True,
        help="Bybit category to process.",
    )

    klines_target_group = parser_klines.add_mutually_exclusive_group(required=True)
    klines_target_group.add_argument(
        "--symbol",
        nargs="+",
        help=(
            "One or more symbols to ingest klines for. "
            "Example: BTCUSDT ETHUSDT."
        ),
    )
    klines_target_group.add_argument(
        "--all",
        action="store_true",
        help="Ingest klines for all eligible symbols.",
    )

    parser_klines.add_argument(
        "--interval",
        default="1",
        help=(
            "Kline interval (e.g. 1, 3, 5, 15, 30, 60, 120, 240, 360, 720, D, M, W). "
            "Default: 1."
        ),
    )

    parser_klines.add_argument(
        "--symbol-type",
        choices=SYMBOL_TYPES,
        help="Filter symbols by Bybit symbol type when using --all.",
    )

    parser_klines.add_argument(
        "--exchange",
        choices=["bybit", "bingx"],
        default="bybit",
        help="Exchange to ingest klines from (default: bybit).",
    )

    parser_klines.add_argument(
        "--reset-history",
        action="store_true",
        help="Force a full historical backfill for the selected kline symbols.",
    )
    parser_klines.add_argument(
        "--bulk",
        action="store_true",
        help="Use high-performance batch ingestion from Bybit public archives (cold data).",
    )
    parser_klines.add_argument(
        "--start-year",
        type=int,
        help="Start year filter for bulk ingestion (e.g. 2020).",
    )
    parser_klines.add_argument(
        "--end-year",
        type=int,
        help="End year filter for bulk ingestion (e.g. 2024).",
    )
    parser_klines.add_argument(
        "--fill-gaps",
        action="store_true",
        help="Detect and fill all historical gaps for the specified symbol and interval via Bybit REST API.",
    )

    # ------------------------------------------------------------------
    # Subcommand: dividends
    # ------------------------------------------------------------------
    parser_dividends = subparsers.add_parser(
        "dividends",
        help="Manage and sync dividend records.",
    )
    dividends_action_group = parser_dividends.add_mutually_exclusive_group(required=True)
    dividends_action_group.add_argument(
        "--sync-history",
        action="store_true",
        help="Download and store full historical dividend records for all Bybit stocks/ETFs.",
    )
    dividends_action_group.add_argument(
        "--sync-upcoming",
        action="store_true",
        help="Sync current and upcoming dividend announcements to keep calendar zero-lag.",
    )
    dividends_action_group.add_argument(
        "--clean",
        action="store_true",
        help="Purge invalid dividend associations (e.g. commodities like BZUSDT) and keep only Bybit equities.",
    )
    dividends_action_group.add_argument(
        "--sync-bingx-history",
        action="store_true",
        help="Download and store full historical dividend records for all BingX stocks/ETFs.",
    )
    dividends_action_group.add_argument(
        "--link-bingx",
        action="store_true",
        help="Link existing dividend records to BingX contract symbols.",
    )
    dividends_action_group.add_argument(
        "--symbol",
        type=str,
        help="Sync dividend history for a specific symbol (e.g. AAPL or AAPLUSDT).",
    )
    parser_dividends.add_argument(
        "--workers",
        type=int,
        default=8,
        help="Concurrency workers for historical sync (default: 8).",
    )

    return parser


def validate_args(
    parser: argparse.ArgumentParser,
    args: argparse.Namespace,
) -> None:
    if args.command in ("funding", "klines"):
        if args.symbol_type and not args.all:
            parser.error("--symbol-type can only be used with --all")


def ensure_instruments(category: str, exchange: str = "bybit") -> None:
    """
    Ensure that instruments exist before running operations that depend on them.
    """
    count = count_instruments(category=category, exchange=exchange)

    if count > 0:
        return

    logger.info(
        "No instruments found for category '%s' on %s. Initializing instruments...",
        category,
        exchange,
    )

    if exchange == "bingx":
        from app.ingestion.bingx_ingestion import ingest_bingx_instruments
        ingest_bingx_instruments(category=category)
    else:
        ingest_instruments(category=category)

    count = count_instruments(category=category, exchange=exchange)

    if count == 0:
        raise RuntimeError(
            f"Could not initialize instruments for category '{category}' on {exchange}."
        )


def run_instruments(args: argparse.Namespace) -> None:
    exchange = getattr(args, "exchange", "bybit")
    from app.services.pipeline_service import run_instruments_pipeline

    res = run_instruments_pipeline(
        exchange=exchange,
        category=args.category,
        trigger_type="cli",
    )
    if res.get("status") == "success":
        print(f"\n[Instruments Pipeline] Sincronización exitosa ({exchange.upper()}): {res.get('records_inserted', 0)} instrumentos guardados en {res.get('duration_seconds')}s.")
    else:
        print(f"\n[Instruments Pipeline] Estado: {res.get('status')} - {res.get('error', res.get('message'))}")


def run_funding(args: argparse.Namespace) -> None:
    """
    Run funding ingestion after ensuring its prerequisites.
    """
    exchange = getattr(args, "exchange", "bybit")
    ensure_instruments(category=args.category, exchange=exchange)

    from app.services.pipeline_service import run_funding_pipeline

    res = run_funding_pipeline(
        exchange=exchange,
        category=args.category,
        trigger_type="cli",
        symbols=args.symbol,
        reset_history=getattr(args, "reset_history", False),
    )
    if res.get("status") == "success":
        print(f"\n[Funding Pipeline] Sincronización exitosa ({exchange.upper()}): {res.get('records_inserted', 0)} registros guardados en {res.get('duration_seconds')}s.")
    else:
        print(f"\n[Funding Pipeline] Estado: {res.get('status')} - {res.get('error', res.get('message'))}")


def run_klines(args: argparse.Namespace) -> None:
    """
    Run klines ingestion after ensuring its prerequisites.
    """
    exchange = getattr(args, "exchange", "bybit")
    ensure_instruments(category=args.category, exchange=exchange)

    if getattr(args, "bulk", False):
        from app.ingestion.bybit_bulk_klines import ingest_bybit_bulk_history
        target_symbol = args.symbol[0] if args.symbol else "BTCUSDT"
        ingest_bybit_bulk_history(
            symbol=target_symbol.upper(),
            category=args.category,
            exchange=exchange,
            start_year=getattr(args, "start_year", None),
            end_year=getattr(args, "end_year", None),
        )
        return

    if getattr(args, "fill_gaps", False):
        from app.ingestion.gap_filler import fill_all_gaps
        target_symbol = args.symbol[0] if args.symbol else "BTCUSDT"
        fill_all_gaps(
            symbol=target_symbol.upper(),
            exchange=exchange,
            category=args.category,
            interval=args.interval,
        )
        return

    if args.symbol:
        ingest_klines(
            exchange=exchange,
            category=args.category,
            symbols=args.symbol,
            interval=args.interval,
            reset_history=args.reset_history,
        )
        return

    ingest_klines(
        exchange=exchange,
        category=args.category,
        symbol_type=args.symbol_type,
        interval=args.interval,
        reset_history=args.reset_history,
    )


def run_dividends(args: argparse.Namespace) -> None:
    """
    Handle dividend synchronization and cleanup commands.
    """
    from app.services.dividend_service import (
        clean_invalid_dividend_mappings,
        fetch_and_save_symbol_history,
        link_existing_dividends_to_bingx,
        sync_all_bingx_history,
        sync_all_bybit_history,
        sync_upcoming_announcements,
    )

    if args.clean:
        logger.info("Cleaning invalid dividend mappings...")
        cleaned = clean_invalid_dividend_mappings()
        print(f"Cleaned {cleaned} invalid dividend associations.")
    elif args.sync_history:
        logger.info("Syncing full dividend history for all Bybit stocks/ETFs...")
        result = sync_all_bybit_history(max_workers=args.workers)
        print(
            f"History sync finished: {result['synced_instruments']}/{result['total_instruments']} "
            f"instruments synced, {result['total_records_saved']} records saved in {result['elapsed_seconds']}s."
        )
    elif args.sync_bingx_history:
        logger.info("Syncing full dividend history for all BingX stocks/ETFs...")
        result = sync_all_bingx_history(max_workers=args.workers)
        print(
            f"BingX history sync finished: {result['synced_instruments']}/{result['total_instruments']} "
            f"instruments synced, {result['total_records_saved']} records saved in {result['elapsed_seconds']}s."
        )
    elif args.link_bingx:
        logger.info("Linking existing dividends to BingX contract symbols...")
        count = link_existing_dividends_to_bingx()
        print(f"Linked {count} dividend records to BingX symbols.")
    elif args.sync_upcoming:
        logger.info("Syncing upcoming dividend announcements...")
        result = sync_upcoming_announcements()
        print(
            f"Upcoming sync finished: {result['synced_days']} days processed, "
            f"{result['events_saved']} events saved."
        )
    elif args.symbol:
        logger.info("Syncing dividend history for symbol %s...", args.symbol)
        count = fetch_and_save_symbol_history(args.symbol)
        print(f"Synced {count} dividend records for {args.symbol}.")


def main(argv: list[str] | None = None) -> None:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    )
    parser = build_parser()
    args = parser.parse_args(argv)

    validate_args(parser, args)

    ensure_tables_exist()

    if args.command == "instruments":
        run_instruments(args)
        return

    if args.command == "funding":
        run_funding(args)
        return

    if args.command == "klines":
        run_klines(args)
        return

    if args.command == "dividends":
        run_dividends(args)
        return


if __name__ == "__main__":
    main()
