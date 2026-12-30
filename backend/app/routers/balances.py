from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Group, GroupMember, User
from app.routers.groups import get_group_for_member
from app.schemas import (
    GroupBalancesOut,
    MemberBalanceOut,
    UserBalanceSummaryOut,
    UserGroupBalanceItem,
)
from app.security import get_current_user
from app.services.balances import get_group_balances, get_user_group_summaries

router = APIRouter(tags=["Balances"])


@router.get("/groups/{group_id}/balances", response_model=GroupBalancesOut)
def read_group_balances(
    group_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    get_group_for_member(db, group_id, current_user.id)
    data = get_group_balances(db, group_id)

    current_user_net = next(
        (
            row["net_balance_paise"]
            for row in data["balances"]
            if row["user_id"] == current_user.id
        ),
        0,
    )

    return GroupBalancesOut(
        group_id=data["group_id"],
        total_spend_paise=data["total_spend_paise"],
        expense_count=data["expense_count"],
        current_user_net_paise=current_user_net,
        balances=[MemberBalanceOut(**row) for row in data["balances"]],
    )


@router.get("/balances/summary", response_model=UserBalanceSummaryOut)
def read_user_balance_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    groups = (
        db.query(Group)
        .filter(Group.memberships.any(GroupMember.user_id == current_user.id))
        .order_by(Group.created_at.desc())
        .all()
    )

    summaries = get_user_group_summaries(
        db, current_user.id, [group.id for group in groups]
    )

    total_owed_to_you = 0
    total_you_owe = 0
    items: list[UserGroupBalanceItem] = []

    for group in groups:
        net = summaries[group.id]["my_balance_paise"]
        if net > 0:
            total_owed_to_you += net
        elif net < 0:
            total_you_owe += abs(net)

        items.append(
            UserGroupBalanceItem(
                group_id=group.id,
                group_name=group.name,
                category=group.category,
                net_balance_paise=net,
            )
        )

    return UserBalanceSummaryOut(
        total_owed_to_you_paise=total_owed_to_you,
        total_you_owe_paise=total_you_owe,
        net_balance_paise=total_owed_to_you - total_you_owe,
        groups=items,
    )
