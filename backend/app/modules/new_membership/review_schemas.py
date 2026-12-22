import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.modules.new_membership.models import NewMembershipStatus
from app.validation import TrimmedText, has_hidden_characters

REASON_MAX = 500

# What the list can be narrowed to. "pending" is every application still waiting for a decision.
ListView = Literal["pending", "approved", "rejected", "all"]
# The statuses an application can be rejected from. The officer says which one they saw.
RejectableStatus = Literal["submitted", "in_review", "needs_info", "approved"]


class ApplicationSummary(BaseModel):
    id: uuid.UUID
    first_name: str
    last_name: str
    email: str
    status: NewMembershipStatus
    created_at: datetime


class ApplicationPage(BaseModel):
    items: list[ApplicationSummary]
    total: int
    limit: int
    offset: int


class PossibleDuplicate(ApplicationSummary):
    matches: list[Literal["email", "phone", "name"]]


class ApplicationDetail(ApplicationSummary):
    """What an officer needs to decide. Only the birthday is held: no year of birth exists."""

    phone: str
    # Null for applications made before the question was asked.
    marital_status: Literal["single", "married"] | None
    birth_month: int
    birth_day: int
    # When they said they were 18 or older; null for applications made before it was asked.
    adult_confirmed_at: datetime | None
    heard_about: str
    heard_about_note: str | None
    decided_at: datetime | None
    decision_note: str | None
    duplicates: list[PossibleDuplicate]
    # What this officer may do with this application right now.
    can_approve: bool
    can_reject: bool
    is_own: bool


class RejectIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: TrimmedText = Field(min_length=1, max_length=REASON_MAX)
    # The status on the officer's screen. If it has changed since, nothing is done.
    seen_status: RejectableStatus

    @field_validator("reason")
    @classmethod
    def plain_text(cls, value: str) -> str:
        # A reason may run over several lines.
        if has_hidden_characters(value.replace("\r", "").replace("\n", "").replace("\t", "")):
            raise ValueError("contains characters that are not allowed")
        return value


class DecisionOut(BaseModel):
    status: NewMembershipStatus
