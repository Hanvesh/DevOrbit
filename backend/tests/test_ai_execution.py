import pytest
from datetime import datetime, timedelta, timezone
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database.session import Base
from app.models.ai_usage import ProviderLimit
from app.ai.execution import AIExecutionService
from app.ai.budget import BudgetExceeded
from app.ai.providers.base import AIProvider, ProviderResult

class FakePaidProvider(AIProvider):
    name = "paid-fake"
    is_paid = True
    def __init__(self): self.called = False
    async def health_check(self): return True
    async def generate(self, prompt, system=None):
        self.called = True
        return ProviderResult("ok", 10, 10, "PROVIDER_REPORTED")

@pytest.mark.asyncio
async def test_paid_provider_is_not_called_when_budget_is_exhausted():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    db = sessionmaker(bind=engine, expire_on_commit=False)()
    now = datetime.now(timezone.utc)
    db.add(ProviderLimit(provider="paid-fake", unit="tokens", monthly_allowance=100, cap_fraction=.4,
                         period_start=now-timedelta(days=1), period_end=now+timedelta(days=30), is_paid=True))
    db.commit()
    provider = FakePaidProvider()
    with pytest.raises(BudgetExceeded):
        await AIExecutionService().generate(db, provider, "code_review", "task", "x" * 1000)
    assert provider.called is False
    db.close()


@pytest.mark.asyncio
async def test_paid_provider_reserves_prompt_and_output_then_reconciles_usage():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    db = sessionmaker(bind=engine, expire_on_commit=False)()
    now = datetime.now(timezone.utc)
    db.add(ProviderLimit(provider="paid-fake", unit="tokens", monthly_allowance=10000, cap_fraction=.4,
                         period_start=now-timedelta(days=1), period_end=now+timedelta(days=30), is_paid=True))
    db.commit()
    provider = FakePaidProvider()
    result = await AIExecutionService().generate(db, provider, "code_review", "task-success", "review this")
    assert result.text == "ok"
    assert provider.called is True
    from app.models.ai_usage import UsageLedger
    ledger = db.query(UsageLedger).one()
    assert ledger.total_units == 20
    db.close()
    engine.dispose()
