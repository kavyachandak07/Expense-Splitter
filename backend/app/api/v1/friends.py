from collections import defaultdict
from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel
from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.errors import ApiError
from app.core.rate_limit import rate_limit_dependency
from app.core.validators import CleanEmail
from app.db.models import Friendship, Group, GroupMember, Notification, Profile
from app.db.session import get_db
from app.domain.balances import compute_direct_friend_balances

router = APIRouter(prefix="/friends", tags=["friends"])

FriendDirection = Literal["accepted", "incoming", "outgoing"]


class FriendRequestIn(BaseModel):
    """Payload to send a 1:1 friend request by verified user email."""

    email: CleanEmail


class FriendPeerOut(BaseModel):
    """Friend relationship entry including direct 1:1 balance outside groups."""

    friendship_id: UUID
    user_id: UUID
    email: str
    full_name: str
    upi_id: str | None
    avatar_url: str | None
    status: str
    direction: FriendDirection
    direct_net_paise: int
    shared_groups_count: int
    created_at: datetime


class FriendsOverviewOut(BaseModel):
    """Summary of accepted friends, pending requests, and aggregate 1:1 balances."""

    friends: list[FriendPeerOut]
    incoming_requests: list[FriendPeerOut]
    outgoing_requests: list[FriendPeerOut]
    direct_net_paise: int
    direct_owed_to_you_paise: int
    direct_you_owe_paise: int


class FriendRemoveOut(BaseModel):
    """Confirmation payload after removing/canceling a friend entry."""

    removed: bool
    friendship_id: UUID


def _direction_for(row: Friendship, current_user_id: UUID) -> FriendDirection:
    if row.status == "accepted":
        return "accepted"
    return "outgoing" if row.requester_id == current_user_id else "incoming"


async def _load_shared_groups_counts(
    db: AsyncSession,
    current_user_id: UUID,
    peer_ids: list[UUID],
) -> dict[UUID, int]:
    if not peer_ids:
        return {}

    my_groups_subq = (
        select(GroupMember.group_id)
        .join(Group, Group.id == GroupMember.group_id)
        .where(
            GroupMember.user_id == current_user_id,
            GroupMember.deleted_at.is_(None),
            Group.deleted_at.is_(None),
            Group.archived_at.is_(None),
        )
    )
    rows = (
        await db.execute(
            select(
                GroupMember.user_id,
                func.count(func.distinct(GroupMember.group_id)),
            )
            .where(
                GroupMember.user_id.in_(peer_ids),
                GroupMember.deleted_at.is_(None),
                GroupMember.group_id.in_(my_groups_subq),
            )
            .group_by(GroupMember.user_id)
        )
    ).all()

    counts: dict[UUID, int] = defaultdict(int)
    for uid, cnt in rows:
        counts[uid] = int(cnt)
    return counts


async def _to_peer_out(
    db: AsyncSession,
    row: Friendship,
    current_user_id: UUID,
) -> FriendPeerOut:
    peer_id = (
        row.addressee_id if row.requester_id == current_user_id else row.requester_id
    )
    peer = await db.scalar(
        select(Profile).where(Profile.id == peer_id, Profile.deleted_at.is_(None))
    )
    if peer is None:
        raise ApiError(404, "profile_not_found", "Friend profile was not found.")

    balances = await compute_direct_friend_balances(db, current_user_id, [peer_id])
    shared_counts = await _load_shared_groups_counts(db, current_user_id, [peer_id])
    return FriendPeerOut(
        friendship_id=row.id,
        user_id=peer.id,
        email=peer.email,
        full_name=peer.full_name,
        upi_id=peer.upi_id,
        avatar_url=peer.avatar_url,
        status=row.status,
        direction=_direction_for(row, current_user_id),
        direct_net_paise=balances.get(peer_id, 0),
        shared_groups_count=shared_counts.get(peer_id, 0),
        created_at=row.created_at,
    )


