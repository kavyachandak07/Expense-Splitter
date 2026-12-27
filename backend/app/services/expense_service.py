from decimal import Decimal
import math

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.models.category import ExpenseCategory
from app.models.expense import Expense, ExpensePayer, ExpenseSplit, SplitType
from app.models.group import Group, GroupMember, GroupRole
from app.models.user import User
from app.schemas.expense import (
    ExpenseCategoryResponse,
    ExpenseCreate,
    ExpenseListResponse,
    ExpensePayerResponse,
    ExpenseResponse,
    ExpenseSplitInput,
    ExpenseSplitResponse,
    ExpenseUpdate,
    PERCENTAGE_TOTAL,
)

BASIS_POINTS_TOTAL = 10_000


class ExpenseServiceError(Exception):
    """Base exception for expense management domain errors."""


class ExpenseNotFoundError(ExpenseServiceError):
    """Raised when the requested expense does not exist."""


class ExpenseGroupNotFoundError(ExpenseServiceError):
    """Raised when the requested group does not exist."""


class ExpenseCategoryNotFoundError(ExpenseServiceError):
    """Raised when a specified expense category does not exist."""


class ExpensePermissionError(ExpenseServiceError):
    """Raised when a user lacks permission to access or modify an expense."""


class ExpenseValidationError(ExpenseServiceError):
    """Raised when expense business rules or membership checks fail."""


def calculate_equal_splits(total_amount: int, user_ids: list[int]) -> dict[int, int]:
    """Divide integer paise equally across participants with deterministic remainders.

    Participants are ordered by ascending ``user_id`` so any remaining paise are
    always distributed to the lowest user IDs regardless of input ordering.
    """
    if total_amount <= 0:
        raise ExpenseValidationError("Total amount must be greater than zero.")
    if not user_ids:
        raise ExpenseValidationError("At least one split participant is required.")
    if len(set(user_ids)) != len(user_ids):
        raise ExpenseValidationError("Duplicate split participants are not allowed.")

    ordered_ids = sorted(user_ids)
    base_share, remainder = divmod(total_amount, len(ordered_ids))
    return {
        user_id: base_share + (1 if idx < remainder else 0)
        for idx, user_id in enumerate(ordered_ids)
    }


def calculate_percentage_splits(
    total_amount: int,
    entries: list[tuple[int, Decimal]],
) -> dict[int, tuple[int, Decimal]]:
    """Allocate integer paise by exact percentage using the Largest Remainder Method.

    All arithmetic is performed with exact integers in basis points (1% = 100 bps)
    so rounding never uses binary floating point and the resulting paise sum
    equals ``total_amount`` exactly. Ties break deterministically by ascending ``user_id``.
    """
    if total_amount <= 0:
        raise ExpenseValidationError("Total amount must be greater than zero.")
    if not entries:
        raise ExpenseValidationError("At least one split participant is required.")

    user_ids = [user_id for user_id, _ in entries]
    if len(set(user_ids)) != len(user_ids):
        raise ExpenseValidationError("Duplicate split participants are not allowed.")

    total_percentage = sum((pct for _, pct in entries), Decimal("0.00"))
    if total_percentage != PERCENTAGE_TOTAL:
        raise ExpenseValidationError(
            f"Split percentages must total exactly 100% (got {total_percentage}%)."
        )

    bps_entries: list[tuple[int, int, Decimal]] = []
    for user_id, pct in entries:
        if pct < Decimal("0") or pct > Decimal("100"):
            raise ExpenseValidationError("Percentage must be between 0 and 100.")
        quantized = pct.quantize(Decimal("0.01"))
        bps = int((quantized * 100).to_integral_exact())
        bps_entries.append((user_id, bps, quantized))

    if sum(bps for _, bps, _ in bps_entries) != BASIS_POINTS_TOTAL:
        raise ExpenseValidationError("Split percentages must total exactly 100%.")

    quotients: dict[int, int] = {}
    remainders: list[tuple[int, int]] = []
    pct_by_user: dict[int, Decimal] = {}

    for user_id, bps, quantized in bps_entries:
        q, r = divmod(total_amount * bps, BASIS_POINTS_TOTAL)
        quotients[user_id] = q
        remainders.append((r, user_id))
        pct_by_user[user_id] = quantized

    leftover = total_amount - sum(quotients.values())
    # Largest remainder first; deterministic tie-break by ascending user_id.
    remainders.sort(key=lambda item: (-item[0], item[1]))
    for idx in range(leftover):
        _, target_user_id = remainders[idx]
        quotients[target_user_id] += 1

    return {
        user_id: (quotients[user_id], pct_by_user[user_id])
        for user_id in sorted(quotients.keys())
    }


