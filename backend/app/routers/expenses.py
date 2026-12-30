"""Expenses inside a group: add, list, edit, delete."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.activity import log_expense
from app.deps import (
    CurrentUser,
    DbSession,
    IdInUrl,
    MemberGroup,
    MemberGroupToChange,
    load_member_ids,
    require_nobody_left,
)
from app.models import ActivityKind, Expense, ExpenseSplit, Group, utcnow
from app.schemas import EqualSplit, ExactSplit, ExpenseInput, ExpenseOut
from app.splits import SplitError, split_by_percent, split_equally, split_exactly

router = APIRouter(prefix="/groups/{group_id}/expenses", tags=["expenses"])


def get_expense_to_change(
    expense_id: IdInUrl, group: MemberGroupToChange, current_user: CurrentUser, db: DbSession
) -> Expense:
    """Load the expense named in the URL, if the logged-in user may edit or delete it."""
    # The group is locked (see MemberGroupToChange). Two people saving the same expense therefore
    # take turns, instead of mixing half of one split with half of the other.
    expense = db.scalar(
        select(Expense).where(Expense.id == expense_id, Expense.group_id == group.id)
    )
    if expense is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Expense not found")
    if current_user.id not in (expense.created_by_id, expense.paid_by_id):
        # 403, not 404: every member can already see this expense in the list.
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the person who added this expense or paid for it can change it",
        )
    people = {expense.paid_by_id, *(split.user_id for split in expense.splits)}
    require_nobody_left(db, group, people)
    return expense


ExpenseToChange = Annotated[Expense, Depends(get_expense_to_change)]


def build_splits(db: Session, group: Group, data: ExpenseInput) -> list[ExpenseSplit]:
    """Work out who owes what, as rows ready to save. Stops with 422 if the form is wrong."""
    split = data.split
    percents: dict[int, int] = {}
    try:
        if isinstance(split, EqualSplit):
            shares = split_equally(data.amount_paise, split.user_ids)
        elif isinstance(split, ExactSplit):
            typed = {share.user_id: share.share_paise for share in split.shares}
            shares = split_exactly(data.amount_paise, typed)
        else:
            percents = {share.user_id: share.percent_bp for share in split.shares}
            shares = split_by_percent(data.amount_paise, percents)
    except SplitError as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)) from None

    if not {data.paid_by_id, *shares}.issubset(load_member_ids(db, group)):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="The person who paid and everyone in the split must be in this group",
        )
    return [
        ExpenseSplit(user_id=user_id, share_paise=share, percent_bp=percents.get(user_id))
        for user_id, share in sorted(shares.items())
    ]


@router.post("", response_model=ExpenseOut, status_code=status.HTTP_201_CREATED)
def add_expense(
    data: ExpenseInput, group: MemberGroupToChange, current_user: CurrentUser, db: DbSession
) -> Expense:
    """Any member can add an expense, including one that somebody else paid for."""
    expense = Expense(
        group_id=group.id,
        created_by_id=current_user.id,
        description=data.description,
        amount_paise=data.amount_paise,
        paid_by_id=data.paid_by_id,
        split_type=data.split.type,
        splits=build_splits(db, group, data),
    )
    db.add(expense)
    log_expense(db, ActivityKind.EXPENSE_ADDED, current_user, expense)
    group.balances_changed()
    db.commit()
    return expense


@router.get("", response_model=list[ExpenseOut])
def list_expenses(group: MemberGroup, db: DbSession) -> list[Expense]:
    """Every expense in the group, newest first."""
    return list(
        db.scalars(
            select(Expense)
            .where(Expense.group_id == group.id)
            .order_by(Expense.id.desc())
            # One extra query loads the splits of all these expenses together, not one query each.
            .options(selectinload(Expense.splits))
        )
    )


@router.put("/{expense_id}", response_model=ExpenseOut)
def edit_expense(
    data: ExpenseInput,
    expense: ExpenseToChange,
    group: MemberGroupToChange,
    current_user: CurrentUser,
    db: DbSession,
) -> Expense:
    """Replace the expense with the form as it is now, and work out every share again."""
    new_splits = build_splits(db, group, data)
    old_amount = expense.amount_paise

    expense.description = data.description
    expense.amount_paise = data.amount_paise
    expense.paid_by_id = data.paid_by_id
    expense.split_type = data.split.type
    # Set by hand: the automatic update only fires if a column of the expense itself changed,
    # and an edit may change nothing but the splits.
    expense.updated_at = utcnow()

    # SQLAlchemy normally sends INSERTs before DELETEs, and the new rows would then clash with
    # the old ones (one split per person per expense). flush() sends the DELETEs first. Nothing
    # is final until commit(), so if anything fails the old splits are still there.
    expense.splits.clear()
    db.flush()
    expense.splits = new_splits
    log_expense(db, ActivityKind.EXPENSE_EDITED, current_user, expense, old_amount)
    group.balances_changed()
    db.commit()
    return expense


@router.delete("/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_expense(
    expense: ExpenseToChange,
    group: MemberGroupToChange,
    current_user: CurrentUser,
    db: DbSession,
) -> None:
    """Remove the expense. Its splits go with it, but the history keeps a line about it."""
    log_expense(db, ActivityKind.EXPENSE_DELETED, current_user, expense)
    db.delete(expense)
    group.balances_changed()
    db.commit()
