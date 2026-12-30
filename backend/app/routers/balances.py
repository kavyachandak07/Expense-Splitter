"""Balances inside a group: net balances, who owes whom, and the Settle-Up plan."""

from collections import Counter
from typing import Annotated

from fastapi import APIRouter, Depends, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.balances import net_balances, who_owes_whom
from app.cache import BalanceCache, get_balance_cache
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


def work_out_balances(db: Session, group: Group) -> BalancesOut:
    """From the expenses and settlements, so the answer can't disagree with them."""
    # Members are read last. The other way round, someone who joins and is put in an expense
    # between the two queries would be in paid_for but missing from the member list.
    paid_for = load_paid_for(db, group)
    member_ids = load_member_ids(db, group)
    balances = net_balances(member_ids, paid_for)
    return BalancesOut(
        members=[MemberBalance(user_id=id_, net_paise=balances[id_]) for id_ in member_ids],
        debts=[DebtOut.model_validate(debt) for debt in who_owes_whom(paid_for)],
        settle_up=[DebtOut.model_validate(payment) for payment in settle_up(balances)],
    )


@router.get("", response_model=BalancesOut)
def read_balances(
    group: MemberGroup,
    db: DbSession,
    cache: Annotated[BalanceCache, Depends(get_balance_cache)],
    response: Response,
) -> BalancesOut:
    """Nothing is looked up in the cache before MemberGroup has checked who is asking."""
    balances = cache.get(group)
    response.headers["X-Cache"] = "miss" if balances is None else "hit"  # to see it working
    if balances is None:
        balances = work_out_balances(db, group)
        cache.save(group, balances)
    return balances
