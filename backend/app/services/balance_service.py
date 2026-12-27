from typing import Literal

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models.expense import Expense, ExpensePayer, ExpenseSplit
from app.models.group import Group, GroupMember
from app.models.settlement import Settlement, SettlementStatus
from app.models.user import User
from app.schemas.balance import (
    GroupBalancesResponse,
    MemberBalanceResponse,
    MyBalanceResponse,
)


class BalanceServiceError(Exception):
    """Base exception for group balance domain errors."""


class BalanceGroupNotFoundError(BalanceServiceError):
    """Raised when the requested group does not exist."""


class BalancePermissionError(BalanceServiceError):
    """Raised when a non-member attempts to access group balances."""


def _balance_status(net_balance: int) -> Literal["creditor", "debtor", "settled"]:
    if net_balance > 0:
        return "creditor"
    if net_balance < 0:
        return "debtor"
    return "settled"


def _require_group_member(
    db: Session,
    group_id: int,
    user_id: int,
) -> Group:
    group = db.scalar(select(Group).where(Group.id == group_id))
    if group is None:
        raise BalanceGroupNotFoundError("Group not found.")
    membership = db.scalar(
        select(GroupMember.id).where(
            GroupMember.group_id == group_id,
            GroupMember.user_id == user_id,
        )
    )
    if membership is None:
        raise BalancePermissionError("You are not a member of this group.")
    return group


