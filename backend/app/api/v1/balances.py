from __future__ import annotations

from collections import defaultdict
from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.errors import ApiError
from app.core.money import (
    SettlementPayment,
    build_upi_deep_link,
    compute_net_balances,
    compute_pairwise_debts,
    simplify_debts,
)
from app.db.models import (
    Expense,
    ExpensePayer,
    ExpenseSplit,
    Friendship,
    Group,
    GroupMember,
    Profile,
    Settlement,
)
from app.db.session import get_db
from app.domain.balances import (
    compute_direct_friend_balances,
    compute_group_balances_map,
    compute_group_spend_map,
)
from app.domain.expenses import as_utc

router = APIRouter(prefix="/balances", tags=["balances"])
group_plan_router = APIRouter(prefix="/groups", tags=["balances"])


class UserRefOut(BaseModel):
    """Lightweight user profile snapshot for balance and transfer cards."""

    user_id: UUID
    full_name: str
    upi_id: str | None
    avatar_url: str | None


class GroupBalanceSummaryOut(BaseModel):
    """Caller's net balance inside one group alongside spend total."""

    group_id: UUID
    group_name: str
    group_type: str
    simplify_debts: bool
    archived_at: datetime | None
    net_paise: int
    total_spend_paise: int
    member_count: int


class FriendBalanceSummaryOut(BaseModel):
    """Caller's direct 1:1 non-group balance with an accepted friend."""

    friendship_id: UUID
    user_id: UUID
    full_name: str
    email: str
    upi_id: str | None
    avatar_url: str | None
    net_paise: int
    upi_link: str | None


class OverallBalancesOut(BaseModel):
    """Aggregate balances across groups and 1:1 friends."""

    total_net_paise: int
    you_are_owed_paise: int
    you_owe_paise: int
    groups_net_paise: int
    direct_net_paise: int
    groups: list[GroupBalanceSummaryOut]
    friends: list[FriendBalanceSummaryOut]


class MemberBalanceOut(BaseModel):
    """One active group member's net balance and identity."""

    user_id: UUID
    email: str
    full_name: str
    upi_id: str | None
    avatar_url: str | None
    role: str
    net_paise: int


class SuggestedTransferOut(BaseModel):
    """Suggested settle-up payment transfer from debtor to creditor."""

    from_user: UserRefOut
    to_user: UserRefOut
    amount_paise: int
    upi_link: str | None


class CategoryTotalOut(BaseModel):
    """Total group spending aggregated by expense category."""

    category: str
    amount_paise: int
    expense_count: int


class GroupSettleUpPlanOut(BaseModel):
    """Complete group balance sheet, Totals breakdown, and settle-up plan."""

    group_id: UUID
    group_name: str
    group_type: str
    group_archived: bool
    group_simplify_debts: bool
    effective_simplify: bool
    my_role: str
    my_net_paise: int
    total_spend_paise: int
    total_settled_paise: int
    expense_count: int
    settlement_count: int
    member_balances: list[MemberBalanceOut]
    suggested_payments: list[SuggestedTransferOut]
    simplified_payments: list[SuggestedTransferOut]
    pairwise_payments: list[SuggestedTransferOut]
    category_totals: list[CategoryTotalOut]


def _hydrate_transfers(
    payments: list[SettlementPayment],
    users_by_str: dict[str, Profile],
    *,
    note: str,
) -> list[SuggestedTransferOut]:
    items: list[SuggestedTransferOut] = []
    for tx in payments:
        from_p = users_by_str.get(tx.from_user_id)
        to_p = users_by_str.get(tx.to_user_id)
        if from_p is None or to_p is None:
            continue
        upi_link = (
            build_upi_deep_link(
                payee_vpa=to_p.upi_id,
                payee_name=to_p.full_name,
                amount_paise=tx.amount_paise,
                note=note,
            )
            if to_p.upi_id
            else None
        )
        items.append(
            SuggestedTransferOut(
                from_user=UserRefOut(
                    user_id=from_p.id,
                    full_name=from_p.full_name,
                    upi_id=from_p.upi_id,
                    avatar_url=from_p.avatar_url,
                ),
                to_user=UserRefOut(
                    user_id=to_p.id,
                    full_name=to_p.full_name,
                    upi_id=to_p.upi_id,
                    avatar_url=to_p.avatar_url,
                ),
                amount_paise=tx.amount_paise,
                upi_link=upi_link,
            )
        )
    return items


