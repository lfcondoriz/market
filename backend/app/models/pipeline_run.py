from datetime import datetime
from sqlalchemy import BigInteger, Column, DateTime, Integer, String, Text, func
from app.models.base import Base


class PipelineRun(Base):
    """
    Audit log and observability record for data ingestion pipeline runs.
    Tracks execution status, records processed, duration, and error traces.
    """

    __tablename__ = "pipeline_runs"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    pipeline_name = Column(String(50), nullable=False, index=True)
    exchange = Column(String(20), nullable=False, default="all", index=True)
    status = Column(String(20), nullable=False, default="running", index=True)  # running, success, failed
    trigger_type = Column(String(20), nullable=False, default="scheduled")      # scheduled, manual, cli
    records_inserted = Column(Integer, nullable=False, default=0)
    duration_ms = Column(Integer, nullable=False, default=0)
    started_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now(), index=True)
    finished_at = Column(DateTime(timezone=True), nullable=True)
    error_message = Column(Text, nullable=True)

    def __repr__(self) -> str:
        return (
            f"<PipelineRun(id={self.id}, pipeline='{self.pipeline_name}', "
            f"exchange='{self.exchange}', status='{self.status}', records={self.records_inserted})>"
        )
