import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator, model_validator

from app.modules.events.models import EventStatus
from app.modules.media.schemas import MediaImage
from app.validation import TrimmedText, has_hidden_characters

TITLE_MAX = 200
LOCATION_MAX = 200
DESCRIPTION_MAX = 5000
FIRST_YEAR = 2000
LAST_YEAR = 2100

AdminView = Literal["upcoming", "past", "drafts", "cancelled", "all"]
CategoryCode = Annotated[str, Field(max_length=50, pattern=r"^[a-z0-9-]+$")]


class AdminEventSummary(BaseModel):
    id: uuid.UUID
    title: str
    location: str
    starts_at: datetime
    ends_at: datetime
    status: EventStatus


class AdminEventPage(BaseModel):
    items: list[AdminEventSummary]
    total: int
    limit: int
    offset: int


class AdminEventDetail(AdminEventSummary):
    description: str
    categories: list[str]
    image_path: str | None
    # The picture from the image library, if one is chosen (it replaces image_path).
    picture: MediaImage | None
    # Sent back with a change, so that nobody overwrites what they have not seen.
    version: datetime
    can_edit: bool
    can_publish: bool
    can_cancel: bool
    can_delete: bool


class EventIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: TrimmedText = Field(min_length=1, max_length=TITLE_MAX)
    location: TrimmedText = Field(min_length=1, max_length=LOCATION_MAX)
    description: TrimmedText = Field(min_length=1, max_length=DESCRIPTION_MAX)
    starts_at: AwareDatetime
    ends_at: AwareDatetime
    categories: list[CategoryCode] = Field(default_factory=list, max_length=10)

    @field_validator("title", "location")
    @classmethod
    def single_line(cls, value: str) -> str:
        if has_hidden_characters(value):
            raise ValueError("contains characters that are not allowed")
        return value

    @field_validator("description")
    @classmethod
    def plain_text(cls, value: str) -> str:
        if has_hidden_characters(value.replace("\r", "").replace("\n", "").replace("\t", "")):
            raise ValueError("contains characters that are not allowed")
        return value

    @field_validator("starts_at", "ends_at")
    @classmethod
    def sensible_year(cls, value: datetime) -> datetime:
        if not FIRST_YEAR <= value.year <= LAST_YEAR:
            raise ValueError("is not a sensible date")
        return value

    @model_validator(mode="after")
    def ends_after_start(self) -> EventIn:
        if self.ends_at < self.starts_at:
            raise ValueError("The event cannot end before it starts")
        return self


class EventUpdateIn(EventIn):
    version: AwareDatetime


class VersionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: AwareDatetime


class PictureIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: AwareDatetime
    asset_id: uuid.UUID


class EventSaved(BaseModel):
    id: uuid.UUID
    status: EventStatus
    # The version after this change, so a picture can be sent straight after the text.
    version: datetime