@router.get("", response_model=FriendsOverviewOut)
async def list_friends(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> FriendsOverviewOut:
    """List accepted friends, pending requests, and 1:1 non-group balances."""
    uid = current_user.id
    rows = (
        await db.scalars(
            select(Friendship)
            .where(
                Friendship.deleted_at.is_(None),
                Friendship.status != "blocked",
                or_(Friendship.requester_id == uid, Friendship.addressee_id == uid),
            )
            .order_by(Friendship.created_at.desc())
        )
    ).all()

    peer_ids = [
        row.addressee_id if row.requester_id == uid else row.requester_id for row in rows
    ]
    profiles_by_id: dict[UUID, Profile] = {}
    if peer_ids:
        profiles = (
            await db.scalars(
                select(Profile).where(
                    Profile.id.in_(peer_ids),
                    Profile.deleted_at.is_(None),
                )
            )
        ).all()
        profiles_by_id = {p.id: p for p in profiles}

    balances = await compute_direct_friend_balances(db, uid, peer_ids)
    shared_counts = await _load_shared_groups_counts(db, uid, peer_ids)

    accepted: list[FriendPeerOut] = []
    incoming: list[FriendPeerOut] = []
    outgoing: list[FriendPeerOut] = []

    direct_net_paise = 0
    direct_owed_to_you_paise = 0
    direct_you_owe_paise = 0

    for row in rows:
        peer_id = row.addressee_id if row.requester_id == uid else row.requester_id
        peer = profiles_by_id.get(peer_id)
        if peer is None:
            continue

        direct_bal = balances.get(peer_id, 0)
        entry = FriendPeerOut(
            friendship_id=row.id,
            user_id=peer.id,
            email=peer.email,
            full_name=peer.full_name,
            upi_id=peer.upi_id,
            avatar_url=peer.avatar_url,
            status=row.status,
            direction=_direction_for(row, uid),
            direct_net_paise=direct_bal,
            shared_groups_count=shared_counts.get(peer_id, 0),
            created_at=row.created_at,
        )

        if entry.direction == "accepted":
            accepted.append(entry)
            direct_net_paise += direct_bal
            if direct_bal > 0:
                direct_owed_to_you_paise += direct_bal
            elif direct_bal < 0:
                direct_you_owe_paise += -direct_bal
        elif entry.direction == "incoming":
            incoming.append(entry)
        else:
            outgoing.append(entry)

    accepted.sort(key=lambda item: item.full_name.lower())

    return FriendsOverviewOut(
        friends=accepted,
        incoming_requests=incoming,
        outgoing_requests=outgoing,
        direct_net_paise=direct_net_paise,
        direct_owed_to_you_paise=direct_owed_to_you_paise,
        direct_you_owe_paise=direct_you_owe_paise,
    )


@router.post(
    "",
    response_model=FriendPeerOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_dependency("friends_write", 30, 60))],
)
async def send_friend_request(
    payload: FriendRequestIn,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> FriendPeerOut:
    """Send a 1:1 friend request or auto-accept a reciprocal pending request."""
    uid = current_user.id
    normalized_email = str(payload.email).strip().lower()
    if normalized_email == current_user.profile.email.lower():
        raise ApiError(400, "self_friend", "You cannot add yourself as a friend.")

    target = await db.scalar(
        select(Profile).where(
            func.lower(Profile.email) == normalized_email,
            Profile.deleted_at.is_(None),
        )
    )
    if target is None:
        raise ApiError(
            404,
            "friend_not_found",
            "No verified SplitIt user found with that email address.",
        )

    existing_rows = (
        await db.scalars(
            select(Friendship).where(
                or_(
                    and_(
                        Friendship.requester_id == uid,
                        Friendship.addressee_id == target.id,
                    ),
                    and_(
                        Friendship.requester_id == target.id,
                        Friendship.addressee_id == uid,
                    ),
                )
            )
        )
    ).all()

    active_row = next((r for r in existing_rows if r.deleted_at is None), None)
    if active_row is not None:
        if active_row.status == "blocked":
            raise ApiError(403, "friendship_blocked", "Cannot add this user right now.")
        if active_row.status == "accepted":
            raise ApiError(
                409, "already_friends", "You are already friends with this user."
            )
        if active_row.requester_id == target.id:
            # Reciprocal request pending from target -> accept immediately
            active_row.status = "accepted"
            db.add(
                Notification(
                    user_id=target.id,
                    title="Friend request accepted",
                    body=(
                        f"{current_user.profile.full_name} accepted your friend request."
                    ),
                )
            )
            await db.flush()
        return await _to_peer_out(db, active_row, uid)

    reusable = next(
        (
            r
            for r in existing_rows
            if r.deleted_at is not None
            and r.requester_id == uid
            and r.addressee_id == target.id
        ),
        None,
    )
    if reusable is not None:
        reusable.deleted_at = None
        reusable.status = "pending"
        friendship = reusable
    else:
        friendship = Friendship(
            requester_id=uid,
            addressee_id=target.id,
            status="pending",
        )
        db.add(friendship)

    await db.flush()
    db.add(
        Notification(
            user_id=target.id,
            title="New friend request",
            body=f"{current_user.profile.full_name} wants to connect 1:1 on SplitIt.",
        )
    )
    await db.flush()
    await db.refresh(friendship)
    return await _to_peer_out(db, friendship, uid)


async def _require_friendship_party(
    db: AsyncSession, friendship_id: UUID, user_id: UUID
) -> Friendship:
    row = await db.scalar(
        select(Friendship).where(
            Friendship.id == friendship_id,
            Friendship.deleted_at.is_(None),
            or_(Friendship.requester_id == user_id, Friendship.addressee_id == user_id),
        )
    )
    if row is None:
        raise ApiError(404, "friendship_not_found", "Friend request was not found.")
    return row


@router.post(
    "/{friendship_id}/accept",
    response_model=FriendPeerOut,
    dependencies=[Depends(rate_limit_dependency("friends_write", 30, 60))],
)
async def accept_friend_request(
    friendship_id: UUID,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> FriendPeerOut:
    """Accept an incoming pending friend request."""
    row = await _require_friendship_party(db, friendship_id, current_user.id)
    if row.status == "blocked":
        raise ApiError(
            403, "friendship_blocked", "Blocked connection cannot be accepted."
        )
    if row.status == "pending":
        if row.addressee_id != current_user.id:
            raise ApiError(
                403,
                "forbidden",
                "Only the recipient can accept a pending friend request.",
            )
        row.status = "accepted"
        db.add(
            Notification(
                user_id=row.requester_id,
                title="Friend request accepted",
                body=f"{current_user.profile.full_name} accepted your friend request.",
            )
        )
        await db.flush()
        await db.refresh(row)
    return await _to_peer_out(db, row, current_user.id)


@router.delete(
    "/{friendship_id}",
    response_model=FriendRemoveOut,
    dependencies=[Depends(rate_limit_dependency("friends_write", 30, 60))],
)
async def remove_or_decline_friend(
    friendship_id: UUID,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> FriendRemoveOut:
    """Cancel a request or remove an accepted friend with zero 1:1 balance."""
    row = await _require_friendship_party(db, friendship_id, current_user.id)
    peer_id = (
        row.addressee_id if row.requester_id == current_user.id else row.requester_id
    )

    if row.status == "accepted":
        balances = await compute_direct_friend_balances(db, current_user.id, [peer_id])
        direct_bal = balances.get(peer_id, 0)
        if direct_bal != 0:
            raise ApiError(
                409,
                "nonzero_balance",
                "Settle your 1:1 balance to ₹0.00 before removing this friend.",
                details={"direct_net_paise": direct_bal},
            )

    row.deleted_at = datetime.now(UTC)
    await db.flush()
    return FriendRemoveOut(removed=True, friendship_id=row.id)
