"""Database models.

Money rule: every amount is an integer number of paise (₹1 = 100 paise).
Floats are never used for money, so a group's balances always sum to exactly zero.
"""

import enum
from datetime import UTC, datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


def utcnow() -> datetime:
    return datetime.now(UTC)


class SplitType(enum.StrEnum):
    EQUAL = "equal"
    EXACT = "exact"
    PERCENT = "percent"


class ActivityKind(enum.StrEnum):
    GROUP_CREATED = "group_created"
    MEMBER_ADDED = "member_added"
    MEMBER_LEFT = "member_left"
    EXPENSE_ADDED = "expense_added"
    EXPENSE_EDITED = "expense_edited"
    EXPENSE_DELETED = "expense_deleted"
    PAYMENT_RECORDED = "payment_recorded"
    PAYMENT_UNDONE = "payment_undone"


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    # Where friends can pay this person, like riya@okaxis. Optional.
    upi_id: Mapped[str | None] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    memberships: Mapped[list["GroupMember"]] = relationship(back_populates="user")


class Group(Base):
    __tablename__ = "groups"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    created_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    # Goes up by one with every change to the balances. Part of the cache key (see cache.py).
    balance_version: Mapped[int] = mapped_column(Integer, default=0, server_default="0")

    members: Mapped[list["GroupMember"]] = relationship(
        back_populates="group", cascade="all, delete-orphan"
    )
    expenses: Mapped[list["Expense"]] = relationship(
        back_populates="group", cascade="all, delete-orphan"
    )

    def balances_changed(self) -> None:
        """Call before the commit of anything that changes this group's balances.

        Being in the same transaction, the change and the new version are saved together or not
        at all. The database does the adding ("SET balance_version = balance_version + 1"), so
        two changes at the same moment count as two.
        """
        self.balance_version = Group.balance_version + 1


class GroupMember(Base):
    """Join table: which users belong to which groups.

    Someone who leaves keeps their row, with left_at filled in. The old expenses still need their
    name, and if they are added again they simply come back.
    """

    __tablename__ = "group_members"

    group_id: Mapped[int] = mapped_column(
        ForeignKey("groups.id", ondelete="CASCADE"), primary_key=True
    )
    # The primary key is sorted by group first, so "all groups of this user" needs its own index.
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True, index=True)
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    left_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    group: Mapped[Group] = relationship(back_populates="members")
    user: Mapped[User] = relationship(back_populates="memberships")


class Expense(Base):
    __tablename__ = "expenses"
    __table_args__ = (CheckConstraint("amount_paise > 0", name="ck_expense_amount_positive"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    group_id: Mapped[int] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"), index=True)
    paid_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    description: Mapped[str] = mapped_column(String(200))
    amount_paise: Mapped[int] = mapped_column(Integer)
    split_type: Mapped[SplitType] = mapped_column(
        Enum(SplitType, values_callable=lambda e: [m.value for m in e], name="split_type")
    )
    created_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )

    group: Mapped[Group] = relationship(back_populates="expenses")
    paid_by: Mapped[User] = relationship(foreign_keys=[paid_by_id])
    splits: Mapped[list["ExpenseSplit"]] = relationship(
        back_populates="expense",
        cascade="all, delete-orphan",
        order_by="ExpenseSplit.user_id",
    )


class ExpenseSplit(Base):
    """How much of one expense each member owes (their share), in paise."""

    __tablename__ = "expense_splits"
    __table_args__ = (
        UniqueConstraint("expense_id", "user_id", name="uq_split_expense_user"),
        CheckConstraint("share_paise >= 0", name="ck_split_share_non_negative"),
        CheckConstraint("percent_bp BETWEEN 0 AND 10000", name="ck_split_percent_range"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    expense_id: Mapped[int] = mapped_column(
        ForeignKey("expenses.id", ondelete="CASCADE"), index=True
    )
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    share_paise: Mapped[int] = mapped_column(Integer)
    # The percentage as it was typed, in basis points (25% = 2500), so the edit form can show it
    # again. Only percentage splits have one, and balances never use it: share_paise is the truth.
    percent_bp: Mapped[int | None] = mapped_column(Integer)

    expense: Mapped[Expense] = relationship(back_populates="splits")
    user: Mapped[User] = relationship()


class Settlement(Base):
    """Money that one member really gave another to pay off a debt, by UPI or in cash."""

    __tablename__ = "settlements"
    __table_args__ = (
        CheckConstraint("amount_paise > 0", name="ck_settlement_amount_positive"),
        CheckConstraint("from_user_id <> to_user_id", name="ck_settlement_two_people"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    group_id: Mapped[int] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"), index=True)
    from_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    to_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    amount_paise: Mapped[int] = mapped_column(Integer)
    created_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Activity(Base):
    """One line of a group's history: who did what, and when. Lines are never changed or removed.

    It copies the description and the amount instead of pointing to the expense, because an expense
    can be edited or deleted, and the history should still say what it was.
    """

    __tablename__ = "activities"

    id: Mapped[int] = mapped_column(primary_key=True)
    group_id: Mapped[int] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"), index=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    # Plain text, not a database enum: a new kind then needs no migration.
    kind: Mapped[ActivityKind] = mapped_column(String(30))
    # Which of these are filled in depends on the kind.
    description: Mapped[str | None] = mapped_column(String(200))  # of the expense
    amount_paise: Mapped[int | None] = mapped_column(Integer)
    old_amount_paise: Mapped[int | None] = mapped_column(Integer)  # before an edit
    payer_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))  # who paid
    person_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))  # who was paid, or added
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
