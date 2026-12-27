"""Officers keeping the Gallery's albums and photos.

Every change is audited with ids and fixed words: never a title, a caption or a description.
Photos are public once their album is published, so what is stored has been rewritten (no location
or camera data) and each has a small copy for the grid.
"""

import logging
import uuid
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.images import clean_photo
from app.modules.auth.dependencies import CurrentUser
from app.modules.auth.service import record_audit
from app.modules.gallery import admin_repository as repository
from app.modules.gallery.admin_schemas import (
    MAX_ALBUM_PHOTOS,
    AdminGallery,
    AdminGalleryDetail,
    AdminGalleryPage,
    AdminPhoto,
    EventChoice,
    EventChoices,
    GalleryIn,
    GallerySaved,
    GalleryUpdateIn,
    PhotoSaved,
    PhotoUpdateIn,
)
from app.modules.gallery.models import Gallery, GalleryItem, GalleryStatus, MediaAsset
from app.storage import StorageUnavailable, SupabaseStorage

logger = logging.getLogger(__name__)

# The public bucket. A stored key is "<bucket>/<name>"; only keys in it are ever deleted.
BUCKET = "gallery-photos"

MANAGE_PERMISSION = "content.manage"
READ_PERMISSIONS = (MANAGE_PERMISSION, "view.all")
EVENT_CHOICES = 100
# A photo taken down is out of browsers' caches within a day.
PHOTO_CACHE_SECONDS = 86_400


class NotFound(Exception):  # noqa: N818
    pass


class Conflict(Exception):  # noqa: N818
    """Someone else changed it first, or it cannot be done now."""


class Full(Exception):  # noqa: N818
    """The album already holds the most photos it can."""


class NotReady(Exception):  # noqa: N818
    """An album needs a photo, and a description for every photo, to be published."""


class BadEvent(Exception):  # noqa: N818
    pass


class LastPhoto(Exception):  # noqa: N818
    """The last photo of a published album cannot be removed: the album would be empty."""


def _photo(asset: MediaAsset, item: GalleryItem) -> AdminPhoto:
    return AdminPhoto(
        id=asset.id,
        storage_key=asset.storage_key,
        thumb_key=asset.thumb_key,
        alt_text=asset.alt_text,
        caption=item.caption,
        width=asset.width,
        height=asset.height,
    )


def _audit(
    session: Session, user: CurrentUser, action: str, gallery_id: uuid.UUID, detail=None
) -> None:
    record_audit(
        session,
        actor_id=user.id,
        actor_kind="user",
        action=f"gallery.{action}",
        target_type="gallery",
        target_id=str(gallery_id),
        detail=detail,
    )


def list_albums(session: Session, status: str | None, limit: int, offset: int) -> AdminGalleryPage:
    rows, total = repository.page(session, status, limit, offset)
    return AdminGalleryPage(
        items=[
            AdminGallery(
                id=gallery.id,
                title=gallery.title,
                category=gallery.category,  # type: ignore[arg-type]
                status=gallery.status,  # type: ignore[arg-type]
                published_at=gallery.published_at,
                event_id=gallery.event_id,
                photo_count=count,
                cover=_photo(asset, GalleryItem(caption=None)) if asset else None,
            )
            for gallery, count, asset in rows
        ],
        total=total,
        limit=limit,
        offset=offset,
    )


def event_choices(session: Session) -> EventChoices:
    return EventChoices(
        items=[
            EventChoice(id=event.id, title=event.title, starts_at=event.starts_at)
            for event in repository.recent_events(session, EVENT_CHOICES)
        ]
    )


def read(session: Session, user: CurrentUser, gallery_id: uuid.UUID) -> AdminGalleryDetail:
    gallery = repository.get(session, gallery_id)
    if gallery is None:
        raise NotFound
    rows = repository.items(session, gallery_id)
    manage = MANAGE_PERMISSION in user.permissions
    draft = gallery.status == GalleryStatus.DRAFT
    return AdminGalleryDetail(
        id=gallery.id,
        title=gallery.title,
        category=gallery.category,  # type: ignore[arg-type]
        status=gallery.status,  # type: ignore[arg-type]
        published_at=gallery.published_at,
        event_id=gallery.event_id,
        version=gallery.updated_at,
        photos=[_photo(asset, item) for item, asset in rows],
        max_photos=MAX_ALBUM_PHOTOS,
        can_manage=manage,
        can_publish=manage and draft and bool(rows) and all(a.alt_text for _, a in rows),
        can_unpublish=manage and not draft,
        can_delete=manage and draft,
    )


def _checked_event(session: Session, event_id: uuid.UUID | None) -> None:
    if event_id is not None and not repository.event_exists(session, event_id):
        raise BadEvent


