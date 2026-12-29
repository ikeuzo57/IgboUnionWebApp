import uuid
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.gallery.models import Gallery, GalleryItem, GalleryStatus, MediaAsset


# An album is public once published, and not before its publication date.
def _is_public(now: datetime):
    return (Gallery.status == GalleryStatus.PUBLISHED, Gallery.published_at <= now)


MAX_PHOTOS = 500

_ORDER = (GalleryItem.sort_order, GalleryItem.media_asset_id)


def _photo(item: GalleryItem, asset: MediaAsset) -> dict:
    # A photo from the image library is shown from its public sizes (filled in by the router); its
    # private master and sizes are never named here.
    library = asset.purpose is not None
    return {
        "id": asset.id,
        "storage_key": None if library else asset.storage_key,
        "thumb_key": None if library else asset.thumb_key,
        "alt_text": asset.alt_text,
        "decorative": asset.decorative,
        "caption": item.caption,
        "width": asset.width,
        "height": asset.height,
        "focal_x": 0.5 if asset.focal_x is None else asset.focal_x,
        "focal_y": 0.5 if asset.focal_y is None else asset.focal_y,
        "library": library,
    }


def find_public_galleries(
    session: Session, *, now: datetime, category: str | None, limit: int, offset: int
) -> tuple[list[dict], int]:
    conditions = [*_is_public(now)]
    if category:
        conditions.append(Gallery.category == category)

    total = session.scalar(select(func.count()).select_from(Gallery).where(*conditions)) or 0
    galleries = session.scalars(
        select(Gallery)
        .where(*conditions)
        # Newest first; id breaks ties so paging never repeats or skips an album.
        .order_by(Gallery.published_at.desc(), Gallery.id)
        .limit(limit)
        .offset(offset)
    ).all()
    ids = [g.id for g in galleries]

    counts = dict(
        session.execute(
            select(GalleryItem.gallery_id, func.count())
            .where(GalleryItem.gallery_id.in_(ids))
            .group_by(GalleryItem.gallery_id)
        ).all()
    )
    # The cover is the first photo of the album.
    covers = {
        item.gallery_id: _photo(item, asset)
        for item, asset in session.execute(
            select(GalleryItem, MediaAsset)
            .join(MediaAsset, MediaAsset.id == GalleryItem.media_asset_id)
            .where(GalleryItem.gallery_id.in_(ids))
            .order_by(GalleryItem.gallery_id, *_ORDER)
            .distinct(GalleryItem.gallery_id)
        )
    }
    summaries = [
        {
            "id": g.id,
            "title": g.title,
            "category": g.category,
            "published_at": g.published_at,
            "photo_count": counts.get(g.id, 0),
            "cover": covers.get(g.id),
        }
        for g in galleries
    ]
    return summaries, total


def get_public_gallery(session: Session, gallery_id: uuid.UUID, *, now: datetime) -> dict | None:
    gallery = session.scalar(select(Gallery).where(Gallery.id == gallery_id, *_is_public(now)))
    if gallery is None:
        return None
    rows: Sequence = session.execute(
        select(GalleryItem, MediaAsset)
        .join(MediaAsset, MediaAsset.id == GalleryItem.media_asset_id)
        .where(GalleryItem.gallery_id == gallery.id)
        .order_by(*_ORDER)
        .limit(MAX_PHOTOS)
    ).all()
    return {
        "id": gallery.id,
        "title": gallery.title,
        "category": gallery.category,
        "published_at": gallery.published_at,
        "event_id": gallery.event_id,
        "photos": [_photo(item, asset) for item, asset in rows],
    }
