"""The history of a group: who did what, newest first. Only reading: nobody can edit it."""

from typing import Annotated

from fastapi import APIRouter, Query
from sqlalchemy import select

from app.deps import DbSession, MemberGroup
from app.models import Activity
from app.schemas import ActivityOut

router = APIRouter(prefix="/groups/{group_id}/activity", tags=["activity"])


@router.get("", response_model=list[ActivityOut])
def list_activity(
    group: MemberGroup, db: DbSession, limit: Annotated[int, Query(ge=1, le=200)] = 20
) -> list[Activity]:
    return list(
        db.scalars(
            select(Activity)
            .where(Activity.group_id == group.id)
            .order_by(Activity.id.desc())
            .limit(limit)
        )
    )
