"""Settlements inside a group: record that somebody paid somebody back, list, undo."""

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.activity import log_payment
from app.deps import (
    CurrentUser,
    DbSession,
    IdInUrl,
    MemberGroup,
    MemberGroupToChange,
    load_member_ids,
    require_nobody_left,
)
from app.models import ActivityKind, Settlement, User
from app.schemas import SettlementInput, SettlementOut

router = APIRouter(prefix="/groups/{group_id}/settlements", tags=["settlements"])


def require_payer_or_receiver(payment: Settlement | SettlementInput, user: User) -> None:
    """Only the two people who were there know whether the money changed hands."""
    if user.id not in (payment.from_user_id, payment.to_user_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the person who paid or the person who was paid can do this",
        )


@router.post("", response_model=SettlementOut, status_code=status.HTTP_201_CREATED)
def record_settlement(
    data: SettlementInput, group: MemberGroupToChange, current_user: CurrentUser, db: DbSession
) -> Settlement:
    """Write down a payment that was made outside the app. No money moves here."""
    if not {data.from_user_id, data.to_user_id}.issubset(load_member_ids(db, group)):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Both people must be in this group"
        )
    require_payer_or_receiver(data, current_user)
    settlement = Settlement(
        group_id=group.id,
        from_user_id=data.from_user_id,
        to_user_id=data.to_user_id,
        amount_paise=data.amount_paise,
        created_by_id=current_user.id,
    )
    db.add(settlement)
    log_payment(db, ActivityKind.PAYMENT_RECORDED, current_user, settlement)
    group.balances_changed()
    db.commit()
    return settlement


@router.get("", response_model=list[SettlementOut])
def list_settlements(group: MemberGroup, db: DbSession) -> list[Settlement]:
    """Every payment in the group, newest first."""
    return list(
        db.scalars(
            select(Settlement).where(Settlement.group_id == group.id).order_by(Settlement.id.desc())
        )
    )


@router.delete("/{settlement_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_settlement(
    settlement_id: IdInUrl,
    group: MemberGroupToChange,
    current_user: CurrentUser,
    db: DbSession,
) -> None:
    """Undo a payment recorded by mistake. The balances go back to what they were."""
    settlement = db.scalar(
        select(Settlement).where(Settlement.id == settlement_id, Settlement.group_id == group.id)
    )
    if settlement is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Settlement not found")
    require_payer_or_receiver(settlement, current_user)
    require_nobody_left(db, group, {settlement.from_user_id, settlement.to_user_id})
    log_payment(db, ActivityKind.PAYMENT_UNDONE, current_user, settlement)
    db.delete(settlement)
    group.balances_changed()
    db.commit()
