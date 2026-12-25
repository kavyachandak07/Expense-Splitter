"""Download everything in a group as a CSV file."""

from fastapi import APIRouter, Response
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.deps import DbSession, MemberGroup
from app.ledger_csv import ledger_csv
from app.models import Expense, GroupMember, Settlement, User

router = APIRouter(prefix="/groups/{group_id}/export.csv", tags=["export"])


@router.get("", response_class=Response, responses={200: {"content": {"text/csv": {}}}})
def export_ledger(group: MemberGroup, db: DbSession) -> Response:
    expenses = db.scalars(
        select(Expense)
        .where(Expense.group_id == group.id)
        .order_by(Expense.id)
        .options(selectinload(Expense.splits))
    ).all()
    payments = db.scalars(
        select(Settlement).where(Settlement.group_id == group.id).order_by(Settlement.id)
    ).all()
    # Members last, so that nobody in the rows above can be missing here (as in the balances).
    members = db.scalars(
        select(User)
        .join(GroupMember, GroupMember.user_id == User.id)
        .where(GroupMember.group_id == group.id)
        .order_by(GroupMember.joined_at, User.id)
    ).all()
    return Response(
        ledger_csv(members, expenses, payments),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="hostelsplit-group-{group.id}.csv"',
            "Cache-Control": "no-store",  # private data: browsers shouldn't keep a copy
        },
    )