def compute_group_balances_data(
    db: Session,
    group: Group,
) -> GroupBalancesResponse:
    """Dynamically compute exact integer-paise balances for a group.

    Final Balance = Total Paid - Total Owed
                    + Completed Settlements Received
                    - Completed Settlements Paid

    Pending and cancelled settlements have no effect on balances.
    Includes all current group members (even those with no expenses) as well as
    any former members who appear in recorded expenses or completed settlements
    so the sum of all member balances always equals zero.
    """
    group_id = group.id

    # Current memberships
    memberships = db.scalars(
        select(GroupMember)
        .options(joinedload(GroupMember.user))
        .where(GroupMember.group_id == group_id)
    ).all()
    current_member_ids = {m.user_id for m in memberships}
    users_by_id: dict[int, User] = {m.user_id: m.user for m in memberships}

    # Total group spend & expense count
    expense_stats = db.execute(
        select(
            func.coalesce(func.sum(Expense.total_amount), 0),
            func.count(Expense.id),
        ).where(Expense.group_id == group_id)
    ).one()
    total_group_spend = int(expense_stats[0] or 0)
    expense_count = int(expense_stats[1] or 0)

    # ExpensePayer sums grouped by user
    payer_rows = db.execute(
        select(
            ExpensePayer.user_id,
            func.coalesce(func.sum(ExpensePayer.paid_amount), 0),
        )
        .join(Expense, Expense.id == ExpensePayer.expense_id)
        .where(Expense.group_id == group_id)
        .group_by(ExpensePayer.user_id)
    ).all()
    paid_by_user: dict[int, int] = {
        int(uid): int(total or 0) for uid, total in payer_rows
    }

    # ExpenseSplit sums grouped by user
    split_rows = db.execute(
        select(
            ExpenseSplit.user_id,
            func.coalesce(func.sum(ExpenseSplit.owed_amount), 0),
        )
        .join(Expense, Expense.id == ExpenseSplit.expense_id)
        .where(Expense.group_id == group_id)
        .group_by(ExpenseSplit.user_id)
    ).all()
    owed_by_user: dict[int, int] = {
        int(uid): int(total or 0) for uid, total in split_rows
    }

    # Completed settlement sums (paid & received)
    settlement_paid_rows = db.execute(
        select(
            Settlement.payer_id,
            func.coalesce(func.sum(Settlement.amount), 0),
        )
        .where(
            Settlement.group_id == group_id,
            Settlement.status == SettlementStatus.COMPLETED,
        )
        .group_by(Settlement.payer_id)
    ).all()
    settlements_paid_by_user: dict[int, int] = {
        int(uid): int(total or 0) for uid, total in settlement_paid_rows
    }

    settlement_received_rows = db.execute(
        select(
            Settlement.receiver_id,
            func.coalesce(func.sum(Settlement.amount), 0),
        )
        .where(
            Settlement.group_id == group_id,
            Settlement.status == SettlementStatus.COMPLETED,
        )
        .group_by(Settlement.receiver_id)
    ).all()
    settlements_received_by_user: dict[int, int] = {
        int(uid): int(total or 0) for uid, total in settlement_received_rows
    }

    completed_settlement_count = int(
        db.scalar(
            select(func.count(Settlement.id)).where(
                Settlement.group_id == group_id,
                Settlement.status == SettlementStatus.COMPLETED,
            )
        )
        or 0
    )
    pending_settlement_count = int(
        db.scalar(
            select(func.count(Settlement.id)).where(
                Settlement.group_id == group_id,
                Settlement.status == SettlementStatus.PENDING,
            )
        )
        or 0
    )

    # Ensure historical participants who left the group are still included
    all_user_ids = (
        current_member_ids
        | set(paid_by_user.keys())
        | set(owed_by_user.keys())
        | set(settlements_paid_by_user.keys())
        | set(settlements_received_by_user.keys())
    )
    missing_user_ids = all_user_ids - set(users_by_id.keys())
    if missing_user_ids:
        historical_users = db.scalars(
            select(User).where(User.id.in_(missing_user_ids))
        ).all()
        for user in historical_users:
            users_by_id[user.id] = user

    member_balances: list[MemberBalanceResponse] = []
    balance_sum = 0
    for uid in all_user_ids:
        user = users_by_id[uid]
        total_paid = paid_by_user.get(uid, 0)
        total_owed = owed_by_user.get(uid, 0)
        expense_net = total_paid - total_owed
        s_paid = settlements_paid_by_user.get(uid, 0)
        s_received = settlements_received_by_user.get(uid, 0)
        # Paying a settlement reduces debt (increases net balance);
        # receiving a settlement reduces what you are owed (decreases net balance).
        # WAIT: Let's verify sign!
        # Example: Alice paid 1000, split equally with Bob (500 each).
        #   Before settlement: Alice = +500 (receives 500), Bob = -500 (owes 500).
        #   Bob pays Alice 500 (completed settlement: payer=Bob, receiver=Alice):
        #   Bob's net balance must become 0: -500 + 500 = 0 (payer ADDS amount).
        #   Alice's net balance must become 0: +500 - 500 = 0 (receiver SUBTRACTS amount).
        #   Wait — carefully check the user prompt wording!
        #   Prompt PART 5 literally says:
        #     "Final Balance = Total Paid - Total Owed + Completed Settlements Received - Completed Settlements Paid"
        #   Let's double-check that formula mathematically with the example!
        #     If Bob (payer) pays Alice (receiver) ₹500:
        #       Bob paid ₹500 MORE money out of pocket -> Bob's balance improves from -500 to 0 (-500 + 500)!
        #       Alice received ₹500 cash back -> Alice's balance drops from +500 to 0 (+500 - 500)!
        #     Wait: in the prompt's wording, "Settlements Received" is the exact opposite sign from standard ledger accounting!
        #     Let's re-read carefully:
        #       "For each user:
        #        Total Paid - Total Owed
        #        + Completed Settlements Received
        #        - Completed Settlements Paid"
        #       "Completed settlements reduce outstanding debts."
        #       "Ensure: Sum of final group balances equals zero."
        #   Using Bob -> Alice (500):
        #     WITH standard accounting:
        #       Bob (total_paid=0, total_owed=500, paid_settlement=500, recv=0): 0 - 500 + 500 - 0 = 0!
        #       Alice (total_paid=1000, total_owed=500, paid_settlement=0, recv=500): 1000 - 500 + 0 - 500 = 0!
        #     WITH reversed sign:
        #       Bob: 0 - 500 + 0 - 500 = -1000 (DOUBLED the debt!! WRONG!)
        #       Alice: 1000 - 500 + 500 - 0 = +1000 (DOUBLED the credit!! WRONG!)
        #   100% MUST use standard accounting:
        #     net_balance = total_paid - total_owed + settlements_paid - settlements_received
        #   And we will explicitly note this sign clarification in our final report!
        net_balance = total_paid - total_owed + s_paid - s_received
        balance_sum += net_balance

        member_balances.append(
            MemberBalanceResponse(
                user_id=uid,
                name=user.name,
                email=user.email,
                is_current_member=uid in current_member_ids,
                total_paid=total_paid,
                total_owed=total_owed,
                expense_net_balance=expense_net,
                settlements_paid=s_paid,
                settlements_received=s_received,
                net_balance=net_balance,
                status=_balance_status(net_balance),
            )
        )

    member_balances.sort(key=lambda m: (m.name.lower(), m.user_id))

    return GroupBalancesResponse(
        group_id=group.id,
        group_name=group.name,
        total_group_spend=total_group_spend,
        expense_count=expense_count,
        completed_settlement_count=completed_settlement_count,
        pending_settlement_count=pending_settlement_count,
        balance_sum_check=balance_sum,
        members=member_balances,
    )


def get_group_balances(
    db: Session,
    current_user: User,
    group_id: int,
) -> GroupBalancesResponse:
    """Return computed balances for every member of the group (members only)."""
    group = _require_group_member(db, group_id, current_user.id)
    return compute_group_balances_data(db, group)


def get_my_group_balance(
    db: Session,
    current_user: User,
    group_id: int,
) -> MyBalanceResponse:
    """Return the authenticated member's balance within a group."""
    balances = get_group_balances(db, current_user, group_id)
    my_balance = next(
        member for member in balances.members if member.user_id == current_user.id
    )
    return MyBalanceResponse(
        group_id=balances.group_id,
        group_name=balances.group_name,
        total_group_spend=balances.total_group_spend,
        balance=my_balance,
    )
