import uuid
from collections.abc import Sequence

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.modules.events.models import Event
from app.modules.gallery.models import Gallery, GalleryItem, MediaAsset

_ORDER = (GalleryItem.sort_order, GalleryItem.media_asset_id)


def page(
    session: Session, status: str | None, limit: int, offset: int
) -> tuple[list[tuple[Gallery, int, MediaAsset | None]], int]:
    where = [Gallery.status == status] if status else []
    galleries = session.scalars(
        select(Gallery)
        .where(*where)
        .order_by(func.coalesce(Gallery.published_at, Gallery.created_at).desc(), Gallery.id)
        .limit(limit)
        .offset(offset)
    ).all()
    total = session.scalar(select(func.count()).select_from(Gallery).where(*where)) or 0
    ids = [g.id for g in galleries]
    counts = dict(
        session.execute(
            select(GalleryItem.gallery_id, func.count())
            .where(GalleryItem.gallery_id.in_(ids))
            .group_by(GalleryItem.gallery_id)
        ).all()
    )
    covers = {
        item.gallery_id: asset
        for item, asset in session.execute(
            select(GalleryItem, MediaAsset)
            .join(MediaAsset, MediaAsset.id == GalleryItem.media_asset_id)
            .where(GalleryItem.gallery_id.in_(ids))
            .order_by(GalleryItem.gallery_id, *_ORDER)
            .distinct(GalleryItem.gallery_id)
        )
    }
    return [(g, counts.get(g.id, 0), covers.get(g.id)) for g in galleries], total


def get(session: Session, gallery_id: uuid.UUID) -> Gallery | None:
    return session.get(Gallery, gallery_id)


def lock(session: Session, gallery_id: uuid.UUID) -> Gallery | None:
    """The album, held until the transaction ends so two officers cannot cross."""
    return session.get(Gallery, gallery_id, with_for_update=True, populate_existing=True)


def add(session: Session, gallery: Gallery) -> None:
    session.add(gallery)
    session.flush()


def event_exists(session: Session, event_id: uuid.UUID) -> bool:
    return session.scalar(select(Event.id).where(Event.id == event_id)) is not None


def recent_events(session: Session, limit: int) -> Sequence[Event]:
    return session.scalars(select(Event).order_by(Event.starts_at.desc()).limit(limit)).all()


def items(session: Session, gallery_id: uuid.UUID) -> list[tuple[GalleryItem, MediaAsset]]:
    rows = session.execute(
        select(GalleryItem, MediaAsset)
        .join(MediaAsset, MediaAsset.id == GalleryItem.media_asset_id)
        .where(GalleryItem.gallery_id == gallery_id)
        .order_by(*_ORDER)
    )
    return [(row[0], row[1]) for row in rows]


def item(
    session: Session, gallery_id: uuid.UUID, asset_id: uuid.UUID
) -> tuple[GalleryItem, MediaAsset] | None:
    row = session.execute(
        select(GalleryItem, MediaAsset)
        .join(MediaAsset, MediaAsset.id == GalleryItem.media_asset_id)
        .where(GalleryItem.gallery_id == gallery_id, GalleryItem.media_asset_id == asset_id)
    ).first()
    return (row[0], row[1]) if row else None


def count_items(session: Session, gallery_id: uuid.UUID) -> int:
    query = (
        select(func.count()).select_from(GalleryItem).where(GalleryItem.gallery_id == gallery_id)
    )
    return session.scalar(query) or 0


def next_position(session: Session, gallery_id: uuid.UUID) -> int:
    query = select(func.max(GalleryItem.sort_order)).where(GalleryItem.gallery_id == gallery_id)
    return (session.scalar(query) or 0) + 1


def add_asset(session: Session, asset: MediaAsset, item: GalleryItem) -> None:
    session.add(asset)
    session.flush()
    session.add(item)
    session.flush()


def shared_assets(session: Session, gallery_id: uuid.UUID, ids: list[uuid.UUID]) -> set[uuid.UUID]:
    """Which of these files another album also holds. Those files are kept when this one goes."""
    query = select(GalleryItem.media_asset_id).where(
        GalleryItem.media_asset_id.in_(ids), GalleryItem.gallery_id != gallery_id
    )
    return set(session.scalars(query))


def delete_item(session: Session, item: GalleryItem, asset: MediaAsset) -> bool:
    """Remove the photo from its album. True when an older-style photo's file is used nowhere else
    and was removed. A photo from the image library is never deleted here: it goes back to the
    library (the caller notes when it was released)."""
    session.delete(item)
    session.flush()
    if asset.purpose is not None or shared_assets(session, item.gallery_id, [asset.id]):
        return False
    session.delete(asset)
    session.flush()
    return True


def delete_gallery(session: Session, gallery: Gallery, assets: list[MediaAsset]) -> None:
    """The album, its items, and the older-style photos given (library photos are kept)."""
    session.execute(delete(GalleryItem).where(GalleryItem.gallery_id == gallery.id))
    for asset in assets:
        session.delete(asset)
    session.delete(gallery)
    session.flush()
