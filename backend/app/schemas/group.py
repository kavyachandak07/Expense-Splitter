from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.models.group import GroupRole


def _clean_required_name(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("Group name must not be empty.")
    return cleaned


def _clean_optional_description(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


class GroupCreate(BaseModel):
    """Schema for creating a new shared expense group."""

    name: str = Field(..., min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        """Strip whitespace and reject blank group names."""
        return _clean_required_name(value)

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str | None) -> str | None:
        """Normalize optional description text."""
        return _clean_optional_description(value)


class GroupUpdate(BaseModel):
    """Schema for partially updating a group's name or description."""

    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        """Ensure provided name is non-empty after trimming."""
        if value is None:
            return None
        return _clean_required_name(value)

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str | None) -> str | None:
        """Normalize optional description text."""
        return _clean_optional_description(value)

    @model_validator(mode="after")
    def validate_non_null_name_if_provided(self) -> "GroupUpdate":
        """Reject explicit null for required name field and empty update payloads."""
        if "name" in self.model_fields_set and self.name is None:
            raise ValueError("Group name cannot be null.")
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided for update.")
        return self


class GroupMemberAdd(BaseModel):
    """Schema for adding an existing registered user to a group by email."""

    email: EmailStr

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        """Normalize email address to lowercase."""
        return str(value).strip().lower()


class GroupMemberResponse(BaseModel):
    """Public member representation within a group."""

    model_config = ConfigDict(from_attributes=True)

    user_id: int
    name: str
    email: EmailStr
    role: GroupRole
    joined_at: datetime


class GroupSummaryResponse(BaseModel):
    """Summary of a group the authenticated user belongs to."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str | None
    created_by: int
    my_role: GroupRole
    member_count: int
    created_at: datetime
    updated_at: datetime


class GroupDetailResponse(BaseModel):
    """Detailed group view including members and their roles."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str | None
    created_by: int
    my_role: GroupRole
    created_at: datetime
    updated_at: datetime
    members: list[GroupMemberResponse]
