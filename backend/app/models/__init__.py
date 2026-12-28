"""SQLAlchemy 2.0 ORM models package.

Importing this package registers all model classes on `Base.metadata`
so Alembic autogenerate and SQLAlchemy relationship resolution discover them.
"""

from app.models.category import ExpenseCategory
from app.models.expense import Expense, ExpensePayer, ExpenseSplit, SplitType
from app.models.group import Group, GroupMember, GroupRole
from app.models.password_reset import PasswordResetToken
from app.models.settlement import Settlement, SettlementInitiatedBy, SettlementStatus
from app.models.user import User

__all__ = [
    "Expense",
    "ExpenseCategory",
    "ExpensePayer",
    "ExpenseSplit",
    "Group",
    "GroupMember",
    "GroupRole",
    "PasswordResetToken",
    "Settlement",
    "SettlementInitiatedBy",
    "SettlementStatus",
    "SplitType",
    "User",
]
