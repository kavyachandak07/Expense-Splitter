"""Batch ledger balance queries across groups and direct 1:1 friendships.

All computations strictly sum integer paise across non-deleted records without
storing mutable running totals. Sign convention: positive means others owe the
user, negative means the user owes others.
"""

from collections import defaultdict
from collections.abc import Sequence
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Expense, ExpensePayer, ExpenseSplit, Settlement


async def compute_group_balances_map(
    db: AsyncSession,
    group_ids: Sequence[UUID],
) -> dict[UUID, dict[UUID, int]]:
    """Return {group_id: {user_id: net_paise}} for all groups in 4 batch queries."""
    unique_ids = list(dict.fromkeys(group_ids))
    if not unique_ids:
        return {}

    result: dict[UUID, dict[UUID, int]] = {gid: defaultdict(int) for gid in unique_ids}

    paid_rows = (
        await db.execute(
            select(
                Expense.group_id,
                ExpensePayer.user_id,
                func.coalesce(func.sum(ExpensePayer.amount_paise), 0),
            )
            .join(Expense, Expense.id == ExpensePayer.expense_id)
            .where(
                Expense.group_id.in_(unique_ids),
                Expense.deleted_at.is_(None),
                ExpensePayer.deleted_at.is_(None),
            )
            .group_by(Expense.group_id, ExpensePayer.user_id)
        )
    ).all()
    for gid, uid, total in paid_rows:
        if gid is not None:
            result[gid][uid] += int(total)

    owed_rows = (
        await db.execute(
            select(
                Expense.group_id,
                ExpenseSplit.user_id,
                func.coalesce(func.sum(ExpenseSplit.amount_paise), 0),
            )
            .join(Expense, Expense.id == ExpenseSplit.expense_id)
            .where(
                Expense.group_id.in_(unique_ids),
                Expense.deleted_at.is_(None),
                ExpenseSplit.deleted_at.is_(None),
            )
            .group_by(Expense.group_id, ExpenseSplit.user_id)
        )
    ).all()
    for gid, uid, total in owed_rows:
        if gid is not None:
            result[gid][uid] -= int(total)

    settled_out_rows = (
        await db.execute(
            select(
                Settlement.group_id,
                Settlement.from_user_id,
                func.coalesce(func.sum(Settlement.amount_paise), 0),
            )
            .where(
                Settlement.group_id.in_(unique_ids),
                Settlement.deleted_at.is_(None),
            )
            .group_by(Settlement.group_id, Settlement.from_user_id)
        )
    ).all()
    for gid, uid, total in settled_out_rows:
        if gid is not None:
            result[gid][uid] += int(total)

    settled_in_rows = (
        await db.execute(
            select(
                Settlement.group_id,
                Settlement.to_user_id,
                func.coalesce(func.sum(Settlement.amount_paise), 0),
            )
            .where(
                Settlement.group_id.in_(unique_ids),
                Settlement.deleted_at.is_(None),
            )
            .group_by(Settlement.group_id, Settlement.to_user_id)
        )
    ).all()
    for gid, uid, total in settled_in_rows:
        if gid is not None:
            result[gid][uid] -= int(total)

    return {gid: dict(user_map) for gid, user_map in result.items()}


async def compute_group_spend_map(
    db: AsyncSession,
    group_ids: Sequence[UUID],
) -> dict[UUID, int]:
    """Return total active expense spend in integer paise per group."""
    unique_ids = list(dict.fromkeys(group_ids))
    if not unique_ids:
        return {}

    rows = (
        await db.execute(
            select(
                Expense.group_id,
                func.coalesce(func.sum(Expense.amount_paise), 0),
            )
            .where(
                Expense.group_id.in_(unique_ids),
                Expense.deleted_at.is_(None),
            )
            .group_by(Expense.group_id)
        )
    ).all()
    spend = {gid: 0 for gid in unique_ids}
    for gid, total in rows:
        if gid is not None:
            spend[gid] = int(total)
    return spend


async def compute_direct_friend_balances(
    db: AsyncSession,
    user_id: UUID,
    friend_ids: Sequence[UUID],
) -> dict[UUID, int]:
    """Compute net 1:1 non-group balances (group_id IS NULL) between user and friends.

    Positive means friend owes user; negative means user owes friend.
    """
    unique_friends = {fid for fid in friend_ids if fid != user_id}
    balances: dict[UUID, int] = {fid: 0 for fid in unique_friends}
    if not unique_friends:
        return balances

    candidate_exp_ids = (
        await db.scalars(
            select(Expense.id).where(
                Expense.group_id.is_(None),
                Expense.deleted_at.is_(None),
                or_(
                    Expense.id.in_(
                        select(ExpensePayer.expense_id).where(
                            ExpensePayer.user_id == user_id,
                            ExpensePayer.deleted_at.is_(None),
                        )
                    ),
                    Expense.id.in_(
                        select(ExpenseSplit.expense_id).where(
                            ExpenseSplit.user_id == user_id,
                            ExpenseSplit.deleted_at.is_(None),
                        )
                    ),
                ),
            )
        )
    ).all()

    if candidate_exp_ids:
        payers = (
            await db.execute(
                select(
                    ExpensePayer.expense_id,
                    ExpensePayer.user_id,
                    ExpensePayer.amount_paise,
                ).where(
                    ExpensePayer.expense_id.in_(candidate_exp_ids),
                    ExpensePayer.deleted_at.is_(None),
                )
            )
        ).all()
        splits = (
            await db.execute(
                select(
                    ExpenseSplit.expense_id,
                    ExpenseSplit.user_id,
                    ExpenseSplit.amount_paise,
                ).where(
                    ExpenseSplit.expense_id.in_(candidate_exp_ids),
                    ExpenseSplit.deleted_at.is_(None),
                )
            )
        ).all()

        exp_participants: dict[UUID, set[UUID]] = defaultdict(set)
        exp_user_paid: dict[UUID, int] = defaultdict(int)
        exp_user_owed: dict[UUID, int] = defaultdict(int)

        for eid, uid, amt in payers:
            exp_participants[eid].add(uid)
            if uid == user_id:
                exp_user_paid[eid] += int(amt)
        for eid, uid, amt in splits:
            exp_participants[eid].add(uid)
            if uid == user_id:
                exp_user_owed[eid] += int(amt)

        for eid in candidate_exp_ids:
            others = exp_participants[eid] - {user_id}
            if len(others) == 1:
                peer_id = next(iter(others))
                if peer_id in balances:
                    balances[peer_id] += exp_user_paid[eid] - exp_user_owed[eid]

    out_rows = (
        await db.execute(
            select(
                Settlement.to_user_id,
                func.coalesce(func.sum(Settlement.amount_paise), 0),
            )
            .where(
                Settlement.group_id.is_(None),
                Settlement.deleted_at.is_(None),
                Settlement.from_user_id == user_id,
                Settlement.to_user_id.in_(unique_friends),
            )
            .group_by(Settlement.to_user_id)
        )
    ).all()
    for peer_id, total in out_rows:
        balances[peer_id] += int(total)

    in_rows = (
        await db.execute(
            select(
                Settlement.from_user_id,
                func.coalesce(func.sum(Settlement.amount_paise), 0),
            )
            .where(
                Settlement.group_id.is_(None),
                Settlement.deleted_at.is_(None),
                Settlement.to_user_id == user_id,
                Settlement.from_user_id.in_(unique_friends),
            )
            .group_by(Settlement.from_user_id)
        )
    ).all()
    for peer_id, total in in_rows:
        balances[peer_id] -= int(total)

    return balances
