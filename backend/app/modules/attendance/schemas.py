import uuid
from datetime import datetime
from typing import Literal

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
    model_validator,
)

from app.validation import TrimmedText, has_hidden_characters

Status = Literal["present", "absent", "excused"]
MeetingStatus = Literal["scheduled", "cancelled"]
MemberStatus = Literal["active", "inactive"]

TITLE_MAX = 120
PLACE_MAX = 120
REASON_MAX = 500
REGISTER_MAX = 500
FIRST_YEAR = 2000
LAST_YEAR = 2100


def _plain(value: str) -> str:
    if has_hidden_characters(value.replace("\r", "").replace("\n", "").replace("\t", "")):
        raise ValueError("contains characters that are not allowed")
    return value


def _one_line(value: str) -> str:
    if "\n" in value or "\r" in value:
        raise ValueError("must be one line")
    return _plain(value)


class MeetingIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: TrimmedText = Field(min_length=1, max_length=TITLE_MAX)
    starts_at: AwareDatetime
    place: TrimmedText = Field(min_length=1, max_length=PLACE_MAX)

    _lines = field_validator("title", "place")(_one_line)

    @field_validator("starts_at")
    @classmethod
    def sensible_year(cls, value: datetime) -> datetime:
        if not FIRST_YEAR <= value.year <= LAST_YEAR:
            raise ValueError("year out of range")
        return value


class CancelIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: TrimmedText = Field(min_length=1, max_length=REASON_MAX)

    _reason = field_validator("reason")(_plain)


class RegisterEntry(BaseModel):
    model_config = ConfigDict(extra="forbid")

    member_id: uuid.UUID
    status: Status


class RegisterIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    entries: list[RegisterEntry] = Field(min_length=1, max_length=REGISTER_MAX)

    @model_validator(mode="after")
    def one_each(self) -> RegisterIn:
        ids = [entry.member_id for entry in self.entries]
        if len(set(ids)) != len(ids):
            raise ValueError("a member can appear once")
        return self


class CorrectIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    seen_status: Status
    new_status: Status
    reason: TrimmedText = Field(min_length=1, max_length=REASON_MAX)

    _reason = field_validator("reason")(_plain)

    @model_validator(mode="after")
    def different(self) -> CorrectIn:
        if self.seen_status == self.new_status:
            raise ValueError("nothing to change")
        return self


class AttendanceCounts(BaseModel):
    present: int
    excused: int
    absent: int


class MeetingSummary(BaseModel):
    id: uuid.UUID
    title: str
    starts_at: datetime
    place: str
    status: MeetingStatus
    # How many members have a status saved for this meeting.
    marked: int
    counts: AttendanceCounts


class MeetingList(BaseModel):
    year: int
    items: list[MeetingSummary]


class RegisterRow(BaseModel):
    member_id: uuid.UUID
    member_no: str
    first_name: str
    last_name: str
    member_status: MemberStatus
    # Null until a status is saved.
    status: Status | None


class MeetingDetail(BaseModel):
    id: uuid.UUID
    title: str
    starts_at: datetime
    place: str
    status: MeetingStatus
    cancel_reason: str | None
    # False for a future or cancelled meeting.
    can_take_register: bool
    # Only while nobody has been marked.
    can_edit: bool
    counts: AttendanceCounts
    entries: list[RegisterRow]


class RegisterSaved(BaseModel):
    saved: int
    unchanged: int


class CorrectionSaved(BaseModel):
    status: Status


class MemberCountsRow(AttendanceCounts):
    id: uuid.UUID
    member_no: str
    first_name: str
    last_name: str


class MemberCountsPage(BaseModel):
    year: int
    per_year: int
    items: list[MemberCountsRow]
    total: int
    limit: int
    offset: int


class AttendedMeeting(BaseModel):
    meeting_id: uuid.UUID
    title: str
    starts_at: datetime
    # Null when the member was not marked at that meeting.
    status: Status | None


class AttendanceAdjustmentOut(BaseModel):
    meeting_id: uuid.UUID
    title: str
    old_status: Status
    new_status: Status
    reason: str
    changed_at: datetime


class MemberAttendance(AttendanceCounts):
    year: int
    per_year: int
    member_id: uuid.UUID
    member_no: str
    first_name: str
    last_name: str
    member_status: MemberStatus
    meetings: list[AttendedMeeting]
    # Newest first.
    adjustments: list[AttendanceAdjustmentOut]