def _compute_splits(
    total_amount: int,
    split_type: SplitType,
    split_inputs: list[ExpenseSplitInput],
) -> list[tuple[int, int, Decimal | None]]:
    """Validate and resolve split inputs into (user_id, owed_amount, percentage) tuples."""
    if not split_inputs:
        raise ExpenseValidationError("At least one split participant is required.")

    user_ids = [s.user_id for s in split_inputs]
    if len(set(user_ids)) != len(user_ids):
        raise ExpenseValidationError("Duplicate split participants are not allowed.")

    if split_type == SplitType.EQUAL:
        for s in split_inputs:
            if s.owed_amount is not None:
                raise ExpenseValidationError(
                    "Do not specify owed_amount for equal splits."
                )
            if s.percentage is not None:
                raise ExpenseValidationError(
                    "Do not specify percentage for equal splits."
                )
        allocations = calculate_equal_splits(total_amount, user_ids)
        return [(uid, allocations[uid], None) for uid in sorted(allocations.keys())]

    if split_type == SplitType.PERCENTAGE:
        entries: list[tuple[int, Decimal]] = []
        for s in split_inputs:
            if s.percentage is None:
                raise ExpenseValidationError(
                    "Each participant must include a percentage for percentage splits."
                )
            if s.owed_amount is not None:
                raise ExpenseValidationError(
                    "Do not specify owed_amount for percentage splits."
                )
            entries.append((s.user_id, s.percentage))
        allocations = calculate_percentage_splits(total_amount, entries)
        return [
            (uid, amount, pct) for uid, (amount, pct) in allocations.items()
        ]

    if split_type == SplitType.CUSTOM:
        total_owed = 0
        resolved: list[tuple[int, int, Decimal | None]] = []
        for s in sorted(split_inputs, key=lambda item: item.user_id):
            if s.owed_amount is None:
                raise ExpenseValidationError(
                    "Each participant must include owed_amount (in paise) for custom splits."
                )
            if s.percentage is not None:
                raise ExpenseValidationError(
                    "Do not specify percentage for custom splits."
                )
            if s.owed_amount < 0:
                raise ExpenseValidationError("Split owed amount cannot be negative.")
            total_owed += s.owed_amount
            resolved.append((s.user_id, s.owed_amount, None))
        if total_owed != total_amount:
            raise ExpenseValidationError(
                f"Custom split amounts must sum to the expense total ({total_amount} paise; got {total_owed} paise)."
            )
        return resolved

    raise ExpenseValidationError("Unsupported split type.")


def _get_group_and_membership(
    db: Session,
    group_id: int,
    user_id: int,
) -> tuple[Group, GroupMember]:
    group = db.scalar(select(Group).where(Group.id == group_id))
    if group is None:
        raise ExpenseGroupNotFoundError("Group not found.")
    membership = db.scalar(
        select(GroupMember).where(
            GroupMember.group_id == group_id,
            GroupMember.user_id == user_id,
        )
    )
    if membership is None:
        raise ExpensePermissionError("You are not a member of this group.")
    return group, membership


