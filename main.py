from fastapi import FastAPI, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlmodel import Session, select
from database import create_db, get_session
from models import (
    User,
    UserCreate,
    UserLogin,
    UserPublic,
    Group,
    Membership,
    GroupCreate,
    GroupPublic,
    MemberAdd,
    ExpenseCreate,
    ExpensePublic,
    SplitPublic,
    Expense,
    Split,
    Settlement,
    BalancePublic,
    PaymentPublic,
    SettlementCreate,
)
from logic import split_equal, split_exact, split_percent, settle_up
from auth import hash_password, verify_password, create_token, get_current_user

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

create_db()


def require_member(session: Session, group_id: int, user_id: int) -> Group:
    group = session.get(Group, group_id)
    if group is None:
        raise HTTPException(status_code=404, detail="Group not found")
    membership = session.exec(
        select(Membership).where(
            Membership.group_id == group_id, Membership.user_id == user_id
        )
    ).first()
    if membership is None:
        raise HTTPException(
            status_code=403, detail="You are not a member of this group"
        )
    return group


def member_ids(session: Session, group_id: int) -> set[int]:
    rows = session.exec(
        select(Membership.user_id).where(Membership.group_id == group_id)
    ).all()
    return set(rows)


def compute_shares(data: ExpenseCreate) -> dict[int, int]:
    try:
        ids = [s.user_id for s in data.splits]
        if len(set(ids)) != len(ids):
            raise ValueError("Duplicate participants")
        if data.split_type == "equal":
            return split_equal(
                data.amount_paise, [s.user_id for s in data.splits], data.payer_id
            )
        elif data.split_type == "exact":
            return split_exact(
                data.amount_paise, {s.user_id: s.value for s in data.splits}
            )
        else:
            return split_percent(
                data.amount_paise,
                {s.user_id: s.value for s in data.splits},
                data.payer_id,
            )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/register", response_model=UserPublic)
def register(data: UserCreate, session: Session = Depends(get_session)):
    email = data.email.strip().lower()
    existing = session.exec(select(User).where(User.email == email)).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    if len(data.password.encode()) > 72:
        raise HTTPException(status_code=400, detail="Password too long")
    user = User(name=data.name, email=email, password_hash=hash_password(data.password))
    session.add(user)
    session.commit()
    session.refresh(user)
    return user


