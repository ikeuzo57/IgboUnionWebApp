import uuid
from datetime import datetime
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.validation import TrimmedText, has_hidden_characters

Purpose = Literal["hero", "event", "gallery", "board", "avatar", "sponsor"]
Status = Literal["pending", "ready", "failed", "archived"]
ALT_MAX = 300


def one_plain_line(value: str | None) -> str | None:
    """A description as one plain line, or nothing; hidden characters and breaks are refused."""
    if value is None:
        return None
    value = value.strip()
    if "\n" in value or "\r" in value or "\t" in value or has_hidden_characters(value):
        raise ValueError("must be one plain line")
    return value or None


class MediaVariantOut(BaseModel):
    id: uuid.UUID
    format: str
    width: int
    height: int
    bytes: int
    # Where this size is read from (it needs a signed-in person who may see the picture).
    path: str


class MediaImage(BaseModel):
    id: uuid.UUID
    purpose: Purpose
    status: Status
    width: int | None
    height: int | None
    mime_type: str
    size_bytes: int
    alt_text: str | None
    decorative: bool
    # Where the picture's subject is, from 0 (left, top) to 1 (right, bottom); the middle if unset.
    focal_x: float
    focal_y: float
    owner_member_id: uuid.UUID | None
    created_at: datetime
    variants: list[MediaVariantOut]
    can_change: bool


class MediaImagePage(BaseModel):
    items: list[MediaImage]
    total: int


class MediaImageUpdate(BaseModel):
    """Only the fields sent are changed. Nothing here can name a bucket, a path or publish."""

    model_config = ConfigDict(extra="forbid")

    alt_text: TrimmedText | None = Field(default=None, max_length=ALT_MAX)
    decorative: bool | None = None
    focal_x: float | None = Field(default=None, ge=0, le=1)
    focal_y: float | None = Field(default=None, ge=0, le=1)

    @field_validator("alt_text")
    @classmethod
    def plain(cls, value: str | None) -> str | None:
        return one_plain_line(value)

    @model_validator(mode="after")
    def focal_point_is_a_pair(self) -> Self:
        sent = self.model_fields_set
        if ("focal_x" in sent) != ("focal_y" in sent) or (
            "focal_x" in sent and (self.focal_x is None) != (self.focal_y is None)
        ):
            raise ValueError("a focal point has both x and y")
        return self


class PublicPictureSize(BaseModel):
    # A public storage key, "media-public/<name>.webp"; the site adds its public base address.
    path: str
    width: int
    height: int


class PublicPicture(BaseModel):
    """What a visitor needs to show a published picture: no ids, no owner, no private key."""

    alt_text: str | None
    decorative: bool
    width: int | None
    height: int | None
    focal_x: float
    focal_y: float
    sizes: list[PublicPictureSize]
