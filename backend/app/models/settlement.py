from datetime import datetime
from enum import Enum
from typing import TYPE_CHECKING

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    Enum as SAEnum,
    ForeignKey,
    Index,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.group import Group
    from app.models.user import User


class SettlementStatus(str, Enum):
    """Lifecycle status of a settlement payment between two users."""

    PENDING = "pending"
    COMPLETED = "completed"
    CANCELLED = "cancelled"


class SettlementInitiatedBy(str, Enum):
    """Participant side on whose behalf a settlement record was initiated."""

    PAYER = "payer"
    RECEIVER = "receiver"


class Settlement(Base):
    """Recorded debt settlement payment between two group members (in integer paise)."""

    __tablename__ = "settlements"
    __table_args__ = (
        CheckConstraint("amount > 0", name="positive_amount"),
        CheckConstraint("payer_id <> receiver_id", name="different_users"),
        Index("ix_settlements_group_id_status", "group_id", "status"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    group_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("groups.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    payer_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    receiver_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    amount: Mapped[int] = mapped_column(BigInteger, nullable=False)
    status: Mapped[SettlementStatus] = mapped_column(
        SAEnum(
            SettlementStatus,
            native_enum=False,
            length=20,
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        nullable=False,
        default=SettlementStatus.PENDING,
        index=True,
    )
    initiated_by_role: Mapped[SettlementInitiatedBy] = mapped_column(
        SAEnum(
            SettlementInitiatedBy,
            native_enum=False,
            length=20,
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        nullable=False,
        default=SettlementInitiatedBy.PAYER,
        server_default=SettlementInitiatedBy.PAYER.value,
    )
    settled_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    confirmed_by: Mapped[int | None] = mapped_column(
        BigInteger,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=True,
        index=True,
    )
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    cancelled_by: Mapped[int | None] = mapped_column(
        BigInteger,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=True,
        index=True,
    )
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    cancellation_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by: Mapped[int | None] = mapped_column(
        BigInteger,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=True,
        index=True,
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

    group: Mapped["Group"] = relationship(
        "Group",
        back_populates="settlements",
    )
    payer: Mapped["User"] = relationship(
        "User",
        foreign_keys=[payer_id],
        back_populates="settlements_paid",
    )
    receiver: Mapped["User"] = relationship(
        "User",
        foreign_keys=[receiver_id],
        back_populates="settlements_received",
    )
    creator: Mapped["User | None"] = relationship(
        "User",
        foreign_keys=[created_by],
        back_populates="created_settlements",
    )
    confirmer: Mapped["User | None"] = relationship(
        "User",
        foreign_keys=[confirmed_by],
        back_populates="confirmed_settlements",
    )
    canceller: Mapped["User | None"] = relationship(
        "User",
        foreign_keys=[cancelled_by],
        back_populates="cancelled_settlements",
    )
