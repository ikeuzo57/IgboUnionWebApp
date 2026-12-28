import uuid
from datetime import datetime

from pydantic import BaseModel

from app.modules.gallery.models import GalleryCategory


class PhotoOut(BaseModel):
    """Public fields only. storage_key is a relative key; the web app builds the file address."""

    id: uuid.UUID
    storage_key: str
    # The small copy for grids; null for photos that have none.
    thumb_key: str | None
    alt_text: str | None
    caption: str | None
    width: int | None
    height: int | None


class GallerySummary(BaseModel):
    id: uuid.UUID
    title: str
    category: GalleryCategory
    published_at: datetime
    photo_count: int
    cover: PhotoOut | None


class GalleryPage(BaseModel):
    items: list[GallerySummary]
    total: int
    limit: int
    offset: int


class GalleryDetail(BaseModel):
    id: uuid.UUID
    title: str
    category: GalleryCategory
    published_at: datetime
    event_id: uuid.UUID | None
    photos: list[PhotoOut]
