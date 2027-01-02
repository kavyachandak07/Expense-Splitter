from datetime import datetime
from typing import Literal
import uuid

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

GroupRole = Literal["owner", "co_admin", "member"]


class GroupCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=1000)

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Group name cannot be blank")
        return cleaned

    @field_validator("description")
    @classmethod
    def normalize_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class GroupInviteCreateRequest(BaseModel):
    email: EmailStr
    message: str | None = Field(default=None, max_length=300)

    @field_validator("message")
    @classmethod
    def normalize_message(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class GroupMemberRoleUpdateRequest(BaseModel):
    role: Literal["co_admin", "member"]


class TransferOwnershipRequest(BaseModel):
    new_owner_id: uuid.UUID


class JoinRequestCreateRequest(BaseModel):
    join_code: str = Field(min_length=4, max_length=16)
    message: str | None = Field(default=None, max_length=300)

    @field_validator("join_code")
    @classmethod
    def normalize_code(cls, value: str) -> str:
        cleaned = value.strip().upper()
        if not cleaned:
            raise ValueError("Join code cannot be blank")
        return cleaned

    @field_validator("message")
    @classmethod
    def normalize_message(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class GroupMemberResponse(BaseModel):
    user_id: uuid.UUID
    name: str
    email: EmailStr
    upi_id: str | None
    role: GroupRole
    joined_at: datetime


class GroupPendingInviteResponse(BaseModel):
    id: uuid.UUID
    group_id: uuid.UUID
    invitee_id: uuid.UUID
    invitee_name: str
    invitee_email: EmailStr
    invited_by: uuid.UUID
    invited_by_name: str
    message: str | None
    status: str
    created_at: datetime


class IncomingGroupInviteResponse(BaseModel):
    id: uuid.UUID
    group_id: uuid.UUID
    group_name: str
    group_description: str | None
    invited_by: uuid.UUID
    inviter_name: str
    inviter_email: EmailStr
    member_count: int
    message: str | None
    created_at: datetime


class GroupJoinRequestResponse(BaseModel):
    id: uuid.UUID
    group_id: uuid.UUID
    requester_id: uuid.UUID
    requester_name: str
    requester_email: EmailStr
    message: str | None
    status: str
    created_at: datetime


class OutgoingJoinRequestResponse(BaseModel):
    id: uuid.UUID
    group_id: uuid.UUID
    group_name: str
    group_description: str | None
    member_count: int
    message: str | None
    status: str
    created_at: datetime


class GroupLookupResponse(BaseModel):
    group_id: uuid.UUID
    name: str
    description: str | None
    member_count: int
    already_member: bool
    has_pending_request: bool
    has_pending_invite: bool


class GroupSummaryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    description: str | None
    join_code: str
    my_role: GroupRole
    created_by: uuid.UUID
    created_at: datetime
    member_count: int
    unread_activity_count: int
    my_net_balance_paise: int = 0


class GroupActivityResponse(BaseModel):
    id: uuid.UUID
    group_id: uuid.UUID
    event_type: str
    message: str
    created_at: datetime
    is_unread: bool


class GroupDetailResponse(BaseModel):
    id: uuid.UUID
    name: str
    description: str | None
    join_code: str
    my_role: GroupRole
    created_by: uuid.UUID
    created_at: datetime
    unread_activity_count: int
    members: list[GroupMemberResponse]
    pending_invites: list[GroupPendingInviteResponse]
    pending_join_requests: list[GroupJoinRequestResponse]
