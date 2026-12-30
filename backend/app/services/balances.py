from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.models import Expense, ExpenseSplit, GroupMember, User


def format_inr(paise: int) -> str:
    """Format integer paise as rupees using integer math only (never floats)."""
    sign = "-" if paise < 0 else ""
    abs_p = abs(paise)
    return f"{sign}Rs {abs_p // 100}.{abs_p % 100:02d}"


def get_group_balances(db: Session, group_id: int) -> dict:
    """Compute per-member paid, owed, and net balances in a group via SQL aggregation."""
    paid_rows = (
        db.query(
            Expense.paid_by_user_id,
            func.coalesce(func.sum(Expense.amount_paise), 0),
            func.count(Expense.id),
        )
        .filter(Expense.group_id == group_id)
        .group_by(Expense.paid_by_user_id)
        .all()
    )

    owed_rows = (
        db.query(
            ExpenseSplit.user_id,
            func.coalesce(func.sum(ExpenseSplit.owed_paise), 0),
        )
        .join(Expense, ExpenseSplit.expense_id == Expense.id)
        .filter(Expense.group_id == group_id)
        .group_by(ExpenseSplit.user_id)
        .all()
    )

    paid_map: dict[int, int] = {}
    total_spend_paise = 0
    expense_count = 0
    for uid, total_paid, count in paid_rows:
        paid_val = int(total_paid)
        paid_map[uid] = paid_val
        total_spend_paise += paid_val
        expense_count += int(count)

    owed_map: dict[int, int] = {uid: int(total_owed) for uid, total_owed in owed_rows}

    memberships = (
        db.query(GroupMember)
        .options(joinedload(GroupMember.user))
        .filter(GroupMember.group_id == group_id)
        .all()
    )
    member_ids = {m.user_id for m in memberships}
    users_by_id: dict[int, User] = {m.user_id: m.user for m in memberships}

    # Include former members who still have historical expenses or splits so the
    # group's zero-sum invariant (sum(net_balance_paise) == 0) always holds.
    historical_ids = (set(paid_map) | set(owed_map)) - member_ids
    if historical_ids:
        for user in db.query(User).filter(User.id.in_(historical_ids)).all():
            users_by_id[user.id] = user

    balances: list[dict] = []
    for uid in member_ids | set(paid_map) | set(owed_map):
        user = users_by_id[uid]
        paid = paid_map.get(uid, 0)
        owed = owed_map.get(uid, 0)
        balances.append(
            {
                "user_id": uid,
                "name": user.name,
                "email": user.email,
                "upi_id": user.upi_id,
                "total_paid_paise": paid,
                "total_owed_paise": owed,
                "net_balance_paise": paid - owed,
                "is_member": uid in member_ids,
            }
        )

    balances.sort(key=lambda row: (-row["net_balance_paise"], row["user_id"]))
    assert sum(row["net_balance_paise"] for row in balances) == 0

    return {
        "group_id": group_id,
        "total_spend_paise": total_spend_paise,
        "expense_count": expense_count,
        "balances": balances,
    }


def get_user_group_summaries(
    db: Session, user_id: int, group_ids: list[int]
) -> dict[int, dict[str, int]]:
    """Batch-fetch group totals and the user's net balance without N+1 queries."""
    if not group_ids:
        return {}

    summaries: dict[int, dict[str, int]] = {
        gid: {"my_balance_paise": 0, "total_spend_paise": 0, "expense_count": 0}
        for gid in group_ids
    }

    spend_rows = (
        db.query(
            Expense.group_id,
            func.coalesce(func.sum(Expense.amount_paise), 0),
            func.count(Expense.id),
        )
        .filter(Expense.group_id.in_(group_ids))
        .group_by(Expense.group_id)
        .all()
    )
    for gid, total_spend, count in spend_rows:
        summaries[gid]["total_spend_paise"] = int(total_spend)
        summaries[gid]["expense_count"] = int(count)

    paid_rows = (
        db.query(
            Expense.group_id,
            func.coalesce(func.sum(Expense.amount_paise), 0),
        )
        .filter(Expense.group_id.in_(group_ids), Expense.paid_by_user_id == user_id)
        .group_by(Expense.group_id)
        .all()
    )
    paid_by_group = {gid: int(total_paid) for gid, total_paid in paid_rows}

    owed_rows = (
        db.query(
            Expense.group_id,
            func.coalesce(func.sum(ExpenseSplit.owed_paise), 0),
        )
        .join(ExpenseSplit, ExpenseSplit.expense_id == Expense.id)
        .filter(Expense.group_id.in_(group_ids), ExpenseSplit.user_id == user_id)
        .group_by(Expense.group_id)
        .all()
    )
    owed_by_group = {gid: int(total_owed) for gid, total_owed in owed_rows}

    for gid in group_ids:
        summaries[gid]["my_balance_paise"] = paid_by_group.get(gid, 0) - owed_by_group.get(
            gid, 0
        )

    return summaries
