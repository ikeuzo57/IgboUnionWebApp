import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.validation import TrimmedText, has_hidden_characters

NOTE_MAX = 500

# What the list can be narrowed to. "all" includes inactive members.
ListView = Literal["active", "inactive", "all"]
MemberStatus = Literal["active", "inactive"]
MaritalStatus = Literal["single", "married"]


class MemberSummary(BaseModel):
    id: uuid.UUID
    member_no: str
    first_name: str
    last_name: str
    email: str
    # Null for members whose application never asked. Dues need it, so the list shows the gap.
    marital_status: MaritalStatus | None
    status: MemberStatus
    joined_at: datetime


class MemberPage(BaseModel):
    items: list[MemberSummary]
    total: int
    limit: int
    offset: int


class MemberChangeOut(BaseModel):
    """Why an officer changed something. The audit log holds only that it happened."""

    model_config = ConfigDict(from_attributes=True)

    kind: Literal["status", "marital_status"]
    note: str
    created_at: datetime


class MemberDetail(MemberSummary):
    """What an officer needs about a member. Only the birthday is held: no year of birth exists."""

    phone: str
    birth_month: int
    birth_day: int
    # False until the person accepts their invitation (not built yet).
    has_account: bool
    # What this officer may do with this record right now.
    can_change: bool
    is_own: bool
    # Newest first.
    history: list[MemberChangeOut]


def _plain_note(value: str) -> str:
    # A note may run over several lines.
    if has_hidden_characters(value.replace("\r", "").replace("\n", "").replace("\t", "")):
        raise ValueError("contains characters that are not allowed")
    return value


class MemberStatusIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: MemberStatus
    # The status on the officer's screen. If it has changed since, nothing is done.
    seen_status: MemberStatus
    note: TrimmedText = Field(min_length=1, max_length=NOTE_MAX)

    _note = field_validator("note")(_plain_note)


class MemberMaritalIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    marital_status: MaritalStatus
    # What the officer saw: null when it had not been given. If it has changed, nothing is done.
    seen_marital_status: MaritalStatus | None
    note: TrimmedText = Field(min_length=1, max_length=NOTE_MAX)

    _note = field_validator("note")(_plain_note)


class MemberStatusOut(BaseModel):
    status: MemberStatus


class MemberMaritalOut(BaseModel):
    marital_status: MaritalStatus
