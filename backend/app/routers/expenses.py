import csv
import io
import re
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Response, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import Expense, ExpenseSplit, Group, User
from app.routers.groups import get_group_for_member
from app.schemas import (
    ExpenseCreate,
    ExpenseDetailOut,
    ExpensePayerOut,
    ExpenseSplitDetailOut,
    ExpenseUpdate,
)
from app.security import get_current_user
from app.services.balances import format_inr
from app.services.splits import compute_splits

router = APIRouter(prefix="/groups/{group_id}/expenses", tags=["Expenses"])

_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def _sanitize_csv_cell(value: str) -> str:
    # Neutralize spreadsheet formula injection when CSV is opened in Excel/Sheets.
    if value.startswith(_FORMULA_PREFIXES):
        return f"'{value}"
    return value


def _slugify_filename(name: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9]+", "-", name.strip().lower()).strip("-")
    return slug or "group"


def _format_paise_plain(paise: int) -> str:
    abs_p = abs(paise)
    sign = "-" if paise < 0 else ""
    return f"{sign}{abs_p // 100}.{abs_p % 100:02d}"


def _fetch_group_expenses(db: Session, group_id: int) -> list[Expense]:
    return (
        db.query(Expense)
        .options(
            joinedload(Expense.payer),
            joinedload(Expense.editor),
            joinedload(Expense.splits).joinedload(ExpenseSplit.user),
        )
        .filter(Expense.group_id == group_id)
        .order_by(Expense.expense_date.desc(), Expense.id.desc())
        .all()
    )


def _validate_group_users(
    group: Group, paid_by_user_id: int, participant_ids: list[int]
) -> None:
    member_ids = {m.user_id for m in group.memberships}
    if paid_by_user_id not in member_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Payer must be a member of the group",
        )
    non_members = [uid for uid in participant_ids if uid not in member_ids]
    if non_members:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="All split participants must be members of the group",
        )


def _load_expense(db: Session, group_id: int, expense_id: int) -> Expense:
    expense = (
        db.query(Expense)
        .options(
            joinedload(Expense.payer),
            joinedload(Expense.editor),
            joinedload(Expense.splits).joinedload(ExpenseSplit.user),
        )
        .filter(Expense.id == expense_id, Expense.group_id == group_id)
        .first()
    )
    if expense is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Expense not found",
        )
    return expense


def _serialize_expense(expense: Expense) -> ExpenseDetailOut:
    splits = [
        ExpenseSplitDetailOut(
            id=split.id,
            user_id=split.user_id,
            name=split.user.name,
            owed_paise=split.owed_paise,
        )
        for split in sorted(expense.splits, key=lambda s: s.user_id)
    ]
    return ExpenseDetailOut(
        id=expense.id,
        group_id=expense.group_id,
        paid_by_user_id=expense.paid_by_user_id,
        paid_by=ExpensePayerOut(
            id=expense.payer.id,
            name=expense.payer.name,
            email=expense.payer.email,
        ),
        description=expense.description,
        amount_paise=expense.amount_paise,
        split_type=expense.split_type,
        expense_date=expense.expense_date,
        created_by=expense.created_by,
        created_at=expense.created_at,
        updated_at=expense.updated_at,
        updated_by=expense.updated_by,
        updated_by_name=expense.editor.name if expense.editor else None,
        splits=splits,
    )


