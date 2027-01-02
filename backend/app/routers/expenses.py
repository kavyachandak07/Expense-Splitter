import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session, selectinload

from app.auth.dependencies import get_current_user, require_group_member
from app.database import get_db
from app.models.expense import Expense, ExpenseSplit, utcnow
from app.models.group import Group
from app.models.user import User
from app.schemas.expense import (
    ExpenseCreateRequest,
    ExpenseResponse,
    ExpenseSplitResponse,
    ExpenseUpdateRequest,
)
from app.services.ledger import (
    get_active_group_users_map,
    get_historical_group_users_map,
    lock_group_for_update,
    record_group_activity,
)
from app.services.splits import (
    SplitShare,
    SplitValidationError,
    calculate_equal_splits,
    calculate_percentage_splits,
    validate_exact_splits,
)

router = APIRouter(prefix="/api/groups/{group_id}/expenses", tags=["expenses"])


def _resolve_and_validate_splits(
    payload: ExpenseCreateRequest,
    member_ids: set[uuid.UUID],
) -> list[SplitShare]:
    if payload.paid_by not in member_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="paid_by user must be a member of the group",
        )

    try:
        if payload.split_type == "equal":
            if payload.participant_ids is not None:
                participant_ids = payload.participant_ids
            elif payload.splits is not None:
                participant_ids = [item.user_id for item in payload.splits]
            else:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="participant_ids or splits is required for equal splits",
                )
            if any(uid not in member_ids for uid in participant_ids):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="All split participants must be members of the group",
                )
            return calculate_equal_splits(payload.amount_paise, participant_ids)

        if not payload.splits:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"splits list is required for {payload.split_type} splits",
            )

        if any(item.user_id not in member_ids for item in payload.splits):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="All split participants must be members of the group",
            )

        if payload.split_type == "exact":
            exact_pairs: list[tuple[uuid.UUID, int]] = []
            for item in payload.splits:
                if item.amount_paise is None:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Each split must specify amount_paise for exact splits",
                    )
                exact_pairs.append((item.user_id, item.amount_paise))
            return validate_exact_splits(payload.amount_paise, exact_pairs)

        pct_pairs: list[tuple[uuid.UUID, int]] = []
        for item in payload.splits:
            if item.percentage_bps is None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Each split must specify percentage_bps for percentage splits",
                )
            pct_pairs.append((item.user_id, item.percentage_bps))
        return calculate_percentage_splits(payload.amount_paise, pct_pairs)
    except SplitValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


def _expense_lock_state(
    expense: Expense,
    active_member_ids: set[uuid.UUID],
) -> tuple[bool, str | None]:
    referenced_ids = {expense.paid_by, *(split.user_id for split in expense.splits)}
    if any(uid not in active_member_ids for uid in referenced_ids):
        return True, "Involves a member who has left the group"
    return False, None


def _serialize_expense(
    expense: Expense,
    users_by_id: dict[uuid.UUID, User],
    active_member_ids: set[uuid.UUID],
) -> ExpenseResponse:
    payer = users_by_id.get(expense.paid_by)
    sorted_splits = sorted(expense.splits, key=lambda s: str(s.user_id))
    is_locked, lock_reason = _expense_lock_state(expense, active_member_ids)
    return ExpenseResponse(
        id=expense.id,
        group_id=expense.group_id,
        paid_by=expense.paid_by,
        paid_by_name=payer.name if payer else "Unknown",
        title=expense.title,
        amount_paise=expense.amount_paise,
        split_type=expense.split_type,  # type: ignore[arg-type]
        is_locked=is_locked,
        lock_reason=lock_reason,
        created_at=expense.created_at,
        updated_at=expense.updated_at,
        splits=[
            ExpenseSplitResponse(
                user_id=split.user_id,
                user_name=users_by_id[split.user_id].name if split.user_id in users_by_id else "Unknown",
                amount_paise=split.amount_paise,
                percentage_bps=split.percentage_bps,
            )
            for split in sorted_splits
        ],
    )


