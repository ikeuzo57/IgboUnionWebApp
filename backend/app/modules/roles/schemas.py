import uuid
from datetime import datetime
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.validation import TrimmedText, has_hidden_characters

Kind = Literal["grant", "revoke", "handover"]
Status = Literal["pending", "confirmed", "rejected", "cancelled", "expired"]
TEXT_MAX = 500


def _plain(value: str | None) -> str | None:
    if value and has_hidden_characters(value.replace("\r", "").replace("\n", "").replace("\t", "")):
        raise ValueError("contains characters that are not allowed")
    return value or None


class RoleChangeIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Kind
    role: str = Field(min_length=1, max_length=30)
    # Who gains the office (grant, hand over) or loses it (revoke).
    target_user_id: uuid.UUID
    # Who gives it up, for a hand over only.
    from_user_id: uuid.UUID | None = None
    reason: TrimmedText = Field(min_length=1, max_length=TEXT_MAX)

    @field_validator("reason")
    @classmethod
    def plain_reason(cls, value: str) -> str:
        return _plain(value) or ""

    @model_validator(mode="after")
    def hand_over_has_two_people(self) -> Self:
        if (self.kind == "handover") != (self.from_user_id is not None):
            raise ValueError("a hand over names who gives the office up, and nothing else does")
        if self.from_user_id == self.target_user_id:
            raise ValueError("a hand over is between two different people")
        return self


class RoleDecisionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    note: TrimmedText | None = Field(default=None, max_length=TEXT_MAX)

    @field_validator("note")
    @classmethod
    def plain_note(cls, value: str | None) -> str | None:
        return _plain(value)


class RolePerson(BaseModel):
    user_id: uuid.UUID
    # Null for an account that is not a member (the Tech's own sign-in, for example).
    name: str | None
    member_no: str | None


class RoleOut(BaseModel):
    name: str
    description: str
    permissions: list[str]
    # False for the roles this page never changes (the reserved ADMIN, and MEMBER).
    managed: bool
    holders: list[RolePerson]


class RoleList(BaseModel):
    items: list[RoleOut]


class RolePersonRow(BaseModel):
    user_id: uuid.UUID
    name: str
    member_no: str
    email: str
    roles: list[str]


class RolePeoplePage(BaseModel):
    items: list[RolePersonRow]
    total: int
    limit: int
    offset: int


class RoleChangeOut(BaseModel):
    id: uuid.UUID
    kind: Kind
    role: str
    status: Status
    target: RolePerson
    from_person: RolePerson | None
    requested_by: RolePerson
    decided_by: RolePerson | None
    reason: str
    decision_note: str | None
    requested_at: datetime
    expires_at: datetime
    decided_at: datetime | None
    # What the caller may do with it now.
    can_decide: bool
    can_cancel: bool


class RoleChangePage(BaseModel):
    items: list[RoleChangeOut]
    total: int
    limit: int
    offset: int
