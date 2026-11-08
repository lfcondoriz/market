from datetime import datetime
from decimal import Decimal

from sqlalchemy import DateTime, Float, Integer, Numeric, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class FundingMetricSummary(Base):
    __tablename__ = "funding_metrics_summary"

    exchange: Mapped[str] = mapped_column(
        String(20),
        primary_key=True,
        default="bybit",
    )
    category: Mapped[str] = mapped_column(
        String(20),
        primary_key=True,
    )
    symbol: Mapped[str] = mapped_column(
        String(50),
        primary_key=True,
    )

    settled_funding_rate: Mapped[Decimal | None] = mapped_column(Numeric(20, 12), nullable=True)
    settled_funding_rate_timestamp: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # Last known market state (persistent fallback when market is closed)
    last_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    price_24h_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    turnover_24h: Mapped[float | None] = mapped_column(Float, nullable=True)

    sum_7d_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    avg_7d_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    sum_30d_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    avg_30d_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    sum_90d_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    avg_90d_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    sum_180d_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    avg_180d_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    sum_1y_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    avg_1y_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    sum_total_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    avg_total_pct: Mapped[float | None] = mapped_column(Float, nullable=True)

    funding_stddev: Mapped[float | None] = mapped_column(Float, nullable=True)
    stability_score: Mapped[float | None] = mapped_column(Float, nullable=True)

    history_count: Mapped[int] = mapped_column(Integer, default=0)
    pos_count: Mapped[int] = mapped_column(Integer, default=0)
    neg_count: Mapped[int] = mapped_column(Integer, default=0)
    zero_count: Mapped[int] = mapped_column(Integer, default=0)
    pos_ratio_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    total_pos_ratio_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    history_days: Mapped[float | None] = mapped_column(Float, nullable=True)

    # Advanced Microstructure & Predictive Metrics
    median_7d_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    median_30d_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    decay_ratio_24h_7d: Mapped[float | None] = mapped_column(Float, nullable=True)
    recent_24h_sum_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    recent_3d_sum_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    carry_quality_score: Mapped[float | None] = mapped_column(Float, nullable=True)

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )
