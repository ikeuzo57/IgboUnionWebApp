import uuid
from datetime import datetime
from typing import Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator

from app.modules.gallery.models import GalleryCategory
from app.validation import TrimmedText, has_hidden_characters

TITLE_MAX = 200
ALT_MAX = 300
CAPTION_MAX = 300
# The most photos in one album.
MAX_ALBUM_PHOTOS = 100

AdminStatus = Literal["draft", "published"]
ListStatus = Literal["all", "draft", "published"]
Direction = Literal["up", "down"]


def _one_line(value: str | None) -> str | None:
    if value is None:
        return None
    if "\n" in value or "\r" in value or has_hidden_characters(value):
        raise ValueError("must be plain text on one line")
    return value or None


class AdminPhoto(BaseModel):
    id: uuid.UUID
    storage_key: str
    thumb_key: str | None
    alt_text: str | None
    caption: str | None
    width: int | None
    height: int | None


class AdminGallery(BaseModel):
    id: uuid.UUID
    title: str
    category: GalleryCategory
    status: AdminStatus
    published_at: datetime | None
    event_id: uuid.UUID | None
    photo_count: int
    cover: AdminPhoto | None


class AdminGalleryPage(BaseModel):
    items: list[AdminGallery]
    total: int
    limit: int
    offset: int


class AdminGalleryDetail(BaseModel):
    id: uuid.UUID
    title: str
    category: GalleryCategory
    status: AdminStatus
    published_at: datetime | None
    event_id: uuid.UUID | None
    version: datetime
    photos: list[AdminPhoto]
    max_photos: int
    can_manage: bool
    # Draft with at least one photo, and every photo described.
    can_publish: bool
    can_unpublish: bool
    can_delete: bool


class EventChoice(BaseModel):
    id: uuid.UUID
    title: str
    starts_at: datetime


class EventChoices(BaseModel):
    items: list[EventChoice]


class GalleryIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: TrimmedText = Field(min_length=1, max_length=TITLE_MAX)
    category: GalleryCategory
    event_id: uuid.UUID | None = None

    _title = field_validator("title")(_one_line)


class GalleryUpdateIn(GalleryIn):
    version: AwareDatetime


class VersionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: AwareDatetime


class GallerySaved(BaseModel):
    id: uuid.UUID
    version: AwareDatetime | None = None


class PhotoUpdateIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    alt_text: TrimmedText = Field(min_length=1, max_length=ALT_MAX)
    caption: TrimmedText | None = Field(default=None, max_length=CAPTION_MAX)

    _lines = field_validator("alt_text", "caption")(_one_line)


class MoveIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    direction: Direction


class PhotoSaved(BaseModel):
    id: uuid.UUID
    photo_count: int
