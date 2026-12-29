import uuid
from datetime import datetime
from typing import Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator

from app.modules.gallery.models import GalleryCategory
from app.modules.media.schemas import MediaImage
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
    # The file of an older photo; a photo from the image library has none (see picture).
    storage_key: str | None
    thumb_key: str | None
    alt_text: str | None
    caption: str | None
    width: int | None
    height: int | None
    # The photo as the image library holds it (null for an older photo), for previews.
    picture: MediaImage | None = None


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
    # Draft with at least one photo.
    can_publish: bool
    can_unpublish: bool
    can_delete: bool
    # Photos of a draft album whose public copies are still there (an unpublish or a publish that
    # was not finished); the album page offers to finish removing them.
    public_copies_left: int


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


class AddPhotoIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    asset_id: uuid.UUID
    caption: TrimmedText | None = Field(default=None, max_length=CAPTION_MAX)

    _line = field_validator("caption")(_one_line)


class StepResult(BaseModel):
    """Publishing or taking down a big album happens a few photos at a time. Not done means the
    same call is made again; the album changes state only when it is done (publish) or at once
    (unpublish, which then removes the public copies a few at a time)."""

    done: bool
    # Photos still to copy (publish) or whose public copies are still to be removed (unpublish).
    remaining: int
    total: int
    version: AwareDatetime | None = None
    # Public files storage would not delete in this step (they are named in the Audit Log).
    files_left: int = 0


class PhotoUpdateIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # Left empty, the public page describes the photo by its album's title.
    alt_text: TrimmedText | None = Field(default=None, max_length=ALT_MAX)
    caption: TrimmedText | None = Field(default=None, max_length=CAPTION_MAX)

    _lines = field_validator("alt_text", "caption")(_one_line)


class MoveIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    direction: Direction


class PhotoSaved(BaseModel):
    id: uuid.UUID
    photo_count: int