def _require_category_exists(db: Session, category_id: int | None) -> None:
    if category_id is None:
        return
    category = db.scalar(
        select(ExpenseCategory.id).where(ExpenseCategory.id == category_id)
    )
    if category is None:
        raise ExpenseCategoryNotFoundError("Expense category not found.")


def _get_group_member_ids(db: Session, group_id: int) -> set[int]:
    return set(
        db.scalars(
            select(GroupMember.user_id).where(GroupMember.group_id == group_id)
        ).all()
    )


def _validate_membership(
    user_ids: list[int],
    member_ids: set[int],
    role_label: str,
) -> None:
    non_members = sorted({uid for uid in user_ids if uid not in member_ids})
    if non_members:
        joined = ", ".join(str(uid) for uid in non_members)
        raise ExpenseValidationError(
            f"All {role_label} must be members of the group (invalid user_id: {joined})."
        )


def _expense_eager_options():
    return (
        joinedload(Expense.category),
        joinedload(Expense.creator),
        selectinload(Expense.payers).joinedload(ExpensePayer.user),
        selectinload(Expense.splits).joinedload(ExpenseSplit.user),
    )


def _load_expense_or_raise(
    db: Session,
    expense_id: int,
    *,
    for_update: bool = False,
) -> Expense:
    if for_update:
        locked = db.scalar(
            select(Expense).where(Expense.id == expense_id).with_for_update()
        )
        if locked is None:
            raise ExpenseNotFoundError("Expense not found.")
    expense = db.scalar(
        select(Expense)
        .options(*_expense_eager_options())
        .where(Expense.id == expense_id)
    )
    if expense is None:
        raise ExpenseNotFoundError("Expense not found.")
    return expense


def _to_expense_response(expense: Expense) -> ExpenseResponse:
    sorted_payers = sorted(expense.payers, key=lambda p: p.user_id)
    sorted_splits = sorted(expense.splits, key=lambda s: s.user_id)
    split_type = sorted_splits[0].split_type if sorted_splits else SplitType.EQUAL

    return ExpenseResponse(
        id=expense.id,
        group_id=expense.group_id,
        description=expense.description,
        total_amount=expense.total_amount,
        category_id=expense.category_id,
        category_name=expense.category.name if expense.category is not None else None,
        created_by=expense.created_by,
        created_by_name=expense.creator.name,
        expense_date=expense.expense_date,
        notes=expense.notes,
        split_type=split_type,
        payers=[
            ExpensePayerResponse(
                user_id=p.user_id,
                name=p.user.name,
                email=p.user.email,
                paid_amount=p.paid_amount,
            )
            for p in sorted_payers
        ],
        splits=[
            ExpenseSplitResponse(
                user_id=s.user_id,
                name=s.user.name,
                email=s.user.email,
                owed_amount=s.owed_amount,
                percentage=s.percentage,
                split_type=s.split_type,
            )
            for s in sorted_splits
        ],
        created_at=expense.created_at,
        updated_at=expense.updated_at,
    )


def _require_can_modify_expense(
    expense: Expense,
    membership: GroupMember,
    current_user: User,
) -> None:
    if (
        membership.role != GroupRole.ADMIN
        and expense.created_by != current_user.id
    ):
        raise ExpensePermissionError(
            "Only the expense creator or a group admin can modify or delete this expense."
        )


def list_categories(db: Session) -> list[ExpenseCategoryResponse]:
    """Return all available expense categories ordered by name."""
    categories = db.scalars(
        select(ExpenseCategory).order_by(ExpenseCategory.name.asc())
    ).all()
    return [ExpenseCategoryResponse.model_validate(c) for c in categories]


