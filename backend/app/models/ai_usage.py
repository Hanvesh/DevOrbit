from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.database.session import Base


class ProviderLimit(Base):
    __tablename__ = "provider_usage_limits"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    provider: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    unit: Mapped[str] = mapped_column(String(40), default="tokens")
    monthly_allowance: Mapped[float] = mapped_column(Float)
    # Legacy per-provider field retained for existing SQLite databases.
    # Effective paid-provider cap is controlled by the global BudgetPolicy.
    cap_fraction: Mapped[float] = mapped_column(Float, default=0.40)
    period_start: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    period_end: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    is_paid: Mapped[bool] = mapped_column(Boolean, default=True)


class BudgetReservation(Base):
    __tablename__ = "ai_budget_reservations"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    provider: Mapped[str] = mapped_column(String(80), index=True)
    module: Mapped[str] = mapped_column(String(80))
    task_id: Mapped[str] = mapped_column(String(120), index=True)
    reserved_units: Mapped[float] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String(20), default="ACTIVE", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    reconciled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class UsageLedger(Base):
    __tablename__ = "ai_usage_ledger"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    provider: Mapped[str] = mapped_column(String(80), index=True)
    module: Mapped[str] = mapped_column(String(80))
    task_id: Mapped[str] = mapped_column(String(120), index=True)
    reservation_id: Mapped[str] = mapped_column(ForeignKey("ai_budget_reservations.id"))
    input_units: Mapped[float] = mapped_column(Float, default=0)
    output_units: Mapped[float] = mapped_column(Float, default=0)
    total_units: Mapped[float] = mapped_column(Float)
    usage_source: Mapped[str] = mapped_column(String(30))
    estimated_cost: Mapped[float] = mapped_column(Float, default=0)
    actual_cost: Mapped[float] = mapped_column(Float, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class BudgetPolicy(Base):
    __tablename__ = "ai_budget_policies"

    # A singleton row (id='global') applies the same percentage to every
    # configured paid provider. Provider units remain isolated.
    id: Mapped[str] = mapped_column(String(20), primary_key=True, default="global")
    # Legacy per-provider field retained for existing SQLite databases.
    # Effective paid-provider cap is controlled by the global BudgetPolicy.
    cap_fraction: Mapped[float] = mapped_column(Float, default=0.40)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc)
    )