@app.post("/login")
def login(data: UserLogin, session: Session = Depends(get_session)):
    email = data.email.strip().lower()
    user = session.exec(select(User).where(User.email == email)).first()
    if user is None or not verify_password(data.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    return {"access_token": create_token(user.id), "token_type": "bearer"}


@app.get("/me", response_model=UserPublic)
def me(user: User = Depends(get_current_user)):
    return user


@app.post("/groups", response_model=GroupPublic)
def create_group(
    data: GroupCreate,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    group = Group(name=data.name, created_by=user.id)
    session.add(group)
    session.commit()
    session.refresh(group)
    membership = Membership(user_id=user.id, group_id=group.id)
    session.add(membership)
    session.commit()
    return group


@app.get("/groups", response_model=list[GroupPublic])
def list_groups(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    return session.exec(
        select(Group)
        .join(Membership, Membership.group_id == Group.id)
        .where(Membership.user_id == user.id)
    ).all()


@app.post("/groups/{group_id}/members", response_model=UserPublic)
def add_member(
    group_id: int,
    data: MemberAdd,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    email = data.email.strip().lower()
    group = require_member(session, group_id, user.id)
    friend = session.exec(select(User).where(User.email == email)).first()
    if friend is None:
        raise HTTPException(status_code=404, detail="User not found")
    already = session.exec(
        select(Membership).where(
            Membership.group_id == group_id, Membership.user_id == friend.id
        )
    ).first()
    if already:
        raise HTTPException(status_code=400, detail="Already a member")
    membership = Membership(user_id=friend.id, group_id=group.id)
    session.add(membership)
    session.commit()
    return friend


@app.get("/groups/{group_id}/members", response_model=list[UserPublic])
def list_members(
    group_id: int,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    require_member(session, group_id, user.id)
    return session.exec(
        select(User)
        .join(Membership, Membership.user_id == User.id)
        .where(Membership.group_id == group_id)
    ).all()


# ---------- Expenses ----------


def check_people(session: Session, group_id: int, data: ExpenseCreate) -> None:
    members = member_ids(session, group_id)
    if data.payer_id not in members:
        raise HTTPException(status_code=400, detail="Payer is not a group member")
    for s in data.splits:
        if s.user_id not in members:
            raise HTTPException(
                status_code=400, detail=f"User {s.user_id} is not a group member"
            )


def to_public(session: Session, expense: Expense) -> ExpensePublic:
    splits = session.exec(select(Split).where(Split.expense_id == expense.id)).all()
    return ExpensePublic(
        id=expense.id,
        description=expense.description,
        amount_paise=expense.amount_paise,
        payer_id=expense.payer_id,
        created_at=expense.created_at,
        splits=[
            SplitPublic(user_id=s.user_id, share_paise=s.share_paise) for s in splits
        ],
    )


@app.post("/groups/{group_id}/expenses", response_model=ExpensePublic)
def add_expense(
    group_id: int,
    data: ExpenseCreate,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    require_member(session, group_id, user.id)
    check_people(session, group_id, data)
    shares = compute_shares(data)

    expense = Expense(
        group_id=group_id,
        payer_id=data.payer_id,
        amount_paise=data.amount_paise,
        description=data.description,
    )
    session.add(expense)
    session.flush()
    session.refresh(expense)

    for uid, share in shares.items():
        session.add(Split(expense_id=expense.id, user_id=uid, share_paise=share))
    session.commit()
    return to_public(session, expense)


def get_expense(session: Session, group_id: int, expense_id: int) -> Expense:
    expense = session.get(Expense, expense_id)
    if expense is None or expense.group_id != group_id:
        raise HTTPException(status_code=404, detail="Expense not found")
    return expense


@app.get("/groups/{group_id}/expenses", response_model=list[ExpensePublic])
def list_expenses(
    group_id: int,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    require_member(session, group_id, user.id)
    expenses = session.exec(
        select(Expense)
        .where(Expense.group_id == group_id)
        .order_by(Expense.created_at.desc())
    ).all()
    return [to_public(session, e) for e in expenses]


@app.put("/groups/{group_id}/expenses/{expense_id}", response_model=ExpensePublic)
def edit_expense(
    group_id: int,
    expense_id: int,
    data: ExpenseCreate,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    require_member(session, group_id, user.id)
    expense = get_expense(session, group_id, expense_id)
    check_people(session, group_id, data)
    shares = compute_shares(data)

    expense.description = data.description
    expense.amount_paise = data.amount_paise
    expense.payer_id = data.payer_id
    for old in session.exec(select(Split).where(Split.expense_id == expense.id)).all():
        session.delete(old)
    for uid, share in shares.items():
        session.add(Split(expense_id=expense.id, user_id=uid, share_paise=share))
    session.add(expense)
    session.commit()
    session.refresh(expense)
    return to_public(session, expense)


@app.delete("/groups/{group_id}/expenses/{expense_id}")
def delete_expense(
    group_id: int,
    expense_id: int,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    require_member(session, group_id, user.id)
    expense = get_expense(session, group_id, expense_id)
    for s in session.exec(select(Split).where(Split.expense_id == expense.id)).all():
        session.delete(s)
    session.delete(expense)
    session.commit()
    return {"ok": True}


def group_balances(session: Session, group_id: int) -> dict[int, int]:
    balances = {uid: 0 for uid in member_ids(session, group_id)}

    expenses = session.exec(select(Expense).where(Expense.group_id == group_id)).all()
    for e in expenses:
        balances[e.payer_id] += e.amount_paise
        splits = session.exec(select(Split).where(Split.expense_id == e.id)).all()
        for s in splits:
            balances[s.user_id] -= s.share_paise

    settlements = session.exec(
        select(Settlement).where(Settlement.group_id == group_id)
    ).all()
    for st in settlements:
        balances[st.from_user_id] += st.amount_paise
        balances[st.to_user_id] -= st.amount_paise

    return balances


@app.get("/groups/{group_id}/balances", response_model=list[BalancePublic])
def get_balances(
    group_id: int,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    require_member(session, group_id, user.id)
    balances = group_balances(session, group_id)
    result = []
    for uid, amount in balances.items():
        member = session.get(User, uid)
        result.append(
            BalancePublic(user_id=uid, name=member.name, balance_paise=amount)
        )
    return result


@app.get("/groups/{group_id}/settle-up", response_model=list[PaymentPublic])
def get_settle_up(
    group_id: int,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    require_member(session, group_id, user.id)
    balances = group_balances(session, group_id)
    payments = settle_up(balances)
    return [
        PaymentPublic(from_user_id=d, to_user_id=c, amount_paise=amt)
        for d, c, amt in payments
    ]


@app.post("/groups/{group_id}/settlements", response_model=PaymentPublic)
def record_settlement(
    group_id: int,
    data: SettlementCreate,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    require_member(session, group_id, user.id)
    members = member_ids(session, group_id)
    if data.from_user_id not in members or data.to_user_id not in members:
        raise HTTPException(status_code=400, detail="Both people must be group members")
    if data.from_user_id == data.to_user_id:
        raise HTTPException(status_code=400, detail="Cannot pay yourself")

    settlement = Settlement(
        group_id=group_id,
        from_user_id=data.from_user_id,
        to_user_id=data.to_user_id,
        amount_paise=data.amount_paise,
    )
    session.add(settlement)
    session.commit()
    return PaymentPublic(
        from_user_id=data.from_user_id,
        to_user_id=data.to_user_id,
        amount_paise=data.amount_paise,
    )
