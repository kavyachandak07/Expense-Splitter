from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import User
from ..schemas import LoginIn, SignUpIn, TokenOut, UserOut
from ..security import create_access_token, decode_access_token, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])
bearer = HTTPBearer(auto_error=False)


def conflict(field: str, message: str) -> HTTPException:
    return HTTPException(status_code=409, detail={"field": field, "message": message})


@router.get("/check-username")
def check_username(username: str = Query(min_length=1, max_length=20), db: Session = Depends(get_db)):
    """Used by the sign-up page to show 'Username already exists' while typing."""
    taken = db.scalar(select(User.id).where(func.lower(User.username) == username.strip().lower()))
    return {"available": taken is None}


@router.post("/signup", response_model=UserOut, status_code=201)
def signup(data: SignUpIn, db: Session = Depends(get_db)):
    email = data.email.lower()

    if db.scalar(select(User.id).where(func.lower(User.username) == data.username.lower())):
        raise conflict("username", "Username already exists")
    if db.scalar(select(User.id).where(User.email == email)):
        raise conflict("email", "An account with this email already exists")

    user = User(name=data.name, email=email, username=data.username, password_hash=hash_password(data.password))
    db.add(user)
    try:
        db.commit()
    except IntegrityError:  # someone else took it at the same moment
        db.rollback()
        raise HTTPException(409, "That username or email was just taken. Try another.")
    db.refresh(user)
    return user


@router.post("/login", response_model=TokenOut)
def login(data: LoginIn, db: Session = Depends(get_db)):
    ident = data.identifier.strip().lower()
    user = db.scalar(select(User).where(or_(User.email == ident, func.lower(User.username) == ident)))

    # same message for "no such user" and "wrong password" so nobody can probe which accounts exist
    if not user or not verify_password(data.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Incorrect email/username or password")

    return {"access_token": create_access_token(user.id), "user": user}


def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> User:
    user_id = decode_access_token(creds.credentials) if creds else None
    user = db.get(User, user_id) if user_id else None
    if not user:
        raise HTTPException(status_code=401, detail="Not signed in")
    return user


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    """Frontend calls this on page load to see who is logged in."""
    return user
