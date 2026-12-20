"""Balances inside a group: net balances, who owes whom, and the Settle-Up plan."""

from fastapi import APIRouter
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.balances import net_balances, who_owes_whom
from app.deps import DbSession, MemberGroup
from app.models import Expense, ExpenseSplit, Group, GroupMember
from app.schemas import BalancesOut, DebtOut, MemberBalance
from app.settle_up import settle_up

router = APIRouter(prefix="/groups/{group_id}/balances", tags=["balances"])


def load_paid_for(db: Session, group: Group) -> dict[tuple[int, int], int]:
    """Add up every split in the group by (who paid, whose share it was)."""
    rows = db.execute(
        select(Expense.paid_by_id, ExpenseSplit.user_id, func.sum(ExpenseSplit.share_paise))
        .join(ExpenseSplit, ExpenseSplit.expense_id == Expense.id)
        .where(Expense.group_id == group.id)
        .group_by(Expense.paid_by_id, ExpenseSplit.user_id)
    )
    return {(payer_id, person_id): paise for payer_id, person_id, paise in rows}


@router.get("", response_model=BalancesOut)
def read_balances(group: MemberGroup, db: DbSession) -> BalancesOut:
    """Worked out from the expenses every time, so it can never disagree with them."""
    # Expenses first, members second. The other way round, someone who joins and is put in an
    # expense between the two queries would be in paid_for but missing from the member list.
    paid_for = load_paid_for(db, group)
    member_ids = db.scalars(
        select(GroupMember.user_id)
        .where(GroupMember.group_id == group.id)
        .order_by(GroupMember.user_id)
    )
    balances = net_balances(member_ids, paid_for)
    return BalancesOut(
        members=[MemberBalance(user_id=id_, net_paise=net) for id_, net in balances.items()],
        debts=[DebtOut.model_validate(debt) for debt in who_owes_whom(paid_for)],
        settle_up=[DebtOut.model_validate(payment) for payment in settle_up(balances)],
    )
