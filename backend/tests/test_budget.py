from datetime import datetime, timedelta, timezone

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database.session import Base
from app.models.ai_usage import ProviderLimit
from app.ai.budget import reserve_budget, reconcile_budget, BudgetExceeded


def make_db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    return sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)()


def configure_provider(db, allowance=1000):
    now = datetime.now(timezone.utc)
    db.add(ProviderLimit(provider="test-provider", unit="tokens", monthly_allowance=allowance,
                         cap_fraction=0.40, period_start=now - timedelta(days=1),
                         period_end=now + timedelta(days=29), is_paid=True))
    db.commit()


def test_reservation_cannot_exceed_40_percent_cap():
    db = make_db()
    try:
        configure_provider(db)
        reservation = reserve_budget(db, "test-provider", "code_review", "task-1", 350)
        assert reservation["available_units"] == 50
        try:
            reserve_budget(db, "test-provider", "testing", "task-2", 51)
            assert False, "Expected budget rejection"
        except BudgetExceeded:
            pass
    finally:
        db.close()
        db.get_bind().dispose()


def test_reconciliation_releases_unused_reservation_and_records_actual_usage():
    db = make_db()
    try:
        configure_provider(db)
        reservation = reserve_budget(db, "test-provider", "code_review", "task-1", 300)
        result = reconcile_budget(db, reservation["id"], 220, "PROVIDER_REPORTED", 150, 70)
        assert result["actual_units"] == 220
        next_reservation = reserve_budget(db, "test-provider", "testing", "task-2", 180)
        assert next_reservation["status"] == "ACTIVE"
    finally:
        db.close()
        db.get_bind().dispose()


def test_global_budget_policy_can_be_increased_for_all_providers():
    from app.ai.budget import update_budget_policy, budget_summary
    db = make_db()
    try:
        configure_provider(db, allowance=1000)
        now = datetime.now(timezone.utc)
        db.add(ProviderLimit(provider="second-provider", unit="credits", monthly_allowance=500,
                             cap_fraction=0.40, period_start=now-timedelta(days=1),
                             period_end=now+timedelta(days=29), is_paid=True))
        db.commit()
        try:
            update_budget_policy(db, 60, confirm_increase=False)
            assert False, "Increasing budget must require confirmation"
        except BudgetExceeded:
            pass
        result = update_budget_policy(db, 60, confirm_increase=True)
        assert result["cap_percentage"] == 60
        summary = {row["provider"]: row for row in budget_summary(db)}
        assert summary["test-provider"]["cap_units"] == 600
        assert summary["second-provider"]["cap_units"] == 300
    finally:
        db.close()
        db.get_bind().dispose()

def test_global_budget_policy_can_be_reduced_without_confirmation():
    from app.ai.budget import update_budget_policy
    db = make_db()
    try:
        configure_provider(db)
        update_budget_policy(db, 30, confirm_increase=False)
        reservation = reserve_budget(db, "test-provider", "testing", "task-30", 300)
        assert reservation["cap_units"] == 300
    finally:
        db.close()
        db.get_bind().dispose()