def create_expense(
    db: Session,
    current_user: User,
    group_id: int,
    payload: ExpenseCreate,
) -> ExpenseResponse:
    """Create a shared expense with validated payers and split allocations."""
    _get_group_and_membership(db, group_id, current_user.id)
    _require_category_exists(db, payload.category_id)

    member_ids = _get_group_member_ids(db, group_id)
    _validate_membership([p.user_id for p in payload.payers], member_ids, "payers")
    _validate_membership(
        [s.user_id for s in payload.splits], member_ids, "split participants"
    )

    total_paid = sum(p.paid_amount for p in payload.payers)
    if total_paid != payload.total_amount:
        raise ExpenseValidationError(
            f"Total payer contributions ({total_paid} paise) must equal the expense total ({payload.total_amount} paise)."
        )

    resolved_splits = _compute_splits(
        payload.total_amount, payload.split_type, payload.splits
    )

    expense = Expense(
        group_id=group_id,
        description=payload.description,
        total_amount=payload.total_amount,
        category_id=payload.category_id,
        created_by=current_user.id,
        expense_date=payload.expense_date,
        notes=payload.notes,
    )
    try:
        db.add(expense)
        db.flush()

        for payer in sorted(payload.payers, key=lambda p: p.user_id):
            db.add(
                ExpensePayer(
                    expense_id=expense.id,
                    user_id=payer.user_id,
                    paid_amount=payer.paid_amount,
                )
            )

        for user_id, owed_amount, percentage in resolved_splits:
            db.add(
                ExpenseSplit(
                    expense_id=expense.id,
                    user_id=user_id,
                    owed_amount=owed_amount,
                    percentage=percentage,
                    split_type=payload.split_type,
                )
            )

        db.commit()
    except Exception:
        db.rollback()
        raise

    return _to_expense_response(_load_expense_or_raise(db, expense.id))


