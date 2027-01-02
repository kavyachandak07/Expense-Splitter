from dataclasses import dataclass
import uuid

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.models.expense import Expense, ExpenseSplit
from app.models.group import Group, GroupActivity, GroupMember
from app.models.settlement import Settlement
from app.models.user import User
from app.services.debt_simplification import simplify_debts


@dataclass(frozen=True, slots=True)
class MemberBalance:
    """Net balance in integer paise for a single group member."""

    user_id: uuid.UUID
    name: str
    email: str
    upi_id: str | None
    net_balance_paise: int


@dataclass(frozen=True, slots=True)
class EnrichedSimplifiedTransfer:
    """Simplified settlement transfer enriched with display names and payee UPI ID."""

    payer_id: uuid.UUID
    payer_name: str
    payee_id: uuid.UUID
    payee_name: str
    payee_upi_id: str | None
    amount_paise: int


@dataclass(frozen=True, slots=True)
class GroupLedgerSummary:
    """Complete ledger-derived balance breakdown and minimal settlement plan."""

    group_id: uuid.UUID
    balances: list[MemberBalance]
    simplified_transfers: list[EnrichedSimplifiedTransfer]


def compute_group_balances(db: Session, group_id: uuid.UUID) -> GroupLedgerSummary:
    """Compute zero-drift member balances directly from expenses, splits, and settlements."""
    member_rows = db.execute(
        select(User)
        .join(GroupMember, GroupMember.user_id == User.id)
        .where(GroupMember.group_id == group_id)
        .order_by(User.name.asc(), User.id.asc())
    ).scalars().all()

    if not member_rows:
        return GroupLedgerSummary(group_id=group_id, balances=[], simplified_transfers=[])

    users_by_id = {user.id: user for user in member_rows}

    paid_totals = dict(
        db.execute(
            select(Expense.paid_by, func.coalesce(func.sum(Expense.amount_paise), 0))
            .where(Expense.group_id == group_id)
            .group_by(Expense.paid_by)
        ).all()
    )

    owed_totals = dict(
        db.execute(
            select(ExpenseSplit.user_id, func.coalesce(func.sum(ExpenseSplit.amount_paise), 0))
            .join(Expense, ExpenseSplit.expense_id == Expense.id)
            .where(Expense.group_id == group_id)
            .group_by(ExpenseSplit.user_id)
        ).all()
    )

    settled_out_totals = dict(
        db.execute(
            select(Settlement.payer_id, func.coalesce(func.sum(Settlement.amount_paise), 0))
            .where(Settlement.group_id == group_id)
            .group_by(Settlement.payer_id)
        ).all()
    )

    settled_in_totals = dict(
        db.execute(
            select(Settlement.payee_id, func.coalesce(func.sum(Settlement.amount_paise), 0))
            .where(Settlement.group_id == group_id)
            .group_by(Settlement.payee_id)
        ).all()
    )

    member_balances: list[MemberBalance] = []
    balance_pairs: list[tuple[uuid.UUID, int]] = []

    for user in member_rows:
        uid = user.id
        net_paise = (
            int(paid_totals.get(uid, 0))
            - int(owed_totals.get(uid, 0))
            + int(settled_out_totals.get(uid, 0))
            - int(settled_in_totals.get(uid, 0))
        )
        member_balances.append(
            MemberBalance(
                user_id=uid,
                name=user.name,
                email=user.email,
                upi_id=user.upi_id,
                net_balance_paise=net_paise,
            )
        )
        balance_pairs.append((uid, net_paise))

    raw_transfers = simplify_debts(balance_pairs)
    enriched_transfers = [
        EnrichedSimplifiedTransfer(
            payer_id=tx.payer_id,
            payer_name=users_by_id[tx.payer_id].name,
            payee_id=tx.payee_id,
            payee_name=users_by_id[tx.payee_id].name,
            payee_upi_id=users_by_id[tx.payee_id].upi_id,
            amount_paise=tx.amount_paise,
        )
        for tx in raw_transfers
    ]

    return GroupLedgerSummary(
        group_id=group_id,
        balances=member_balances,
        simplified_transfers=enriched_transfers,
    )


