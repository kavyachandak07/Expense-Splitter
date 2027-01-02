"""Expenses and balances of one group.

Every route depends on member_group(), so only members get in.
"""
import re
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Path
from pydantic import BaseModel
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import logic
from app.db import get_session
from app.groups import member_group, members_of
from app.models import Expense, Group, Settlement, Split

router = APIRouter(prefix="/api/groups/{group_id}")

# Times are stored in UTC. Show the date as it was in India.
IST = timedelta(hours=5, minutes=30)


class ExpenseForm(BaseModel):
    description: str
    amount: str               # rupees as typed, for example "250.50"
    payer_id: int
    split_type: str           # equal, exact or percent
    shares: dict[int, str]    # member id -> rupees or percent ("" for equal)


def to_hundredths(text: str) -> int:
    """"250.5" -> 25050. Works on the text, so no floating point rounding."""
    match = re.fullmatch(r"([0-9]{1,7})(?:\.([0-9]{1,2}))?", text.strip())
    if not match:
        raise ValueError("Enter numbers like 250 or 250.50")
    whole, fraction = match.group(1), match.group(2) or ""
    return int(whole) * 100 + int(fraction.ljust(2, "0"))


def build_splits(form: ExpenseForm, member_ids: list[int]):
    """Check the form. Return (description, amount in paise, list of Split rows)."""
    description = form.description.strip()
    if not 1 <= len(description) <= 100:
        raise ValueError("Description: 1 to 100 characters")
    if form.payer_id not in member_ids or not set(form.shares) <= set(member_ids):
        raise ValueError("Only group members can be in an expense")

    amount = to_hundredths(form.amount)
    chosen = [m for m in member_ids if m in form.shares]  # in joining order
    percents = {}
    if form.split_type == "equal":
        shares = logic.split_equal(amount, chosen)
    elif form.split_type == "exact":
        shares = logic.split_exact(amount, {m: to_hundredths(form.shares[m]) for m in chosen})
    elif form.split_type == "percent":
        percents = {m: to_hundredths(form.shares[m]) for m in chosen}
        shares = logic.split_percent(amount, percents)
    else:
        raise ValueError("Unknown split type")

    splits = [Split(user_id=m, share=s, percent=percents.get(m)) for m, s in shares.items()]
    return description, amount, splits


def save(expense: Expense, form: ExpenseForm, session: Session) -> dict:
    """Fill in an expense from the form and store it with its splits."""
    member_ids = [u.id for u in members_of(expense.group_id, session)]
    try:
        expense.description, expense.amount, splits = build_splits(form, member_ids)
    except ValueError as error:
        raise HTTPException(400, str(error))
    expense.payer_id = form.payer_id
    expense.split_type = form.split_type

    session.add(expense)
    session.flush()  # a new expense gets its id here
    session.execute(delete(Split).where(Split.expense_id == expense.id))
    for split in splits:
        split.expense_id = expense.id
        session.add(split)
    session.commit()
    return {"id": expense.id}


def find_expense(
    expense_id: int = Path(ge=1, le=2_147_483_647),
    group: Group = Depends(member_group),
    session: Session = Depends(get_session),
) -> Expense:
    expense = session.get(Expense, expense_id)
    # It must also belong to THIS group, or a member of one group could
    # change another group's expense by guessing its number.
    if expense is None or expense.group_id != group.id:
        raise HTTPException(404, "Expense not found")
    return expense


def expenses_with_splits(group_id: int, session: Session):
    """All expenses (newest first) and their splits, using two queries."""
    expenses = session.scalars(
        select(Expense).where(Expense.group_id == group_id).order_by(Expense.id.desc())
    ).all()
    splits = {e.id: [] for e in expenses}
    query = select(Split).join(Expense).where(Expense.group_id == group_id).order_by(Split.user_id)
    for split in session.scalars(query):
        splits[split.expense_id].append(split)
    return expenses, splits


@router.get("/expenses")
def list_expenses(group: Group = Depends(member_group), session: Session = Depends(get_session)):
    expenses, splits = expenses_with_splits(group.id, session)
    return [
        {
            "id": e.id,
            "description": e.description,
            "amount": e.amount,
            "payer_id": e.payer_id,
            "split_type": e.split_type,
            "created_at": (e.created_at + IST).date().isoformat(),
            "shares": [
                {"user_id": s.user_id, "share": s.share, "percent": s.percent}
                for s in splits[e.id]
            ],
        }
        for e in expenses
    ]


@router.post("/expenses", status_code=201)
def add_expense(
    form: ExpenseForm,
    group: Group = Depends(member_group),
    session: Session = Depends(get_session),
):
    return save(Expense(group_id=group.id), form, session)


@router.put("/expenses/{expense_id}")
def edit_expense(
    form: ExpenseForm,
    expense: Expense = Depends(find_expense),
    session: Session = Depends(get_session),
):
    return save(expense, form, session)


@router.delete("/expenses/{expense_id}")
def delete_expense(expense: Expense = Depends(find_expense), session: Session = Depends(get_session)):
    session.execute(delete(Split).where(Split.expense_id == expense.id))
    session.delete(expense)
    session.commit()
    return {"ok": True}


@router.get("/balances")
def group_balances(group: Group = Depends(member_group), session: Session = Depends(get_session)):
    """Balances are worked out fresh each time, so they can never be stale."""
    members = members_of(group.id, session)
    expenses, splits = expenses_with_splits(group.id, session)
    settlements = session.scalars(select(Settlement).where(Settlement.group_id == group.id))
    net = logic.balances(
        [u.id for u in members],
        [(e.payer_id, {s.user_id: s.share for s in splits[e.id]}) for e in expenses],
        [(s.from_id, s.to_id, s.amount) for s in settlements],
    )
    return [{"user_id": u.id, "name": u.name, "net": net[u.id]} for u in members]
