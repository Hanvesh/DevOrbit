from app.ai.budget import reserve_budget, reconcile_budget
from app.ai.providers.base import AIProvider


class AIExecutionService:
    async def generate(self, db, provider: AIProvider, module: str, task_id: str,
                       prompt: str, system: str | None = None):
        estimate = provider.estimate_units(prompt, system)
        reservation = None
        if provider.is_paid:
            reservation = reserve_budget(
                db, provider.name, module, task_id, estimate
            )
        try:
            result = await provider.generate(prompt, system)
            if reservation:
                actual = (result.input_units or 0) + (result.output_units or 0)
                source = result.usage_source
                if actual <= 0:
                    actual = estimate
                    source = "LOCALLY_ESTIMATED"
                reconcile_budget(
                    db, reservation["id"], actual, source,
                    result.input_units or 0, result.output_units or 0
                )
            return result
        except Exception:
            # If provider outcome is uncertain, retain the conservative reservation
            # as estimated usage rather than refunding potentially consumed quota.
            if reservation:
                reconcile_budget(db, reservation["id"], estimate, "LOCALLY_ESTIMATED", estimate, 0)
            raise