def create(session: Session, user: CurrentUser, data: GalleryIn) -> GallerySaved:
    _checked_event(session, data.event_id)
    gallery = Gallery(
        title=data.title,
        category=data.category,
        event_id=data.event_id,
        status=GalleryStatus.DRAFT,
        updated_at=datetime.now(UTC),
    )
    repository.add(session, gallery)
    saved = GallerySaved(id=gallery.id, version=gallery.updated_at)
    _audit(session, user, "create", gallery.id)
    session.commit()
    return saved


def _locked(session: Session, gallery_id: uuid.UUID, version: datetime) -> Gallery:
    gallery = repository.lock(session, gallery_id)
    if gallery is None:
        raise NotFound
    if gallery.updated_at != version:
        session.rollback()
        raise Conflict
    return gallery


def update(
    session: Session, user: CurrentUser, gallery_id: uuid.UUID, data: GalleryUpdateIn
) -> GallerySaved:
    gallery = _locked(session, gallery_id, data.version)
    _checked_event(session, data.event_id)
    fields = ("title", "category", "event_id")
    changed = [name for name in fields if getattr(gallery, name) != getattr(data, name)]
    if not changed:
        session.rollback()
        return GallerySaved(id=gallery_id, version=data.version)
    for name in fields:
        setattr(gallery, name, getattr(data, name))
    gallery.updated_at = datetime.now(UTC)
    saved = GallerySaved(id=gallery_id, version=gallery.updated_at)
    _audit(session, user, "update", gallery_id, {"fields": changed})
    session.commit()
    return saved


def publish(
    session: Session, user: CurrentUser, gallery_id: uuid.UUID, version: datetime
) -> GallerySaved:
    gallery = _locked(session, gallery_id, version)
    if gallery.status != GalleryStatus.DRAFT:
        session.rollback()
        raise Conflict
    rows = repository.items(session, gallery_id)
    if not rows or not all(asset.alt_text for _, asset in rows):
        session.rollback()
        raise NotReady
    now = datetime.now(UTC)
    gallery.status = GalleryStatus.PUBLISHED
    gallery.published_at = now
    gallery.updated_at = now
    saved = GallerySaved(id=gallery_id, version=now)
    _audit(session, user, "publish", gallery_id)
    session.commit()
    return saved


def unpublish(
    session: Session, user: CurrentUser, gallery_id: uuid.UUID, version: datetime
) -> GallerySaved:
    gallery = _locked(session, gallery_id, version)
    if gallery.status != GalleryStatus.PUBLISHED:
        session.rollback()
        raise Conflict
    gallery.status = GalleryStatus.DRAFT
    gallery.published_at = None
    gallery.updated_at = datetime.now(UTC)
    saved = GallerySaved(id=gallery_id, version=gallery.updated_at)
    _audit(session, user, "unpublish", gallery_id)
    session.commit()
    return saved


def _discard(storage: SupabaseStorage | None, *keys: str | None) -> None:
    """Delete files nothing uses any more. A failure leaves a stray file, nothing worse."""
    if storage is None:
        return
    for key in keys:
        if not key or not key.startswith(f"{BUCKET}/"):
            continue
        try:
            storage.delete(key)
        except StorageUnavailable:
            # The key is a random name, so it is safe to log and lets someone remove the file.
            logger.warning("Stored photo was not deleted: %s", key)


def delete(
    session: Session,
    storage: SupabaseStorage | None,
    user: CurrentUser,
    gallery_id: uuid.UUID,
    version: datetime,
) -> GallerySaved:
    gallery = _locked(session, gallery_id, version)
    if gallery.status != GalleryStatus.DRAFT:
        session.rollback()
        raise Conflict
    assets = [asset for _, asset in repository.items(session, gallery_id)]
    shared = repository.shared_assets(session, gallery_id, [asset.id for asset in assets])
    unused = [asset for asset in assets if asset.id not in shared]
    keys = [key for asset in unused for key in (asset.storage_key, asset.thumb_key)]
    repository.delete_gallery(session, gallery, unused)
    _audit(session, user, "delete", gallery_id, {"photos": len(assets)})
    session.commit()
    _discard(storage, *keys)
    return GallerySaved(id=gallery_id)


