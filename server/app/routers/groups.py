from fastapi import APIRouter, Depends, HTTPException, UploadFile
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session, selectinload

from ..access import get_group, member_ids
from ..database import get_db
from ..images import image_response, read_image
from ..models import Group, GroupMember, User
from ..schemas import GroupBrief, GroupDetail, GroupIn, GroupListItem, GroupNameIn, MemberIn, Person
from .auth import get_current_user

router = APIRouter(prefix="/groups", tags=["groups"])


def find_user(db: Session, username: str) -> User:
    user = db.scalar(select(User).where(func.lower(User.username) == username.strip().lower()))
    if not user:
        raise HTTPException(404, f"Nobody has the username “{username.strip()}”")
    return user


@router.get("", response_model=list[GroupListItem])
def list_groups(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.scalars(
        select(Group)
        .join(GroupMember, GroupMember.group_id == Group.id)
        .where(GroupMember.user_id == user.id)
        .options(selectinload(Group.members))
        .order_by(Group.id.desc())
    ).all()


@router.post("", response_model=GroupBrief, status_code=201)
def create_group(data: GroupIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ids = {user.id} | {find_user(db, name).id for name in data.usernames}
    group = Group(name=data.name, created_by=user.id)
    db.add(group)
    db.flush()  # gives the new group its id
    db.add_all(GroupMember(group_id=group.id, user_id=i) for i in ids)
    db.commit()
    return group


@router.get("/{group_id}", response_model=GroupDetail)
def group_detail(group_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    group = get_group(db, group_id, user)
    return {
        "id": group.id,
        "name": group.name,
        "has_image": group.has_image,
        "created_by": group.created_by,
        "members": [{"user": person} for person in group.members],
    }


@router.patch("/{group_id}", response_model=GroupBrief)
def rename_group(
    group_id: int, data: GroupNameIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    group = get_group(db, group_id, user)
    group.name = data.name
    db.commit()
    return group


@router.delete("/{group_id}", status_code=204)
def delete_group(group_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    group = get_group(db, group_id, user, lock=True)
    if group.created_by != user.id:
        raise HTTPException(403, "Only the person who created the group can delete it")
    db.execute(delete(Group).where(Group.id == group_id))  # its rows in other tables go too
    db.commit()


@router.put("/{group_id}/image", response_model=GroupBrief)
def set_image(
    group_id: int, image: UploadFile, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    group = get_group(db, group_id, user)
    group.image, group.image_type = read_image(image)
    db.commit()
    return group


@router.get("/{group_id}/image")
def get_image(group_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    group = get_group(db, group_id, user)
    return image_response(group.image, group.image_type)


@router.post("/{group_id}/members", response_model=Person, status_code=201)
def add_member(
    group_id: int, data: MemberIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    get_group(db, group_id, user, lock=True)
    person = find_user(db, data.username)
    if person.id in member_ids(db, group_id):
        raise HTTPException(409, f"{person.name} is already in this group")
    db.add(GroupMember(group_id=group_id, user_id=person.id))
    db.commit()
    return person


@router.delete("/{group_id}/members/{user_id}", status_code=204)
def remove_member(
    group_id: int, user_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    """Leave a group, or remove someone from a group you created."""
    group = get_group(db, group_id, user, lock=True)
    if user.id not in (group.created_by, user_id):
        raise HTTPException(403, "Only the person who created the group can remove others")
    if user_id == group.created_by:
        raise HTTPException(409, "The person who created the group cannot be removed")
    db.execute(delete(GroupMember).where(GroupMember.group_id == group_id, GroupMember.user_id == user_id))
    db.commit()
