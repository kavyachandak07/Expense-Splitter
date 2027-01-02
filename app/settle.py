"""Settle up: the suggested payments, and the record of payments made."""
from fastapi import APIRouter, Depends, HTTPException, Path
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import logic
from app.db import get_session
from app.expenses import IST, group_balances, to_hundredths
from app.groups import member_group, members_of
from app.models import Group, Settlement

router = APIRouter(prefix="/api/groups/{group_id}")


class PaymentForm(BaseModel):
    from_id: int
    to_id: int
    amount: str  # rupees as typed


@router.get("/settle-plan")
def settle_plan(group: Group = Depends(member_group), session: Session = Depends(get_session)):
    """Who should pay whom so that everyone ends up at zero."""
    net = {row["user_id"]: row["net"] for row in group_balances(group, session)}
    return [
        {"from_id": sender, "to_id": receiver, "amount": amount}
        for sender, receiver, amount in logic.settle_up(net)
    ]


@router.get("/settlements")
def list_payments(group: Group = Depends(member_group), session: Session = Depends(get_session)):
    query = select(Settlement).where(Settlement.group_id == group.id).order_by(Settlement.id.desc())
    return [
        {
            "id": s.id,
            "from_id": s.from_id,
            "to_id": s.to_id,
            "amount": s.amount,
            "created_at": (s.created_at + IST).date().isoformat(),
        }
        for s in session.scalars(query)
    ]


@router.post("/settlements", status_code=201)
def record_payment(
    form: PaymentForm,
    group: Group = Depends(member_group),
    session: Session = Depends(get_session),
):
    member_ids = {u.id for u in members_of(group.id, session)}
    if form.from_id == form.to_id or not {form.from_id, form.to_id} <= member_ids:
        raise HTTPException(400, "A payment is between two different group members")
    try:
        amount = to_hundredths(form.amount)
    except ValueError as error:
        raise HTTPException(400, str(error))
    if amount == 0:
        raise HTTPException(400, "Amount must be more than zero")

    payment = Settlement(group_id=group.id, from_id=form.from_id, to_id=form.to_id, amount=amount)
    session.add(payment)
    session.commit()
    return {"id": payment.id}


@router.delete("/settlements/{payment_id}")
def undo_payment(
    payment_id: int = Path(ge=1, le=2_147_483_647),
    group: Group = Depends(member_group),
    session: Session = Depends(get_session),
):
    payment = session.get(Settlement, payment_id)
    if payment is None or payment.group_id != group.id:
        raise HTTPException(404, "Payment not found")
    session.delete(payment)
    session.commit()
    return {"ok": True}