def add_photo(
    session: Session,
    storage: SupabaseStorage | None,
    user: CurrentUser,
    gallery_id: uuid.UUID,
    alt_text: str,
    caption: str | None,
    data: bytes,
) -> PhotoSaved:
    if storage is None:
        raise StorageUnavailable
    photo = clean_photo(data)
    # Checked before uploading so a refused photo sends nothing, and again, with the album
    # locked, afterwards. The album is not held while the files are on their way.
    if repository.get(session, gallery_id) is None:
        raise NotFound
    if repository.count_items(session, gallery_id) >= MAX_ALBUM_PHOTOS:
        raise Full
    session.commit()
    name = uuid.uuid4().hex
    key = f"{BUCKET}/{name}.{photo.full.extension}"
    thumb = f"{BUCKET}/{name}-t.{photo.thumbnail.extension}"
    storage.upload(key, photo.full.data, photo.full.content_type, PHOTO_CACHE_SECONDS)
    try:
        storage.upload(
            thumb, photo.thumbnail.data, photo.thumbnail.content_type, PHOTO_CACHE_SECONDS
        )
    except Exception:
        _discard(storage, key)
        raise
    try:
        gallery = repository.lock(session, gallery_id)
        if gallery is None:
            raise NotFound
        if repository.count_items(session, gallery_id) >= MAX_ALBUM_PHOTOS:
            raise Full
        asset = MediaAsset(
            id=uuid.uuid4(),
            storage_key=key,
            thumb_key=thumb,
            mime_type=photo.full.content_type,
            size_bytes=len(photo.full.data),
            alt_text=alt_text,
            width=photo.full.width,
            height=photo.full.height,
        )
        item = GalleryItem(
            gallery_id=gallery_id,
            media_asset_id=asset.id,
            caption=caption,
            sort_order=repository.next_position(session, gallery_id),
        )
        repository.add_asset(session, asset, item)
        gallery.updated_at = datetime.now(UTC)
        _audit(session, user, "photo.add", gallery_id, {"photo": str(asset.id)})
        count = repository.count_items(session, gallery_id)
        session.commit()
    except Exception:
        session.rollback()
        _discard(storage, key, thumb)
        raise
    return PhotoSaved(id=asset.id, photo_count=count)


def update_photo(
    session: Session,
    user: CurrentUser,
    gallery_id: uuid.UUID,
    asset_id: uuid.UUID,
    data: PhotoUpdateIn,
) -> AdminPhoto:
    gallery = repository.lock(session, gallery_id)
    if gallery is None:
        raise NotFound
    found = repository.item(session, gallery_id, asset_id)
    if found is None:
        session.rollback()
        raise NotFound
    item, asset = found
    changed = []
    if asset.alt_text != data.alt_text:
        changed.append("alt_text")
    if item.caption != data.caption:
        changed.append("caption")
    asset.alt_text = data.alt_text
    item.caption = data.caption
    if changed:
        gallery.updated_at = datetime.now(UTC)
        session.flush()
        _audit(
            session,
            user,
            "photo.update",
            gallery_id,
            {"photo": str(asset_id), "fields": changed},
        )
    result = _photo(asset, item)
    session.commit()
    return result


def move_photo(
    session: Session, user: CurrentUser, gallery_id: uuid.UUID, asset_id: uuid.UUID, direction: str
) -> None:
    gallery = repository.lock(session, gallery_id)
    if gallery is None:
        raise NotFound
    rows = [item for item, _ in repository.items(session, gallery_id)]
    ids = [item.media_asset_id for item in rows]
    if asset_id not in ids:
        session.rollback()
        raise NotFound
    index = ids.index(asset_id)
    other = index - 1 if direction == "up" else index + 1
    if not 0 <= other < len(rows):
        # Already first or last: the officer's page was out of date.
        session.rollback()
        raise Conflict
    rows[index], rows[other] = rows[other], rows[index]
    # Numbered afresh, so the order is always 1, 2, 3 with no repeats.
    for position, item in enumerate(rows, start=1):
        item.sort_order = position
    gallery.updated_at = datetime.now(UTC)
    session.flush()
    _audit(session, user, "photo.move", gallery_id, {"photo": str(asset_id), "to": direction})
    session.commit()


def remove_photo(
    session: Session,
    storage: SupabaseStorage | None,
    user: CurrentUser,
    gallery_id: uuid.UUID,
    asset_id: uuid.UUID,
) -> None:
    gallery = repository.lock(session, gallery_id)
    if gallery is None:
        raise NotFound
    found = repository.item(session, gallery_id, asset_id)
    if found is None:
        session.rollback()
        raise NotFound
    item, asset = found
    if (
        gallery.status == GalleryStatus.PUBLISHED
        and repository.count_items(session, gallery_id) <= 1
    ):
        session.rollback()
        raise LastPhoto
    keys = (asset.storage_key, asset.thumb_key)
    gone = repository.delete_item(session, item, asset)
    gallery.updated_at = datetime.now(UTC)
    _audit(session, user, "photo.remove", gallery_id, {"photo": str(asset_id)})
    session.commit()
    if gone:
        _discard(storage, *keys)
