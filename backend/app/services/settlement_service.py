from datetime import datetime, timezone
import math

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models.group import Group, GroupMember, GroupRole
from app.models.settlement import Settlement, SettlementInitiatedBy, SettlementStatus
from app.models.user import User
from app.schemas.settlement import (
    SettlementCreate,
    SettlementListResponse,
    SettlementResponse,
    SettlementUpdate,
)
from app.services import balance_service


class SettlementServiceError(Exception):
    """Base exception for settlement management domain errors."""


class SettlementNotFoundError(SettlementServiceError):
    """Raised when the requested settlement does not exist."""


class SettlementGroupNotFoundError(SettlementServiceError):
    """Raised when the requested group does not exist."""


class SettlementPermissionError(SettlementServiceError):
    """Raised when a user lacks permission to access or modify a settlement."""


class SettlementValidationError(SettlementServiceError):
    """Raised when settlement amounts, users, or status transitions are invalid."""


class SettlementConflictError(SettlementServiceError):
    """Raised when a settlement conflicts with existing state or pending records."""


def _utc_now_naive() -> datetime:
    """Return current UTC timestamp (naive, matching MySQL DATETIME columns)."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _is_group_admin(membership: GroupMember) -> bool:
    """Robustly check whether a membership holds the admin role (case-insensitive)."""
    raw_role = getattr(membership.role, "value", membership.role)
    return str(raw_role).strip().lower() == GroupRole.ADMIN.value


def _expected_confirmer_id(settlement: Settlement) -> int:
    """Return the user_id who must independently confirm the settlement."""
    if settlement.initiated_by_role == SettlementInitiatedBy.RECEIVER:
        return int(settlement.payer_id)
    return int(settlement.receiver_id)


def _get_group_and_membership(
    db: Session,
    group_id: int,
    user_id: int,
    *,
    for_update: bool = False,
) -> tuple[Group, GroupMember]:
    stmt = select(Group).where(Group.id == group_id)
    if for_update:
        stmt = stmt.with_for_update()
    group = db.scalar(stmt)
    if group is None:
        raise SettlementGroupNotFoundError("Group not found.")

    membership = db.scalar(
        select(GroupMember).where(
            GroupMember.group_id == group_id,
            GroupMember.user_id == user_id,
        )
    )
    if membership is None:
        raise SettlementPermissionError("You are not a member of this group.")
    return group, membership


def _load_settlement_with_users(
    db: Session,
    settlement_id: int,
) -> Settlement:
    settlement = db.scalar(
        select(Settlement)
        .options(
            joinedload(Settlement.group),
            joinedload(Settlement.payer),
            joinedload(Settlement.receiver),
            joinedload(Settlement.creator),
            joinedload(Settlement.confirmer),
            joinedload(Settlement.canceller),
        )
        .where(Settlement.id == settlement_id)
    )
    if settlement is None:
        raise SettlementNotFoundError("Settlement not found.")
    return settlement


def _to_settlement_response(settlement: Settlement) -> SettlementResponse:
    return SettlementResponse(
        id=settlement.id,
        group_id=settlement.group_id,
        group_name=settlement.group.name,
        payer_id=settlement.payer_id,
        payer_name=settlement.payer.name,
        payer_email=settlement.payer.email,
        receiver_id=settlement.receiver_id,
        receiver_name=settlement.receiver.name,
        receiver_email=settlement.receiver.email,
        amount=int(settlement.amount),
        status=settlement.status,
        initiated_by_role=settlement.initiated_by_role,
        expected_confirmer_id=_expected_confirmer_id(settlement),
        settled_at=settlement.settled_at,
        confirmed_by=settlement.confirmed_by,
        confirmed_by_name=(
            settlement.confirmer.name if settlement.confirmer is not None else None
        ),
        confirmed_at=settlement.confirmed_at,
        cancelled_by=settlement.cancelled_by,
        cancelled_by_name=(
            settlement.canceller.name if settlement.canceller is not None else None
        ),
        cancelled_at=settlement.cancelled_at,
        cancellation_reason=settlement.cancellation_reason,
        notes=settlement.notes,
        created_by=settlement.created_by,
        created_by_name=settlement.creator.name if settlement.creator is not None else None,
        created_at=settlement.created_at,
        updated_at=settlement.updated_at,
    )


def _is_participant_or_admin(
    settlement: Settlement,
    membership: GroupMember,
    current_user: User,
) -> bool:
    return (
        _is_group_admin(membership)
        or int(current_user.id) == int(settlement.payer_id)
        or int(current_user.id) == int(settlement.receiver_id)
    )


def _validate_against_outstanding_debt(
    db: Session,
    group: Group,
    payer_id: int,
    receiver_id: int,
    amount: int,
    *,
    check_pending_overlap: bool = False,
) -> None:
    """Validate that a settlement matches the payer's debt and receiver's credit."""
    balances = balance_service.compute_group_balances_data(db, group)
    by_user = {m.user_id: m for m in balances.members}

    payer_bal = by_user[payer_id].net_balance if payer_id in by_user else 0
    receiver_bal = by_user[receiver_id].net_balance if receiver_id in by_user else 0

    if payer_bal >= 0:
        raise SettlementValidationError(
            "The selected payer does not currently owe money in this group."
        )
    if receiver_bal <= 0:
        raise SettlementValidationError(
            "The selected receiver is not currently owed money in this group."
        )

    payer_owes = -payer_bal
    receiver_owed = receiver_bal
    max_allowed = min(payer_owes, receiver_owed)

    if amount > max_allowed:
        raise SettlementValidationError(
            f"Settlement amount ({amount} paise) exceeds the valid outstanding debt "
            f"between these members ({max_allowed} paise)."
        )

    if check_pending_overlap:
        pending_sum = int(
            db.scalar(
                select(func.coalesce(func.sum(Settlement.amount), 0)).where(
                    Settlement.group_id == group.id,
                    Settlement.payer_id == payer_id,
                    Settlement.receiver_id == receiver_id,
                    Settlement.status == SettlementStatus.PENDING,
                )
            )
            or 0
        )
        if pending_sum + amount > max_allowed:
            raise SettlementConflictError(
                f"Existing pending settlements ({pending_sum} paise) plus this amount "
                f"({amount} paise) exceed the outstanding balance ({max_allowed} paise)."
            )


def resolve_settlement_initiation(
    *,
    current_user_id: int,
    payer_id: int,
    receiver_id: int,
    is_group_admin: bool,
    requested_role: SettlementInitiatedBy | None,
) -> tuple[SettlementInitiatedBy, int]:
    """Single authoritative backend resolver for settlement initiation & confirmation.

    Returns ``(initiated_by_role, expected_confirmer_id)``.

    Rules:
    - CASE A: ``current_user_id == payer_id`` -> ``('payer', receiver_id)``.
      Rejects contradictory ``requested_role == 'receiver'``.
    - CASE B: ``current_user_id == receiver_id`` -> ``('receiver', payer_id)``.
      Rejects contradictory ``requested_role == 'payer'``.
    - CASE C: ``current_user_id`` is neither participant:
      - If ``is_group_admin`` of this exact group: requires an explicit
        ``requested_role`` ('payer' -> receiver confirms; 'receiver' -> payer confirms).
      - Otherwise: raises ``SettlementPermissionError`` (HTTP 403).
    """
    if current_user_id == payer_id:
        if requested_role is not None and requested_role != SettlementInitiatedBy.PAYER:
            raise SettlementValidationError(
                "Contradictory initiation role: you are the payer, so initiated_by_role must be 'payer'."
            )
        return SettlementInitiatedBy.PAYER, receiver_id

    if current_user_id == receiver_id:
        if requested_role is not None and requested_role != SettlementInitiatedBy.RECEIVER:
            raise SettlementValidationError(
                "Contradictory initiation role: you are the receiver, so initiated_by_role must be 'receiver'."
            )
        return SettlementInitiatedBy.RECEIVER, payer_id

    if is_group_admin:
        if requested_role is None:
            raise SettlementValidationError(
                "Group admins initiating on behalf of other members must explicitly specify "
                "initiated_by_role ('payer' or 'receiver')."
            )
        expected_confirmer = (
            payer_id
            if requested_role == SettlementInitiatedBy.RECEIVER
            else receiver_id
        )
        return requested_role, expected_confirmer

    raise SettlementPermissionError(
        "Only the payer, the receiver, or a group admin can initiate a settlement."
    )


def create_settlement(
    db: Session,
    current_user: User,
    group_id: int,
    payload: SettlementCreate,
) -> SettlementResponse:
    """Record a new pending settlement initiated by payer, receiver, or group admin.

    All new settlements start as ``pending`` and require independent confirmation
    by the opposite participant:
    - Payer-initiated (or admin on behalf of payer) -> receiver must confirm.
    - Receiver-initiated (or admin on behalf of receiver) -> payer must confirm.
    """
    if payload.payer_id == payload.receiver_id:
        raise SettlementValidationError("Payer and receiver must be different users.")

    if payload.status != SettlementStatus.PENDING:
        raise SettlementValidationError(
            "All new settlements must start in 'pending' status until confirmed by the other participant."
        )

    # Lock the group row to serialize concurrent balance checks & settlement inserts.
    group, membership = _get_group_and_membership(
        db, group_id, current_user.id, for_update=True
    )

    initiated_by_role, _ = resolve_settlement_initiation(
        current_user_id=int(current_user.id),
        payer_id=int(payload.payer_id),
        receiver_id=int(payload.receiver_id),
        is_group_admin=_is_group_admin(membership),
        requested_role=payload.initiated_by_role,
    )

    member_ids = set(
        db.scalars(
            select(GroupMember.user_id).where(GroupMember.group_id == group_id)
        ).all()
    )
    if payload.payer_id not in member_ids:
        raise SettlementValidationError("Payer must be a member of this group.")
    if payload.receiver_id not in member_ids:
        raise SettlementValidationError("Receiver must be a member of this group.")

    _validate_against_outstanding_debt(
        db,
        group,
        payload.payer_id,
        payload.receiver_id,
        payload.amount,
        check_pending_overlap=True,
    )

    settlement = Settlement(
        group_id=group_id,
        payer_id=payload.payer_id,
        receiver_id=payload.receiver_id,
        amount=payload.amount,
        status=SettlementStatus.PENDING,
        initiated_by_role=initiated_by_role,
        settled_at=None,
        notes=payload.notes,
        created_by=current_user.id,
    )
    try:
        db.add(settlement)
        db.commit()
    except Exception:
        db.rollback()
        raise

    return _to_settlement_response(_load_settlement_with_users(db, settlement.id))


def list_group_settlements(
    db: Session,
    current_user: User,
    group_id: int,
    *,
    status_filter: SettlementStatus | None = None,
    page: int = 1,
    page_size: int = 20,
) -> SettlementListResponse:
    """Return paginated settlement history for a group (members only)."""
    _get_group_and_membership(db, group_id, current_user.id)

    filters = [Settlement.group_id == group_id]
    if status_filter is not None:
        filters.append(Settlement.status == status_filter)

    total = int(
        db.scalar(select(func.count(Settlement.id)).where(*filters)) or 0
    )
    total_pages = math.ceil(total / page_size) if total > 0 else 0
    offset = (page - 1) * page_size

    rows = db.scalars(
        select(Settlement)
        .options(
            joinedload(Settlement.group),
            joinedload(Settlement.payer),
            joinedload(Settlement.receiver),
            joinedload(Settlement.creator),
            joinedload(Settlement.confirmer),
            joinedload(Settlement.canceller),
        )
        .where(*filters)
        .order_by(Settlement.created_at.desc(), Settlement.id.desc())
        .offset(offset)
        .limit(page_size)
    ).all()

    return SettlementListResponse(
        items=[_to_settlement_response(row) for row in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def get_settlement(
    db: Session,
    current_user: User,
    settlement_id: int,
) -> SettlementResponse:
    """Return details for a single settlement (members of its group only)."""
    settlement = _load_settlement_with_users(db, settlement_id)
    _get_group_and_membership(db, settlement.group_id, current_user.id)
    return _to_settlement_response(settlement)


def update_settlement(
    db: Session,
    current_user: User,
    settlement_id: int,
    payload: SettlementUpdate,
) -> SettlementResponse:
    """Enforce two-way confirmation rules and immutability under row locks.

    Permission matrix:
    - Confirm payer-initiated (or admin-on-behalf-of-payer): **receiver only**.
    - Confirm receiver-initiated (or admin-on-behalf-of-receiver): **payer only**.
    - Initiator / creator can NEVER confirm their own record.
    - Non-participant admin can NEVER confirm a settlement.
    - Cancel pending: payer, receiver, or group admin.
    - Completed & cancelled records are **strictly immutable**.
    """
    initial_group_id = db.scalar(
        select(Settlement.group_id).where(Settlement.id == settlement_id)
    )
    if initial_group_id is None:
        raise SettlementNotFoundError("Settlement not found.")

    # Consistent lock order (Group -> Settlement) avoids deadlocks on MySQL 8.
    group, membership = _get_group_and_membership(
        db, initial_group_id, current_user.id, for_update=True
    )

    settlement = db.scalar(
        select(Settlement)
        .where(Settlement.id == settlement_id)
        .with_for_update()
    )
    if settlement is None:
        raise SettlementNotFoundError("Settlement not found.")

    if not _is_participant_or_admin(settlement, membership, current_user):
        raise SettlementPermissionError(
            "You do not have permission to modify this settlement."
        )

    current_status = settlement.status
    fields_set = payload.model_fields_set

    if current_status == SettlementStatus.COMPLETED:
        raise SettlementConflictError(
            "Completed settlements are immutable and cannot be modified, reversed, or cancelled."
        )

    if current_status == SettlementStatus.CANCELLED:
        if "status" in fields_set and payload.status != SettlementStatus.CANCELLED:
            raise SettlementValidationError(
                "Cannot change the status of a cancelled settlement."
            )
        raise SettlementConflictError("Cancelled settlements cannot be modified.")

    if "status" in fields_set and payload.status is not None:
        target_status = payload.status
        if target_status == SettlementStatus.PENDING:
            pass
        elif target_status == SettlementStatus.COMPLETED:
            required_confirmer = _expected_confirmer_id(settlement)
            if (
                settlement.created_by is not None
                and int(current_user.id) == int(settlement.created_by)
            ):
                raise SettlementPermissionError(
                    "You cannot confirm a settlement that you initiated."
                )
            if int(current_user.id) != required_confirmer:
                if settlement.initiated_by_role == SettlementInitiatedBy.RECEIVER:
                    raise SettlementPermissionError(
                        "Only the payer can confirm a receiver-initiated settlement."
                    )
                raise SettlementPermissionError(
                    "Only the receiver can confirm a payer-initiated settlement."
                )

            _validate_against_outstanding_debt(
                db,
                group,
                settlement.payer_id,
                settlement.receiver_id,
                int(settlement.amount),
                check_pending_overlap=False,
            )
            now = _utc_now_naive()
            settlement.status = SettlementStatus.COMPLETED
            settlement.confirmed_by = current_user.id
            settlement.confirmed_at = now
            settlement.settled_at = payload.settled_at or now
        elif target_status == SettlementStatus.CANCELLED:
            settlement.status = SettlementStatus.CANCELLED
            settlement.cancelled_by = current_user.id
            settlement.cancelled_at = _utc_now_naive()
            settlement.cancellation_reason = payload.cancellation_reason
    elif "settled_at" in fields_set:
        raise SettlementValidationError(
            "settled_at can only be set when the settlement is confirmed."
        )

    if "notes" in fields_set:
        settlement.notes = payload.notes

    try:
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.expire_all()
    return _to_settlement_response(_load_settlement_with_users(db, settlement.id))
