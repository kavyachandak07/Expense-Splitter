"""Request and response shapes (Pydantic models).

These are separate from the database models on purpose: the API decides exactly which fields
come in and go out, so a password hash can never leak through a response by accident.
"""

from datetime import UTC, datetime
from typing import Annotated, Literal, Self

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

from app.models import ActivityKind, SplitType
from app.security import MAX_PASSWORD_BYTES
from app.splits import FULL_PERCENT


def normalise_email(email: str) -> str:
    """Treat Aman@iitr.ac.in and aman@iitr.ac.in as the same account."""
    return email.strip().lower()


Email = Annotated[EmailStr, AfterValidator(normalise_email)]


def reject_null_character(text: str) -> str:
    """PostgreSQL cannot store the invisible character \\x00 in text, so refuse it up front."""
    if "\x00" in text:
        raise ValueError("Text must not contain null characters")
    return text


# What every typed-in name goes through: trimmed, not empty, storable. Each field adds its own
# maximum length, matching its database column.
Name = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1),
    AfterValidator(reject_null_character),
]


class UserCreate(BaseModel):
    name: Name = Field(max_length=80)
    email: Email
    password: str = Field(min_length=8)

    @field_validator("password")
    @classmethod
    def _password_fits_bcrypt(cls, password: str) -> str:
        # Counted in bytes, not characters: one emoji or Hindi letter takes 3 to 4 bytes.
        if len(password.encode("utf-8")) > MAX_PASSWORD_BYTES:
            raise ValueError(f"Password must be at most {MAX_PASSWORD_BYTES} bytes long")
        return password


class UserOut(BaseModel):
    """What the person themself and everyone who shares a group with them can see."""

    model_config = ConfigDict(from_attributes=True)  # lets FastAPI build this from a User row

    id: int
    name: str
    email: str
    upi_id: str | None


# name@bank, like riya.k@okaxis. Only the shape is checked: whether the address exists is something
# only a bank can say. Characters such as & and ? are not allowed, so a UPI ID can never add
# extra fields (another amount, for example) to a payment link.
UpiId = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        to_lower=True,
        max_length=100,
        pattern=r"^[A-Za-z0-9._-]{2,}@[A-Za-z][A-Za-z0-9]+$",
    ),
]


class UpiIdUpdate(BaseModel):
    upi_id: UpiId | None  # null removes it


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class GroupCreate(BaseModel):
    name: Name = Field(max_length=100)


class MemberAdd(BaseModel):
    email: Email


class GroupSummary(BaseModel):
    """One row in the "my groups" list."""

    id: int
    name: str
    member_count: int


class GroupDetail(BaseModel):
    """One opened group, with its members."""

    id: int
    name: str
    created_by_id: int
    members: list[UserOut]
    former_members: list[UserOut]  # they left, but old expenses still need their names


# ₹1 crore. Far above any hostel expense, and safely inside PostgreSQL's INTEGER column, which
# stops at about ₹2.1 crore.
MAX_AMOUNT_PAISE = 1_00_00_000 * 100


class ExactShare(BaseModel):
    user_id: int
    share_paise: int = Field(strict=True, ge=0, le=MAX_AMOUNT_PAISE)


class PercentShare(BaseModel):
    user_id: int
    percent_bp: int = Field(strict=True, ge=0, le=FULL_PERCENT)  # basis points: 25% is 2500


Shares = list[ExactShare] | list[PercentShare]


def reject_repeated_people(shares: Shares) -> Shares:
    """One line per person. Without this, the second line would silently replace the first."""
    if len({share.user_id for share in shares}) != len(shares):
        raise ValueError("The same person is listed twice")
    return shares


class EqualSplit(BaseModel):
    type: Literal[SplitType.EQUAL]
    user_ids: list[int]


class ExactSplit(BaseModel):
    type: Literal[SplitType.EXACT]
    shares: Annotated[list[ExactShare], AfterValidator(reject_repeated_people)]


class PercentSplit(BaseModel):
    type: Literal[SplitType.PERCENT]
    shares: Annotated[list[PercentShare], AfterValidator(reject_repeated_people)]


class ExpenseInput(BaseModel):
    """What the Add Expense form sends. Editing sends the whole form again, so it fits both."""

    description: Name = Field(max_length=200)
    # strict: 100.0, "100" and true are refused instead of being quietly turned into a number.
    amount_paise: int = Field(strict=True, gt=0, le=MAX_AMOUNT_PAISE)
    paid_by_id: int
    # "type" says which of the three shapes this is, so Pydantic checks it against only that one.
    split: Annotated[EqualSplit | ExactSplit | PercentSplit, Field(discriminator="type")]


def as_utc(moment: datetime) -> datetime:
    """SQLite forgets the time zone. We always save UTC, so put the label back."""
    if moment.tzinfo is None:
        return moment.replace(tzinfo=UTC)
    return moment.astimezone(UTC)


UtcDatetime = Annotated[datetime, AfterValidator(as_utc)]


class SplitOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    user_id: int
    share_paise: int
    percent_bp: int | None


class ExpenseOut(BaseModel):
    """One saved expense. People are ids; the opened group already has their names."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    description: str
    amount_paise: int
    paid_by_id: int
    split_type: SplitType
    splits: list[SplitOut]
    created_by_id: int
    created_at: UtcDatetime
    updated_at: UtcDatetime


class SettlementInput(BaseModel):
    """A payment that has already been made outside the app, by UPI or in cash."""

    from_user_id: int
    to_user_id: int
    amount_paise: int = Field(strict=True, gt=0, le=MAX_AMOUNT_PAISE)

    @model_validator(mode="after")
    def _between_two_people(self) -> Self:
        if self.from_user_id == self.to_user_id:
            raise ValueError("A payment must be between two different people")
        return self


class SettlementOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    from_user_id: int
    to_user_id: int
    amount_paise: int
    created_by_id: int
    created_at: UtcDatetime


class MemberBalance(BaseModel):
    user_id: int
    net_paise: int  # positive: gets money back. Negative: owes money.


class DebtOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    from_user_id: int
    to_user_id: int
    amount_paise: int


class BalancesOut(BaseModel):
    """The balances screen: how everyone stands, why, and what to pay to clear it."""

    members: list[MemberBalance]
    debts: list[DebtOut]
    settle_up: list[DebtOut]


class ActivityOut(BaseModel):
    """One line of the group's history. Which fields are filled in depends on the kind."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    kind: ActivityKind
    actor_id: int
    description: str | None
    amount_paise: int | None
    old_amount_paise: int | None
    payer_id: int | None
    person_id: int | None
    created_at: UtcDatetime


class Features(BaseModel):
    """Optional parts that are switched on for this server."""

    bill_scan: bool


class BillItem(BaseModel):
    name: str
    price_paise: int | None  # for the whole line. None: it could not be read


class BillScanOut(BaseModel):
    """What was read from a photo of a bill. A suggestion: a person checks it before saving."""

    description: str
    items: list[BillItem]
    charges_paise: int  # taxes and other charges, minus discounts. Negative if those are larger
    total_paise: int | None  # as printed on the bill, to compare with the sum of the rest
