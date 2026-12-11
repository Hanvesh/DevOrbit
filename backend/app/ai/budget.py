from datetime import datetime, timezone
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from app.models.ai_usage import ProviderLimit, BudgetReservation, UsageLedger, BudgetPolicy


class BudgetExceeded(Exception):
    pass


def get_budget_policy(db: Session) -> BudgetPolicy:
    policy = db.get(BudgetPolicy, "global")
    if policy is None:
        policy = BudgetPolicy(id="global", cap_fraction=0.40)
        db.add(policy)
        db.commit()
        db.refresh(policy)
    return policy


def update_budget_policy(db: Session, cap_percentage: float, confirm_increase: bool = False) -> dict:
    if not 0 < cap_percentage <= 100:
        raise BudgetExceeded("Global AI budget must be greater than 0% and no more than 100%")
    policy = get_budget_policy(db)
    current = float(policy.cap_fraction) * 100
    if cap_percentage > current and not confirm_increase:
        raise BudgetExceeded("Increasing the global AI budget requires explicit confirmation")
    policy.cap_fraction = cap_percentage / 100.0
    policy.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(policy)
    return {"cap_percentage": cap_percentage, "previous_cap_percentage": current,
            "updated_at": policy.updated_at, "applies_to": "all configured paid providers"}


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _period_limit(db: Session, provider: str, now: datetime | None = None) -> ProviderLimit:
    limit = db.scalar(select(ProviderLimit).where(ProviderLimit.provider == provider))
    if not limit:
        raise BudgetExceeded(f"No monthly allowance configured for provider '{provider}'")
    current = _utc(now or datetime.now(timezone.utc))
    if not (_utc(limit.period_start) <= current < _utc(limit.period_end)):
        raise BudgetExceeded(f"Provider '{provider}' is outside its configured billing period")
    return limit


def usage_totals(db: Session, provider: str, period_start: datetime, period_end: datetime) -> tuple[float, float]:
    # SQLite stores DateTime values without timezone metadata; normalize query bounds.
    start = _utc(period_start).replace(tzinfo=None)
    end = _utc(period_end).replace(tzinfo=None)
    used = db.scalar(select(func.coalesce(func.sum(UsageLedger.total_units), 0)).where(
        UsageLedger.provider == provider, UsageLedger.created_at >= start, UsageLedger.created_at < end
    )) or 0.0
    reserved = db.scalar(select(func.coalesce(func.sum(BudgetReservation.reserved_units), 0)).where(
        BudgetReservation.provider == provider, BudgetReservation.status == "ACTIVE",
        BudgetReservation.created_at >= start, BudgetReservation.created_at < end
    )) or 0.0
    return float(used), float(reserved)


def reserve_budget(db: Session, provider: str, module: str, task_id: str, estimated_units: float) -> dict:
    if estimated_units <= 0:
        raise BudgetExceeded("Estimated usage must be greater than zero")
    # SQLite serializes writers. BEGIN IMMEDIATE ensures concurrent reservations
    # cannot both observe the same remaining capacity and overspend the cap.
    # Materialize the default singleton before acquiring the reservation lock.
    # This avoids a first-use commit accidentally releasing BEGIN IMMEDIATE.
    get_budget_policy(db)
    try:
        db.connection().exec_driver_sql("BEGIN IMMEDIATE")
        limit = _period_limit(db, provider)
        used, reserved = usage_totals(db, provider, limit.period_start, limit.period_end)
        cap = float(limit.monthly_allowance) * float(get_budget_policy(db).cap_fraction)
        available = max(0.0, cap - used - reserved)
        if estimated_units > available:
            raise BudgetExceeded(
                f"AI budget exceeded for {provider}: requested {estimated_units:g} {limit.unit}; "
                f"available {available:g} {limit.unit}; hard cap {cap:g} {limit.unit}"
            )
        reservation = BudgetReservation(
            id=str(uuid4()), provider=provider, module=module, task_id=task_id,
            reserved_units=estimated_units, status="ACTIVE"
        )
        db.add(reservation)
        db.commit()
        return {"id": reservation.id, "provider": provider, "reserved_units": estimated_units,
               "status": "ACTIVE", "cap_units": cap, "used_units": used,
               "available_units": available - estimated_units, "unit": limit.unit}
    except Exception:
        db.rollback()
        raise


def reconcile_budget(db: Session, reservation_id: str, actual_units: float, usage_source: str,
                     input_units: float = 0, output_units: float = 0) -> dict:
    reservation = db.get(BudgetReservation, reservation_id)
    if not reservation:
        raise BudgetExceeded("Reservation not found")
    if reservation.status != "ACTIVE":
        raise BudgetExceeded("Reservation has already been reconciled")
    limit = _period_limit(db, reservation.provider)
    used, other_reserved = usage_totals(db, reservation.provider, limit.period_start, limit.period_end)
    other_reserved = max(0.0, other_reserved - reservation.reserved_units)
    cap = float(limit.monthly_allowance) * float(get_budget_policy(db).cap_fraction)
    # A provider-reported overrun is recorded honestly. It is not hidden or
    # refunded; flag it so the UI can show that provider-side usage exceeded estimate.
    if actual_units > reservation.reserved_units and used + other_reserved + actual_units > cap:
        overrun = True
    else:
        overrun = False
    reservation.status = "RECONCILED"
    reservation.reconciled_at = datetime.now(timezone.utc)
    ledger = UsageLedger(
        provider=reservation.provider, module=reservation.module, task_id=reservation.task_id,
        reservation_id=reservation.id, input_units=input_units, output_units=output_units,
        total_units=actual_units, usage_source=usage_source,
    )
    db.add(ledger)
    db.commit()
    return {"reservation_id": reservation.id, "actual_units": actual_units,
            "usage_source": usage_source, "provider_reported_overrun": overrun}


def budget_summary(db: Session) -> list[dict]:
    rows = db.scalars(select(ProviderLimit)).all()
    result = []
    for limit in rows:
        used, reserved = usage_totals(db, limit.provider, limit.period_start, limit.period_end)
        cap = float(limit.monthly_allowance) * float(get_budget_policy(db).cap_fraction)
        result.append({"provider": limit.provider, "unit": limit.unit,
                       "monthly_allowance": limit.monthly_allowance, "cap_fraction": get_budget_policy(db).cap_fraction,
                       "cap_percentage": get_budget_policy(db).cap_fraction * 100,
                       "cap_units": cap, "used_percentage_of_devorbit_cap": ((used + reserved) / cap * 100 if cap else 0), "used_units": used, "reserved_units": reserved,
                       "available_units": max(0.0, cap - used - reserved),
                       "usage_percent_of_provider_allowance": (used + reserved) / limit.monthly_allowance * 100})
    return result
