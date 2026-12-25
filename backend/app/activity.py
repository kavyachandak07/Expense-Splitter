"""Writes the lines of a group's history (see models.Activity).

Call these before the commit of the change itself. Both are then saved together or not at all, so
the history can't miss a change or mention one that never happened.
"""

from sqlalchemy.orm import Session

from app.models import Activity, ActivityKind, Expense, Settlement, User


def log_expense(
    db: Session,
    kind: ActivityKind,
    actor: User,
    expense: Expense,
    old_amount_paise: int | None = None,
) -> Activity:
    activity = Activity(
        group_id=expense.group_id,
        actor_id=actor.id,
        kind=kind,
        description=expense.description,
        amount_paise=expense.amount_paise,
        old_amount_paise=old_amount_paise,
        payer_id=expense.paid_by_id,
    )
    db.add(activity)
    return activity


def log_payment(db: Session, kind: ActivityKind, actor: User, payment: Settlement) -> Activity:
    activity = Activity(
        group_id=payment.group_id,
        actor_id=actor.id,
        kind=kind,
        amount_paise=payment.amount_paise,
        payer_id=payment.from_user_id,
        person_id=payment.to_user_id,
    )
    db.add(activity)
    return activity