@router.post("", response_model=ExpenseDetailOut, status_code=status.HTTP_201_CREATED)
def create_expense(
    group_id: int,
    payload: ExpenseCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    group = get_group_for_member(db, group_id, current_user.id)
    participant_ids = [p.user_id for p in payload.participants]
    _validate_group_users(group, payload.paid_by_user_id, participant_ids)

    try:
        split_pairs = compute_splits(
            payload.amount_paise, payload.split_type, payload.participants
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    expense = Expense(
        group_id=group_id,
        paid_by_user_id=payload.paid_by_user_id,
        description=payload.description,
        amount_paise=payload.amount_paise,
        split_type=payload.split_type,
        expense_date=payload.expense_date or datetime.now(timezone.utc),
        created_by=current_user.id,
    )
    db.add(expense)
    # flush() populates expense.id so Expense and ExpenseSplit rows commit atomically.
    db.flush()

    for user_id, owed_paise in split_pairs:
        db.add(
            ExpenseSplit(
                expense_id=expense.id,
                user_id=user_id,
                owed_paise=owed_paise,
            )
        )

    db.commit()
    created = _load_expense(db, group_id, expense.id)
    return _serialize_expense(created)


@router.get("", response_model=list[ExpenseDetailOut])
def list_expenses(
    group_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    get_group_for_member(db, group_id, current_user.id)
    expenses = _fetch_group_expenses(db, group_id)
    return [_serialize_expense(exp) for exp in expenses]


# Register /export before /{expense_id} so "export" is not parsed as an int ID.
@router.get("/export")
def export_expenses_csv(
    group_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    group = get_group_for_member(db, group_id, current_user.id)
    expenses = _fetch_group_expenses(db, group_id)

    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(
        [
            "Date",
            "Description",
            "Paid By",
            "Split Type",
            "Total (INR)",
            "Participant Shares",
            "Last Edited By",
        ]
    )

    for exp in expenses:
        shares = "; ".join(
            f"{split.user.name}: {format_inr(split.owed_paise)}"
            for split in sorted(exp.splits, key=lambda s: s.user_id)
        )
        last_editor = exp.editor.name if exp.editor else ""
        writer.writerow(
            [
                _sanitize_csv_cell(exp.expense_date.strftime("%Y-%m-%d")),
                _sanitize_csv_cell(exp.description),
                _sanitize_csv_cell(exp.payer.name),
                _sanitize_csv_cell(exp.split_type.capitalize()),
                _format_paise_plain(exp.amount_paise),
                _sanitize_csv_cell(shares),
                _sanitize_csv_cell(last_editor),
            ]
        )

    slug = _slugify_filename(group.name)
    return StreamingResponse(
        iter([buffer.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{slug}-expenses.csv"'
        },
    )


@router.get("/{expense_id}", response_model=ExpenseDetailOut)
def get_expense(
    group_id: int,
    expense_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    get_group_for_member(db, group_id, current_user.id)
    expense = _load_expense(db, group_id, expense_id)
    return _serialize_expense(expense)


@router.patch("/{expense_id}", response_model=ExpenseDetailOut)
def update_expense(
    group_id: int,
    expense_id: int,
    payload: ExpenseUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    group = get_group_for_member(db, group_id, current_user.id)
    expense = _load_expense(db, group_id, expense_id)

    updates = payload.model_dump(exclude_unset=True)
    for non_null_field in (
        "paid_by_user_id",
        "description",
        "amount_paise",
        "split_type",
        "expense_date",
    ):
        if non_null_field in updates and updates[non_null_field] is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"{non_null_field} cannot be null",
            )

    new_payer_id = updates.get("paid_by_user_id", expense.paid_by_user_id)
    if "description" in updates:
        expense.description = updates["description"]
    if "expense_date" in updates:
        expense.expense_date = updates["expense_date"]
    expense.paid_by_user_id = new_payer_id

    recompute_needed = any(
        key in updates for key in ("amount_paise", "split_type", "participants")
    )

    if recompute_needed:
        new_amount = updates.get("amount_paise", expense.amount_paise)
        new_split_type = updates.get("split_type", expense.split_type)

        if payload.participants is not None:
            effective_participants = payload.participants
        elif new_split_type == "equal":
            effective_participants = [
                {"user_id": split.user_id} for split in expense.splits
            ]
        else:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="participants are required when updating exact or percentage splits",
            )

        participant_ids = [
            p["user_id"] if isinstance(p, dict) else p.user_id
            for p in effective_participants
        ]
        _validate_group_users(group, new_payer_id, participant_ids)

        try:
            split_pairs = compute_splits(
                new_amount, new_split_type, effective_participants
            )
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

        expense.amount_paise = new_amount
        expense.split_type = new_split_type

        # Flush deletions before inserting replacement rows so uq_expense_split_user
        # does not collide inside the same transaction.
        expense.splits.clear()
        db.flush()
        for user_id, owed_paise in split_pairs:
            expense.splits.append(
                ExpenseSplit(user_id=user_id, owed_paise=owed_paise)
            )
    else:
        _validate_group_users(group, new_payer_id, [])

    expense.updated_at = datetime.now(timezone.utc)
    expense.updated_by = current_user.id

    db.commit()
    db.expire(expense)
    updated = _load_expense(db, group_id, expense.id)
    return _serialize_expense(updated)


@router.delete("/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_expense(
    group_id: int,
    expense_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    get_group_for_member(db, group_id, current_user.id)
    expense = _load_expense(db, group_id, expense_id)
    db.delete(expense)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
