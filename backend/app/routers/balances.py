"""Balances inside a group: net balances, who owes whom, and the Settle-Up plan."""

from collections import Counter

from fastapi import APIRouter
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.balances import net_balances, who_owes_whom
from app.deps import DbSession, MemberGroup, load_member_ids
from app.models import Expense, ExpenseSplit, Group, Settlement
from app.schemas import BalancesOut, DebtOut, MemberBalance
from app.settle_up import settle_up

router = APIRouter(prefix="/groups/{group_id}/balances", tags=["balances"])


def load_paid_for(db: Session, group: Group) -> Counter[tuple[int, int]]:
    """Add up who has paid how much for whom, from every expense and every settlement."""
    shares = db.execute(
        select(Expense.paid_by_id, ExpenseSplit.user_id, func.sum(ExpenseSplit.share_paise))
        .join(ExpenseSplit, ExpenseSplit.expense_id == Expense.id)
        .where(Expense.group_id == group.id)
        .group_by(Expense.paid_by_id, ExpenseSplit.user_id)
    )
    payments = db.execute(
        select(Settlement.from_user_id, Settlement.to_user_id, func.sum(Settlement.amount_paise))
        .where(Settlement.group_id == group.id)
        .group_by(Settlement.from_user_id, Settlement.to_user_id)
    )
    paid_for: Counter[tuple[int, int]] = Counter()  # a dict in which missing entries count as 0
    for payer_id, person_id, paise in [*shares, *payments]:
        paid_for[payer_id, person_id] += paise
    return paid_for


@router.get("", response_model=BalancesOut)
def read_balances(group: MemberGroup, db: DbSession) -> BalancesOut:
    """Worked out from the expenses and settlements every time, so it can't disagree with them."""
    # Members are read last. The other way round, someone who joins and is put in an expense
    # between the two queries would be in paid_for but missing from the member list.
    paid_for = load_paid_for(db, group)
    balances = net_balances(load_member_ids(db, group), paid_for)
    return BalancesOut(
        members=[MemberBalance(user_id=id_, net_paise=net) for id_, net in balances.items()],
        debts=[DebtOut.model_validate(debt) for debt in who_owes_whom(paid_for)],
        settle_up=[DebtOut.model_validate(payment) for payment in settle_up(balances)],
    )