def list_group_expenses(
    db: Session,
    current_user: User,
    group_id: int,
    page: int = 1,
    page_size: int = 20,
    category_id: int | None = None,
) -> ExpenseListResponse:
    """Return a paginated list of expenses belonging to a group."""
    _get_group_and_membership(db, group_id, current_user.id)

    filters = [Expense.group_id == group_id]
    if category_id is not None:
        filters.append(Expense.category_id == category_id)

    total = db.scalar(select(func.count(Expense.id)).where(*filters)) or 0
    total_pages = math.ceil(total / page_size) if total > 0 else 0
    offset = (page - 1) * page_size

    expenses = db.scalars(
        select(Expense)
        .options(*_expense_eager_options())
        .where(*filters)
        .order_by(Expense.expense_date.desc(), Expense.id.desc())
        .offset(offset)
        .limit(page_size)
    ).all()

    return ExpenseListResponse(
        items=[_to_expense_response(expense) for expense in expenses],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def get_expense(
    db: Session,
    current_user: User,
    expense_id: int,
) -> ExpenseResponse:
    """Return details for a single expense (members of its group only)."""
    expense = _load_expense_or_raise(db, expense_id)
    _get_group_and_membership(db, expense.group_id, current_user.id)
    return _to_expense_response(expense)


def update_expense(
    db: Session,
    current_user: User,
    expense_id: int,
    payload: ExpenseUpdate,
) -> ExpenseResponse:
    """Update an expense's details, payers, and/or splits atomically."""
    expense = _load_expense_or_raise(db, expense_id, for_update=True)
    _, membership = _get_group_and_membership(db, expense.group_id, current_user.id)
    _require_can_modify_expense(expense, membership, current_user)

    fields_set = payload.model_fields_set

    if "category_id" in fields_set:
        _require_category_exists(db, payload.category_id)

    effective_total = (
        payload.total_amount
        if "total_amount" in fields_set and payload.total_amount is not None
        else expense.total_amount
    )

    member_ids: set[int] | None = None

    def _ensure_member_ids() -> set[int]:
        nonlocal member_ids
        if member_ids is None:
            member_ids = _get_group_member_ids(db, expense.group_id)
        return member_ids

    # Validate payers if updated or total_amount changed.
    updating_payers = "payers" in fields_set and payload.payers is not None
    if updating_payers:
        assert payload.payers is not None
        _validate_membership(
            [p.user_id for p in payload.payers], _ensure_member_ids(), "payers"
        )
        total_paid = sum(p.paid_amount for p in payload.payers)
        if total_paid != effective_total:
            raise ExpenseValidationError(
                f"Total payer contributions ({total_paid} paise) must equal the expense total ({effective_total} paise)."
            )
    elif "total_amount" in fields_set and effective_total != expense.total_amount:
        existing_paid = sum(p.paid_amount for p in expense.payers)
        if existing_paid != effective_total:
            raise ExpenseValidationError(
                f"Existing payer contributions ({existing_paid} paise) do not match the updated total ({effective_total} paise). Please provide updated payers."
            )

    # Validate and recompute splits if split_type, splits, or total_amount changed.
    existing_split_type = (
        expense.splits[0].split_type if expense.splits else SplitType.EQUAL
    )
    effective_split_type = (
        payload.split_type
        if "split_type" in fields_set and payload.split_type is not None
        else existing_split_type
    )
    updating_splits = (
        "splits" in fields_set or "split_type" in fields_set
    )
    recomputing_splits = updating_splits or (
        "total_amount" in fields_set and effective_total != expense.total_amount
    )

    resolved_splits: list[tuple[int, int, Decimal | None]] | None = None
    if recomputing_splits:
        if "splits" in fields_set and payload.splits is not None:
            split_inputs = payload.splits
            _validate_membership(
                [s.user_id for s in split_inputs],
                _ensure_member_ids(),
                "split participants",
            )
        else:
            # Reuse existing participants when only total_amount or split_type changed.
            if effective_split_type == SplitType.EQUAL:
                split_inputs = [
                    ExpenseSplitInput(user_id=s.user_id) for s in expense.splits
                ]
            elif effective_split_type == SplitType.PERCENTAGE:
                if any(s.percentage is None for s in expense.splits):
                    raise ExpenseValidationError(
                        "Please provide split percentages when changing to percentage split or updating the total amount."
                    )
                split_inputs = [
                    ExpenseSplitInput(user_id=s.user_id, percentage=s.percentage)
                    for s in expense.splits
                ]
            else:
                split_inputs = [
                    ExpenseSplitInput(user_id=s.user_id, owed_amount=s.owed_amount)
                    for s in expense.splits
                ]

        resolved_splits = _compute_splits(
            effective_total, effective_split_type, split_inputs
        )

    try:
        if "description" in fields_set and payload.description is not None:
            expense.description = payload.description
        if "total_amount" in fields_set and payload.total_amount is not None:
            expense.total_amount = payload.total_amount
        if "category_id" in fields_set:
            expense.category_id = payload.category_id
        if "expense_date" in fields_set and payload.expense_date is not None:
            expense.expense_date = payload.expense_date
        if "notes" in fields_set:
            expense.notes = payload.notes

        if updating_payers and payload.payers is not None:
            expense.payers.clear()
            db.flush()
            for payer in sorted(payload.payers, key=lambda p: p.user_id):
                expense.payers.append(
                    ExpensePayer(
                        expense_id=expense.id,
                        user_id=payer.user_id,
                        paid_amount=payer.paid_amount,
                    )
                )

        if resolved_splits is not None:
            expense.splits.clear()
            db.flush()
            for user_id, owed_amount, percentage in resolved_splits:
                expense.splits.append(
                    ExpenseSplit(
                        expense_id=expense.id,
                        user_id=user_id,
                        owed_amount=owed_amount,
                        percentage=percentage,
                        split_type=effective_split_type,
                    )
                )

        db.commit()
    except Exception:
        db.rollback()
        raise

    db.expire_all()
    return _to_expense_response(_load_expense_or_raise(db, expense.id))


def delete_expense(
    db: Session,
    current_user: User,
    expense_id: int,
) -> None:
    """Delete an expense and its associated payer/split records."""
    expense = _load_expense_or_raise(db, expense_id, for_update=True)
    _, membership = _get_group_and_membership(db, expense.group_id, current_user.id)
    _require_can_modify_expense(expense, membership, current_user)

    db.delete(expense)
    db.commit()
