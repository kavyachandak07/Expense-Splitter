from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..images import image_response, read_image
from ..models import User
from ..schemas import Person, ProfileIn, UserOut
from .auth import get_current_user

router = APIRouter(prefix="/users", tags=["users"])


@router.patch("/me", response_model=UserOut)
def update_profile(data: ProfileIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    user.name = data.name
    db.commit()
    return user


@router.put("/me/avatar", response_model=UserOut)
def set_avatar(image: UploadFile, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    user.avatar, user.avatar_type = read_image(image)
    db.commit()
    return user


@router.get("/lookup", response_model=Person)
def lookup(
    username: str = Query(min_length=1),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Find one person by their exact username, to add them to a group."""
    found = db.scalar(select(User).where(func.lower(User.username) == username.strip().lower()))
    if not found:
        raise HTTPException(404, f"Nobody has the username “{username.strip()}”")
    return found


@router.get("/{user_id}/avatar")
def get_avatar(user_id: int, _: User = Depends(get_current_user), db: Session = Depends(get_db)):
    found = db.get(User, user_id)
    if not found:
        raise HTTPException(404, "No picture")
    return image_response(found.avatar, found.avatar_type)
