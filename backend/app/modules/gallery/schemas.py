import uuid
from datetime import datetime

from pydantic import BaseModel

from app.modules.gallery.models import GalleryCategory
from app.modules.media.schemas import PublicPictureSize


class PhotoOut(BaseModel):
    """Public fields only. storage_key is a relative key; the web app builds the file address."""

    id: uuid.UUID
    # The file of an older photo. A photo from the image library has none (its private master is
    # never shown); it has sizes instead.
    storage_key: str | None
    # The small copy for grids; null for photos that have none.
    thumb_key: str | None
    alt_text: str | None
    decorative: bool = False
    caption: str | None
    width: int | None
    height: int | None
    # Where the subject is, 0 to 1 from the left and from the top; the grid trims around it.
    focal_x: float = 0.5
    focal_y: float = 0.5
    # The public sizes of a photo from the image library (smallest first); empty for older photos.
    sizes: list[PublicPictureSize] = []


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
