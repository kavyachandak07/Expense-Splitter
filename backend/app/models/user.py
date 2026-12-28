from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import BigInteger, DateTime, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.expense import Expense, ExpensePayer, ExpenseSplit
    from app.models.group import Group, GroupMember
    from app.models.password_reset import PasswordResetToken
    from app.models.settlement import Settlement


class User(Base):
    """Registered application user."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False, unique=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    token_version: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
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

    created_groups: Mapped[list["Group"]] = relationship(
        "Group",
        back_populates="creator",
    )
    group_memberships: Mapped[list["GroupMember"]] = relationship(
        "GroupMember",
        back_populates="user",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    created_expenses: Mapped[list["Expense"]] = relationship(
        "Expense",
        back_populates="creator",
    )
    expense_payments: Mapped[list["ExpensePayer"]] = relationship(
        "ExpensePayer",
        back_populates="user",
    )
    expense_splits: Mapped[list["ExpenseSplit"]] = relationship(
        "ExpenseSplit",
        back_populates="user",
    )
    settlements_paid: Mapped[list["Settlement"]] = relationship(
        "Settlement",
        foreign_keys="Settlement.payer_id",
        back_populates="payer",
    )
    settlements_received: Mapped[list["Settlement"]] = relationship(
        "Settlement",
        foreign_keys="Settlement.receiver_id",
        back_populates="receiver",
    )
    created_settlements: Mapped[list["Settlement"]] = relationship(
        "Settlement",
        foreign_keys="Settlement.created_by",
        back_populates="creator",
    )
    confirmed_settlements: Mapped[list["Settlement"]] = relationship(
        "Settlement",
        foreign_keys="Settlement.confirmed_by",
        back_populates="confirmer",
    )
    cancelled_settlements: Mapped[list["Settlement"]] = relationship(
        "Settlement",
        foreign_keys="Settlement.cancelled_by",
        back_populates="canceller",
    )
    password_reset_tokens: Mapped[list["PasswordResetToken"]] = relationship(
        "PasswordResetToken",
        back_populates="user",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
