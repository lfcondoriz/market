from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Date, DateTime, Index, Numeric, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class Dividend(Base):
    __tablename__ = "dividends"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    symbol: Mapped[str] = mapped_column(String(30), nullable=False, index=True)
    company_name: Mapped[str | None] = mapped_column(String(200))
    bybit_symbol: Mapped[str | None] = mapped_column(String(50), index=True)  # e.g. AAPLUSDT
    bingx_symbol: Mapped[str | None] = mapped_column(String(60), index=True)  # e.g. NCSKAAPL2USD-USDT
    quantfury_symbol: Mapped[str | None] = mapped_column(String(30), index=True)  # e.g. AAPL, SCHD
    asset_type: Mapped[str] = mapped_column(String(30), default="stock", index=True)  # stock / etf
    dividend_type: Mapped[str] = mapped_column(String(30), default="Cash")  # Cash, Special, ETF

    amount: Mapped[Decimal] = mapped_column(Numeric(14, 6), nullable=False)
    currency: Mapped[str] = mapped_column(String(10), default="USD")

    ex_dividend_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    record_date: Mapped[date | None] = mapped_column(Date)
    payment_date: Mapped[date | None] = mapped_column(Date, index=True)
    announcement_date: Mapped[date | None] = mapped_column(Date)

    indicated_annual_dividend: Mapped[Decimal | None] = mapped_column(Numeric(14, 6))
    dividend_yield_pct: Mapped[Decimal | None] = mapped_column(Numeric(8, 4))
    frequency: Mapped[str | None] = mapped_column(String(30))  # Quarterly, Monthly, Annual

    source: Mapped[str] = mapped_column(String(30), default="nasdaq")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    __table_args__ = (
        UniqueConstraint("symbol", "ex_dividend_date", "dividend_type", name="uq_symbol_ex_date_type"),
        Index("ix_dividends_ex_date_symbol", "ex_dividend_date", "symbol"),
    )
