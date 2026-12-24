from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from backend.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Organization(Base):
    __tablename__ = "organizations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False, default="Enterprise Workspace")
    industry: Mapped[str] = mapped_column(String(50), nullable=False, default="Telecom")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class DatasetIngestion(Base):
    __tablename__ = "dataset_ingestions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), default=1)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    industry: Mapped[str] = mapped_column(String(50), nullable=False, default="Telecom")
    row_count: Mapped[int] = mapped_column(Integer, nullable=False)
    duplicates_removed: Mapped[int] = mapped_column(Integer, default=0)
    missing_imputed: Mapped[int] = mapped_column(Integer, default=0)
    champion_model: Mapped[str] = mapped_column(String(80), nullable=False)
    baseline_churn_rate: Mapped[float] = mapped_column(Float, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class RetentionCampaign(Base):
    __tablename__ = "retention_campaigns"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), default=1)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    target_segment: Mapped[str] = mapped_column(String(120), nullable=False)
    offer_type: Mapped[str] = mapped_column(String(160), nullable=False)
    budget: Mapped[float] = mapped_column(Float, default=2500.0)
    target_count: Mapped[int] = mapped_column(Integer, default=0)
    projected_savings: Mapped[float] = mapped_column(Float, default=0.0)
    status: Mapped[str] = mapped_column(String(40), default="Active")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class WorkflowApproval(Base):
    __tablename__ = "workflow_approvals"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), default=1)
    customer_id: Mapped[str] = mapped_column(String(80), nullable=False)
    industry: Mapped[str] = mapped_column(String(50), default="Telecom")
    risk_score: Mapped[float] = mapped_column(Float, nullable=False)
    clv_at_risk: Mapped[float] = mapped_column(Float, nullable=False)
    segment_name: Mapped[str] = mapped_column(String(100), default="At-Risk Account")
    risk_summary: Mapped[str] = mapped_column(Text, nullable=False)
    recommended_strategy: Mapped[str] = mapped_column(Text, nullable=False)
    draft_subject: Mapped[str] = mapped_column(String(255), nullable=False)
    draft_message: Mapped[str] = mapped_column(Text, nullable=False)
    n8n_payload_json: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(40), default="pending_approval")
    outcome: Mapped[str] = mapped_column(String(40), default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)