@router.get("", response_model=OverallBalancesOut)
async def get_overall_balances(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> OverallBalancesOut:
    """Return dynamic overall net position, per-group balances, and 1:1 balances."""
    uid = current_user.id

    group_rows = (
        (
            await db.execute(
                select(Group)
                .join(GroupMember, GroupMember.group_id == Group.id)
                .where(
                    Group.deleted_at.is_(None),
                    GroupMember.user_id == uid,
                    GroupMember.deleted_at.is_(None),
                )
                .order_by(Group.created_at.desc())
            )
        )
        .scalars()
        .all()
    )

    group_ids = [g.id for g in group_rows]
    group_balances = await compute_group_balances_map(db, group_ids)
    group_spends = await compute_group_spend_map(db, group_ids)

    member_counts_raw: dict[UUID, int] = defaultdict(int)
    if group_ids:
        active_members = (
            (
                await db.execute(
                    select(GroupMember.group_id).where(
                        GroupMember.group_id.in_(group_ids),
                        GroupMember.deleted_at.is_(None),
                    )
                )
            )
            .scalars()
            .all()
        )
        for gid in active_members:
            member_counts_raw[gid] += 1

    group_summaries: list[GroupBalanceSummaryOut] = []
    groups_net = 0
    you_are_owed = 0
    you_owe = 0

    for grp in group_rows:
        net = group_balances.get(grp.id, {}).get(uid, 0)
        groups_net += net
        if net > 0:
            you_are_owed += net
        elif net < 0:
            you_owe += -net
        group_summaries.append(
            GroupBalanceSummaryOut(
                group_id=grp.id,
                group_name=grp.name,
                group_type=grp.group_type,
                simplify_debts=grp.simplify_debts,
                archived_at=as_utc(grp.archived_at) if grp.archived_at else None,
                net_paise=net,
                total_spend_paise=group_spends.get(grp.id, 0),
                member_count=member_counts_raw.get(grp.id, 0),
            )
        )

    friendships = (
        await db.scalars(
            select(Friendship).where(
                Friendship.deleted_at.is_(None),
                Friendship.status == "accepted",
                or_(
                    Friendship.requester_id == uid,
                    Friendship.addressee_id == uid,
                ),
            )
        )
    ).all()

    peer_ids = [
        f.addressee_id if f.requester_id == uid else f.requester_id for f in friendships
    ]
    direct_balances = await compute_direct_friend_balances(db, uid, peer_ids)

    peers_by_id: dict[UUID, Profile] = {}
    if peer_ids:
        peer_rows = (
            await db.scalars(select(Profile).where(Profile.id.in_(peer_ids)))
        ).all()
        peers_by_id = {p.id: p for p in peer_rows}

    friend_summaries: list[FriendBalanceSummaryOut] = []
    direct_net = 0
    for f in friendships:
        peer_id = f.addressee_id if f.requester_id == uid else f.requester_id
        peer = peers_by_id.get(peer_id)
        if peer is None:
            continue
        net = direct_balances.get(peer_id, 0)
        direct_net += net
        if net > 0:
            you_are_owed += net
        elif net < 0:
            you_owe += -net
        upi_link = (
            build_upi_deep_link(
                payee_vpa=peer.upi_id,
                payee_name=peer.full_name,
                amount_paise=-net,
                note="SplitIt 1:1 Settle up",
            )
            if net < 0 and peer.upi_id
            else None
        )
        friend_summaries.append(
            FriendBalanceSummaryOut(
                friendship_id=f.id,
                user_id=peer.id,
                full_name=peer.full_name,
                email=peer.email,
                upi_id=peer.upi_id,
                avatar_url=peer.avatar_url,
                net_paise=net,
                upi_link=upi_link,
            )
        )

    friend_summaries.sort(key=lambda item: (-abs(item.net_paise), item.full_name.lower()))

    return OverallBalancesOut(
        total_net_paise=groups_net + direct_net,
        you_are_owed_paise=you_are_owed,
        you_owe_paise=you_owe,
        groups_net_paise=groups_net,
        direct_net_paise=direct_net,
        groups=group_summaries,
        friends=friend_summaries,
    )


async def build_group_settle_up_plan(
    db: AsyncSession,
    *,
    group_id: UUID,
    caller_id: UUID,
    simplify: bool | None = None,
) -> GroupSettleUpPlanOut:
    """Compute member balances, Totals stats, and simplified or pairwise payments."""
    row = (
        await db.execute(
            select(Group, GroupMember)
            .join(GroupMember, GroupMember.group_id == Group.id)
            .where(
                and_(
                    Group.id == group_id,
                    Group.deleted_at.is_(None),
                    GroupMember.user_id == caller_id,
                    GroupMember.deleted_at.is_(None),
                )
            )
        )
    ).first()
    if row is None:
        exists = await db.scalar(
            select(Group.id).where(Group.id == group_id, Group.deleted_at.is_(None))
        )
        if exists is None:
            raise ApiError(404, "group_not_found", "Group was not found.")
        raise ApiError(403, "forbidden", "Only group members can view balances.")

    group, caller_membership = row

    member_rows = (
        await db.execute(
            select(GroupMember, Profile)
            .join(Profile, Profile.id == GroupMember.user_id)
            .where(
                GroupMember.group_id == group_id,
                GroupMember.deleted_at.is_(None),
            )
        )
    ).all()

    active_member_strs = [str(gm.user_id) for gm, _ in member_rows]
    profiles_by_str: dict[str, Profile] = {str(prof.id): prof for _, prof in member_rows}

    expenses = (
        await db.scalars(
            select(Expense).where(
                Expense.group_id == group_id,
                Expense.deleted_at.is_(None),
            )
        )
    ).all()

    exp_ids = [e.id for e in expenses]
    payers_by_exp: dict[UUID, dict[str, int]] = defaultdict(dict)
    splits_by_exp: dict[UUID, dict[str, int]] = defaultdict(dict)
    if exp_ids:
        payer_rows = (
            await db.scalars(
                select(ExpensePayer).where(
                    ExpensePayer.expense_id.in_(exp_ids),
                    ExpensePayer.deleted_at.is_(None),
                )
            )
        ).all()
        for pr in payer_rows:
            payers_by_exp[pr.expense_id][str(pr.user_id)] = int(pr.amount_paise)

        split_rows = (
            await db.scalars(
                select(ExpenseSplit).where(
                    ExpenseSplit.expense_id.in_(exp_ids),
                    ExpenseSplit.deleted_at.is_(None),
                )
            )
        ).all()
        for sr in split_rows:
            splits_by_exp[sr.expense_id][str(sr.user_id)] = int(sr.amount_paise)

    expense_tuples = [
        (payers_by_exp[e.id], splits_by_exp[e.id])
        for e in expenses
        if e.id in payers_by_exp
    ]

    settlement_rows = (
        await db.scalars(
            select(Settlement).where(
                Settlement.group_id == group_id,
                Settlement.deleted_at.is_(None),
            )
        )
    ).all()
    settlement_tuples = [
        SettlementPayment(
            from_user_id=str(s.from_user_id),
            to_user_id=str(s.to_user_id),
            amount_paise=int(s.amount_paise),
        )
        for s in settlement_rows
    ]

    net_map = compute_net_balances(active_member_strs, expense_tuples, settlement_tuples)
    simplified_raw = simplify_debts(net_map)
    pairwise_raw = compute_pairwise_debts(
        active_member_strs, expense_tuples, settlement_tuples
    )

    extra_uid_strs = {
        uid_str
        for tx in [*simplified_raw, *pairwise_raw]
        for uid_str in (tx.from_user_id, tx.to_user_id)
        if uid_str not in profiles_by_str
    }
    if extra_uid_strs:
        extra_profiles = (
            await db.scalars(
                select(Profile).where(Profile.id.in_([UUID(s) for s in extra_uid_strs]))
            )
        ).all()
        for prof in extra_profiles:
            profiles_by_str[str(prof.id)] = prof

    simplified = _hydrate_transfers(
        simplified_raw, profiles_by_str, note=f"SplitIt {group.name}"
    )
    pairwise = _hydrate_transfers(
        pairwise_raw, profiles_by_str, note=f"SplitIt {group.name}"
    )

    effective_simplify = group.simplify_debts if simplify is None else simplify
    suggested = simplified if effective_simplify else pairwise

    member_balances = [
        MemberBalanceOut(
            user_id=prof.id,
            email=prof.email,
            full_name=prof.full_name,
            upi_id=prof.upi_id,
            avatar_url=prof.avatar_url,
            role=gm.role,
            net_paise=net_map.get(str(prof.id), 0),
        )
        for gm, prof in sorted(
            member_rows,
            key=lambda item: (
                -net_map.get(str(item[1].id), 0),
                item[1].full_name.lower(),
            ),
        )
    ]

    cat_amounts: dict[str, int] = defaultdict(int)
    cat_counts: dict[str, int] = defaultdict(int)
    total_spend = 0
    for exp in expenses:
        amt = int(exp.amount_paise)
        total_spend += amt
        cat_amounts[exp.category] += amt
        cat_counts[exp.category] += 1

    category_totals = [
        CategoryTotalOut(
            category=cat,
            amount_paise=amt,
            expense_count=cat_counts[cat],
        )
        for cat, amt in sorted(cat_amounts.items(), key=lambda pair: (-pair[1], pair[0]))
    ]

    total_settled = sum(int(s.amount_paise) for s in settlement_rows)

    return GroupSettleUpPlanOut(
        group_id=group.id,
        group_name=group.name,
        group_type=group.group_type,
        group_archived=group.archived_at is not None,
        group_simplify_debts=group.simplify_debts,
        effective_simplify=effective_simplify,
        my_role=caller_membership.role,
        my_net_paise=net_map.get(str(caller_id), 0),
        total_spend_paise=total_spend,
        total_settled_paise=total_settled,
        expense_count=len(expenses),
        settlement_count=len(settlement_rows),
        member_balances=member_balances,
        suggested_payments=suggested,
        simplified_payments=simplified,
        pairwise_payments=pairwise,
        category_totals=category_totals,
    )


@group_plan_router.get("/{group_id}/settle-up-plan", response_model=GroupSettleUpPlanOut)
async def get_group_settle_up_plan(
    group_id: UUID,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    simplify: Annotated[bool | None, Query()] = None,
) -> GroupSettleUpPlanOut:
    """Compute member balances, Totals stats, and simplified or pairwise payments."""
    return await build_group_settle_up_plan(
        db,
        group_id=group_id,
        caller_id=current_user.id,
        simplify=simplify,
    )