@router.post("", response_model=ExpenseResponse, status_code=status.HTTP_201_CREATED)
def create_expense(
    payload: ExpenseCreateRequest,
    group: Group = Depends(require_group_member),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ExpenseResponse:
    """Create an expense and its splits atomically in one transaction."""
    lock_group_for_update(db, group.id)
    users_by_id = get_active_group_users_map(db, group.id)
    active_ids = set(users_by_id.keys())
    if current_user.id not in active_ids:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this group",
        )
    shares = _resolve_and_validate_splits(payload, active_ids)

    expense = Expense(
        group_id=group.id,
        paid_by=payload.paid_by,
        title=payload.title,
        amount_paise=payload.amount_paise,
        split_type=payload.split_type,
    )
    db.add(expense)
    db.flush()

    for share in shares:
        db.add(
            ExpenseSplit(
                expense_id=expense.id,
                user_id=share.user_id,
                amount_paise=share.amount_paise,
                percentage_bps=share.percentage_bps,
            )
        )

    db.commit()
    created = db.scalar(
        select(Expense).options(selectinload(Expense.splits)).where(Expense.id == expense.id)
    )
    assert created is not None
    return _serialize_expense(created, users_by_id, active_ids)


@router.get("", response_model=list[ExpenseResponse])
def list_expenses(
    limit: int = Query(default=200, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    group: Group = Depends(require_group_member),
    db: Session = Depends(get_db),
) -> list[ExpenseResponse]:
    """List chronological expense history for the group (newest first)."""
    users_by_id = get_historical_group_users_map(db, group.id)
    active_ids = set(get_active_group_users_map(db, group.id).keys())
    expenses = db.scalars(
        select(Expense)
        .options(selectinload(Expense.splits))
        .where(Expense.group_id == group.id)
        .order_by(Expense.created_at.desc(), Expense.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()
    return [_serialize_expense(expense, users_by_id, active_ids) for expense in expenses]


@router.put("/{expense_id}", response_model=ExpenseResponse)
def update_expense(
    expense_id: uuid.UUID,
    payload: ExpenseUpdateRequest,
    group: Group = Depends(require_group_member),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ExpenseResponse:
    """Validate new splits first, then replace the expense and its child splits atomically."""
    lock_group_for_update(db, group.id)
    expense = db.scalar(
        select(Expense)
        .options(selectinload(Expense.splits))
        .where(Expense.id == expense_id, Expense.group_id == group.id)
    )
    if expense is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Expense not found")

    users_by_id = get_active_group_users_map(db, group.id)
    active_ids = set(users_by_id.keys())
    if current_user.id not in active_ids:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this group",
        )
    is_locked, _ = _expense_lock_state(expense, active_ids)
    if is_locked:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot edit an expense involving a member who has left the group",
        )

    shares = _resolve_and_validate_splits(payload, active_ids)

    expense.title = payload.title
    expense.amount_paise = payload.amount_paise
    expense.paid_by = payload.paid_by
    expense.split_type = payload.split_type
    expense.updated_at = utcnow()

    db.execute(delete(ExpenseSplit).where(ExpenseSplit.expense_id == expense.id))
    db.flush()

    for share in shares:
        db.add(
            ExpenseSplit(
                expense_id=expense.id,
                user_id=share.user_id,
                amount_paise=share.amount_paise,
                percentage_bps=share.percentage_bps,
            )
        )

    record_group_activity(
        db,
        group_id=group.id,
        actor_id=current_user.id,
        event_type="expense_edited",
        message=f"{current_user.name} edited expense \"{expense.title}\"",
    )

    db.commit()
    db.expire_all()
    updated = db.scalar(
        select(Expense).options(selectinload(Expense.splits)).where(Expense.id == expense.id)
    )
    assert updated is not None
    return _serialize_expense(updated, users_by_id, active_ids)


@router.delete("/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_expense(
    expense_id: uuid.UUID,
    group: Group = Depends(require_group_member),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Atomically delete an expense and its child splits."""
    lock_group_for_update(db, group.id)
    expense = db.scalar(
        select(Expense)
        .options(selectinload(Expense.splits))
        .where(Expense.id == expense_id, Expense.group_id == group.id)
    )
    if expense is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Expense not found")

    active_ids = set(get_active_group_users_map(db, group.id).keys())
    if current_user.id not in active_ids:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this group",
        )
    is_locked, _ = _expense_lock_state(expense, active_ids)
    if is_locked:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete an expense involving a member who has left the group",
        )

    title = expense.title
    db.delete(expense)
    record_group_activity(
        db,
        group_id=group.id,
        actor_id=current_user.id,
        event_type="expense_deleted",
        message=f"{current_user.name} deleted expense \"{title}\"",
    )
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
