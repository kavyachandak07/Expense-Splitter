from datetime import date, datetime
from decimal import Decimal
from enum import Enum
from typing import TYPE_CHECKING

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Date,
    DateTime,
    Enum as SAEnum,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.category import ExpenseCategory
    from app.models.group import Group
    from app.models.user import User


class SplitType(str, Enum):
    """Supported bill-splitting methods for an expense."""

    EQUAL = "equal"
    PERCENTAGE = "percentage"
    CUSTOM = "custom"


class Expense(Base):
    """Shared group expense with total amount stored in integer paise."""

    __tablename__ = "expenses"
    __table_args__ = (
        CheckConstraint("total_amount > 0", name="positive_total_amount"),
        Index("ix_expenses_group_id_expense_date", "group_id", "expense_date"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    group_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("groups.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    description: Mapped[str] = mapped_column(String(255), nullable=False)
    total_amount: Mapped[int] = mapped_column(BigInteger, nullable=False)
    category_id: Mapped[int | None] = mapped_column(
        BigInteger,
        ForeignKey("expense_categories.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    created_by: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    expense_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    group: Mapped["Group"] = relationship(
        "Group",
        back_populates="expenses",
    )
    category: Mapped["ExpenseCategory | None"] = relationship(
        "ExpenseCategory",
        back_populates="expenses",
    )
    creator: Mapped["User"] = relationship(
        "User",
        back_populates="created_expenses",
    )
    payers: Mapped[list["ExpensePayer"]] = relationship(
        "ExpensePayer",
        back_populates="expense",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    splits: Mapped[list["ExpenseSplit"]] = relationship(
        "ExpenseSplit",
        back_populates="expense",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class ExpensePayer(Base):
    """Amount paid by an individual user towards an expense (in integer paise)."""

    __tablename__ = "expense_payers"
    __table_args__ = (
        UniqueConstraint("expense_id", "user_id"),
        CheckConstraint("paid_amount > 0", name="positive_paid_amount"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    expense_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("expenses.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    paid_amount: Mapped[int] = mapped_column(BigInteger, nullable=False)

    expense: Mapped["Expense"] = relationship(
        "Expense",
        back_populates="payers",
    )
    user: Mapped["User"] = relationship(
        "User",
        back_populates="expense_payments",
    )


class ExpenseSplit(Base):
    """Amount owed by a participant for an expense (in integer paise)."""

    __tablename__ = "expense_splits"
    __table_args__ = (
        UniqueConstraint("expense_id", "user_id"),
        CheckConstraint("owed_amount >= 0", name="non_negative_owed_amount"),
        CheckConstraint(
            "percentage IS NULL OR (percentage >= 0 AND percentage <= 100)",
            name="valid_percentage_range",
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    expense_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("expenses.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    owed_amount: Mapped[int] = mapped_column(BigInteger, nullable=False)
    percentage: Mapped[Decimal | None] = mapped_column(Numeric(5, 2), nullable=True)
    split_type: Mapped[SplitType] = mapped_column(
        SAEnum(
            SplitType,
            native_enum=False,
            length=20,
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        nullable=False,
    )

    expense: Mapped["Expense"] = relationship(
        "Expense",
        back_populates="splits",
    )
    user: Mapped["User"] = relationship(
        "User",
        back_populates="expense_splits",
    )