def get_active_group_users_map(db: Session, group_id: uuid.UUID) -> dict[uuid.UUID, User]:
    """Return active group members keyed by user_id."""
    users = db.execute(
        select(User)
        .join(GroupMember, GroupMember.user_id == User.id)
        .where(GroupMember.group_id == group_id)
    ).scalars().all()
    return {user.id: user for user in users}


def get_historical_group_users_map(db: Session, group_id: uuid.UUID) -> dict[uuid.UUID, User]:
    """Return all users active in the group or referenced in its expenses/settlements."""
    user_ids: set[uuid.UUID] = set(
        db.scalars(select(GroupMember.user_id).where(GroupMember.group_id == group_id)).all()
    )
    user_ids.update(
        db.scalars(select(Expense.paid_by).where(Expense.group_id == group_id)).all()
    )
    user_ids.update(
        db.scalars(
            select(ExpenseSplit.user_id)
            .join(Expense, ExpenseSplit.expense_id == Expense.id)
            .where(Expense.group_id == group_id)
        ).all()
    )
    user_ids.update(
        db.scalars(select(Settlement.payer_id).where(Settlement.group_id == group_id)).all()
    )
    user_ids.update(
        db.scalars(select(Settlement.payee_id).where(Settlement.group_id == group_id)).all()
    )

    if not user_ids:
        return {}
    users = db.scalars(select(User).where(User.id.in_(user_ids))).all()
    return {user.id: user for user in users}


def get_user_net_balances_by_group(
    db: Session,
    user_id: uuid.UUID,
    group_ids: list[uuid.UUID],
) -> dict[uuid.UUID, int]:
    if not group_ids:
        return {}

    paid = dict(
        db.execute(
            select(Expense.group_id, func.coalesce(func.sum(Expense.amount_paise), 0))
            .where(Expense.group_id.in_(group_ids), Expense.paid_by == user_id)
            .group_by(Expense.group_id)
        ).all()
    )
    owed = dict(
        db.execute(
            select(Expense.group_id, func.coalesce(func.sum(ExpenseSplit.amount_paise), 0))
            .join(Expense, ExpenseSplit.expense_id == Expense.id)
            .where(Expense.group_id.in_(group_ids), ExpenseSplit.user_id == user_id)
            .group_by(Expense.group_id)
        ).all()
    )
    settled_out = dict(
        db.execute(
            select(Settlement.group_id, func.coalesce(func.sum(Settlement.amount_paise), 0))
            .where(Settlement.group_id.in_(group_ids), Settlement.payer_id == user_id)
            .group_by(Settlement.group_id)
        ).all()
    )
    settled_in = dict(
        db.execute(
            select(Settlement.group_id, func.coalesce(func.sum(Settlement.amount_paise), 0))
            .where(Settlement.group_id.in_(group_ids), Settlement.payee_id == user_id)
            .group_by(Settlement.group_id)
        ).all()
    )

    return {
        gid: (
            int(paid.get(gid, 0))
            - int(owed.get(gid, 0))
            + int(settled_out.get(gid, 0))
            - int(settled_in.get(gid, 0))
        )
        for gid in group_ids
    }


def lock_group_for_update(db: Session, group_id: uuid.UUID) -> None:
    """Serialize concurrent ledger and membership mutations for a single group."""
    bind = db.get_bind()
    dialect_name = bind.dialect.name if bind is not None else ""
    if dialect_name == "postgresql":
        db.execute(
            select(Group.id).where(Group.id == group_id).with_for_update()
        ).scalar_one_or_none()
    elif dialect_name == "sqlite":
        db.execute(update(Group).where(Group.id == group_id).values(name=Group.name))


def record_group_activity(
    db: Session,
    *,
    group_id: uuid.UUID,
    actor_id: uuid.UUID | None,
    event_type: str,
    message: str,
) -> None:
    """Persist a group activity event inside the active transaction."""
    db.add(
        GroupActivity(
            group_id=group_id,
            actor_id=actor_id,
            event_type=event_type,
            message=message,
        )
    )
