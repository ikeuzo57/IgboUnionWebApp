"""Officers keeping the Gallery's albums and photos.

Every change is audited with ids and fixed words: never a title, a caption or a description.
Photos are public once their album is published, so what is stored has been rewritten (no location
or camera data) and each has a small copy for the grid.
"""

import logging
import uuid
from datetime import UTC, datetime

from sqlalchemy.orm import Session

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
    StepResult,
)
from app.modules.gallery.models import Gallery, GalleryItem, GalleryStatus, MediaAsset
from app.modules.media import publication
from app.modules.media import repository as media_repository
from app.modules.media import service as media_service
from app.storage import StorageUnavailable, SupabaseStorage

logger = logging.getLogger(__name__)

# The public bucket. A stored key is "<bucket>/<name>"; only keys in it are ever deleted.
BUCKET = "gallery-photos"

MANAGE_PERMISSION = "content.manage"
READ_PERMISSIONS = (MANAGE_PERMISSION, "view.all")
EVENT_CHOICES = 100
# How many photos one publish or take-down call handles: four files each, and the site waits
# a limited time for the answer.
PUBLISH_BATCH = 3
WITHDRAW_BATCH = 8
# A photo taken down is out of browsers' caches within a day.
PHOTO_CACHE_SECONDS = 86_400


class NotFound(Exception):  # noqa: N818
    pass


class Conflict(Exception):  # noqa: N818
    """Someone else changed it first, or it cannot be done now."""


class Full(Exception):  # noqa: N818
    """The album already holds the most photos it can."""


class NotReady(Exception):  # noqa: N818
    """An album needs at least one photo to be published."""


class NotAccepted(Exception):  # noqa: N818
    """What was sent cannot be used (a description for a photo marked as decoration)."""


class BadEvent(Exception):  # noqa: N818
    pass


class LastPhoto(Exception):  # noqa: N818
    """The last photo of a published album cannot be removed: the album would be empty."""


def _photo(asset: MediaAsset, item: GalleryItem, picture=None) -> AdminPhoto:
    library = asset.purpose is not None
    return AdminPhoto(
        id=asset.id,
        storage_key=None if library else asset.storage_key,
        thumb_key=None if library else asset.thumb_key,
        alt_text=asset.alt_text,
        caption=item.caption,
        width=asset.width,
        height=asset.height,
        picture=picture,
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


def list_albums(
    session: Session, user: CurrentUser, status: str | None, limit: int, offset: int
) -> AdminGalleryPage:
    rows, total = repository.page(session, status, limit, offset)
    pictures = media_service.manifests(session, user, [asset for _, _, asset in rows if asset])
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
                cover=(
                    _photo(asset, GalleryItem(caption=None), pictures.get(asset.id))
                    if asset
                    else None
                ),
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
    pictures = media_service.manifests(session, user, [asset for _, asset in rows])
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
        photos=[_photo(asset, item, pictures.get(asset.id)) for item, asset in rows],
        max_photos=MAX_ALBUM_PHOTOS,
        can_manage=manage,
        can_publish=manage and draft and bool(rows),
        can_unpublish=manage and not draft,
        can_delete=manage and draft,
        public_copies_left=len(_leftover(session, _library_ids(rows))) if draft else 0,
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


def _leftover(session: Session, ids: list[uuid.UUID]) -> list[uuid.UUID]:
    """Library photos that still have public copies although no published record uses them."""
    return [
        asset_id
        for asset_id in publication.with_public_copies(session, ids)
        if not publication.is_published(session, asset_id)
    ]


def _library_ids(rows) -> list[uuid.UUID]:
    """The photos that come from the image library (older photos are already public files)."""
    return [asset.id for _, asset in rows if asset.purpose is not None]


def publish(
    session: Session,
    storage: SupabaseStorage | None,
    user: CurrentUser,
    gallery_id: uuid.UUID,
    version: datetime,
) -> StepResult:
    """Publish an album a few photos at a time. Each call copies the public sizes of the next few
    library photos; the call that finds every photo copied makes the album public. Until then the
    album stays a draft, so nothing is half public, and a call after a break carries on."""
    gallery = repository.get(session, gallery_id)
    if gallery is None:
        raise NotFound
    if gallery.updated_at != version or gallery.status != GalleryStatus.DRAFT:
        raise Conflict
    rows = repository.items(session, gallery_id)
    if not rows:
        raise NotReady
    ids = _library_ids(rows)
    todo = [asset_id for asset_id in ids if not publication.fully_public(session, asset_id)]
    batch = todo[:PUBLISH_BATCH]
    if batch:
        session.commit()
        made: dict[uuid.UUID, list[publication.Copy]] = {}
        try:
            for asset_id in batch:
                made[asset_id] = publication.copy_to_public(
                    session, storage, asset_id, max_age=PHOTO_CACHE_SECONDS
                )
        except Exception:
            for copies in made.values():
                publication.discard(storage, copies)
            raise
        surplus: list[str] = []
        try:
            # In a fixed order, so two albums sharing photos cannot wait on each other.
            for asset_id in sorted(batch, key=str):
                surplus += publication.record(
                    session, user, asset_id, made[asset_id], describe=False
                )
            session.commit()
        except publication.Changed:
            session.rollback()
            _discard_copies(storage, made)
            raise Conflict from None
        except Exception:
            session.rollback()
            _discard_copies(storage, made)
            raise
        publication.discard(storage, surplus)
        if len(todo) > len(batch):
            return StepResult(
                done=False, remaining=len(todo) - len(batch), total=len(ids), version=version
            )
    try:
        gallery = _locked(session, gallery_id, version)
        if gallery.status != GalleryStatus.DRAFT:
            session.rollback()
            raise Conflict
        publication.require_public(session, ids)
        now = datetime.now(UTC)
        gallery.status = GalleryStatus.PUBLISHED
        gallery.published_at = now
        gallery.updated_at = now
        _audit(session, user, "publish", gallery_id, {"photos": len(rows)})
        session.commit()
    except publication.Changed:
        session.rollback()
        raise Conflict from None
    return StepResult(done=True, remaining=0, total=len(ids), version=now)


def _discard_copies(storage, made: dict) -> None:
    for copies in made.values():
        publication.discard(storage, copies)


def unpublish(
    session: Session,
    storage: SupabaseStorage | None,
    user: CurrentUser,
    gallery_id: uuid.UUID,
    version: datetime,
) -> StepResult:
    """Take the album off the public site at once, then start removing its photos' public copies
    (a few at a time; withdraw carries on until none are left)."""
    gallery = _locked(session, gallery_id, version)
    if gallery.status != GalleryStatus.PUBLISHED:
        session.rollback()
        raise Conflict
    gallery.status = GalleryStatus.DRAFT
    gallery.published_at = None
    gallery.updated_at = datetime.now(UTC)
    saved_version = gallery.updated_at
    _audit(session, user, "unpublish", gallery_id)
    session.commit()
    result = withdraw(session, storage, user, gallery_id)
    result.version = saved_version
    return result


def withdraw(
    session: Session, storage: SupabaseStorage | None, user: CurrentUser, gallery_id: uuid.UUID
) -> StepResult:
    """Remove the public copies of a draft album's library photos, a few photos per call, except
    photos a published album still holds. Safe to repeat."""
    gallery = repository.get(session, gallery_id)
    if gallery is None:
        raise NotFound
    if gallery.status != GalleryStatus.DRAFT:
        raise Conflict
    ids = _library_ids(repository.items(session, gallery_id))
    left = _leftover(session, ids)
    if left and storage is None:
        # Without storage nothing could be removed: say so rather than forgetting the files.
        raise StorageUnavailable
    kept = 0
    for asset_id in left[:WITHDRAW_BATCH]:
        if not publication.withdraw(session, storage, user, asset_id):
            kept += 1
    remaining = max(0, len(left) - WITHDRAW_BATCH)
    session.commit()
    return StepResult(done=remaining == 0, remaining=remaining, total=len(ids), files_left=kept)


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
    rows = repository.items(session, gallery_id)
    # Older photos no other album holds are deleted with the album; photos from the image library
    # go back to the library (clean-up removes them after 30 days if nothing uses them).
    old = [asset for _, asset in rows if asset.purpose is None]
    library = _library_ids(rows)
    shared = repository.shared_assets(session, gallery_id, [asset.id for asset in old])
    unused = [asset for asset in old if asset.id not in shared]
    keys = [key for asset in unused for key in (asset.storage_key, asset.thumb_key)]
    for asset_id in library:
        _release(session, asset_id)
    repository.delete_gallery(session, gallery, unused)
    _audit(session, user, "delete", gallery_id, {"photos": len(rows)})
    session.commit()
    _discard(storage, *keys)
    for asset_id in publication.with_public_copies(session, library):
        publication.withdraw(session, storage, user, asset_id)
    return GallerySaved(id=gallery_id)


def _release(session: Session, asset_id: uuid.UUID) -> None:
    """Note when a library photo stopped being used here; clean-up counts 30 days from then."""
    asset = media_repository.get(session, asset_id)
    if asset is not None:
        asset.released_at = datetime.now(UTC)


def add_photo(
    session: Session,
    storage: SupabaseStorage | None,
    user: CurrentUser,
    gallery_id: uuid.UUID,
    asset_id: uuid.UUID,
    caption: str | None,
) -> PhotoSaved:
    """Put a photo from the image library into the album. In a published album its public sizes are
    made first and recorded with the photo (a photo is never public without its sizes)."""
    gallery = repository.get(session, gallery_id)
    if gallery is None:
        raise NotFound
    if repository.count_items(session, gallery_id) >= MAX_ALBUM_PHOTOS:
        raise Full
    try:
        media_service.attachable(session, user, asset_id, "gallery")
    except media_service.NotFound:
        raise NotFound from None
    if repository.item(session, gallery_id, asset_id) is not None:
        raise Conflict
    public = gallery.status == GalleryStatus.PUBLISHED
    # Ends the read, so the album is not held while files are copied.
    session.commit()
    copies = (
        publication.copy_to_public(session, storage, asset_id, max_age=PHOTO_CACHE_SECONDS)
        if public
        else []
    )
    try:
        gallery = repository.lock(session, gallery_id)
        if gallery is None:
            raise NotFound
        if (gallery.status == GalleryStatus.PUBLISHED) != public:
            # Published or taken down while the copies were made.
            session.rollback()
            raise Conflict
        if repository.count_items(session, gallery_id) >= MAX_ALBUM_PHOTOS:
            raise Full
        if repository.item(session, gallery_id, asset_id) is not None:
            # Added by someone else (or a second tap) while the copies were made.
            session.rollback()
            raise Conflict
        if media_repository.get(session, asset_id, lock=True) is None:
            session.rollback()
            raise NotFound
        surplus = (
            publication.record(session, user, asset_id, copies, describe=False) if public else []
        )
        session.add(
            GalleryItem(
                gallery_id=gallery_id,
                media_asset_id=asset_id,
                caption=caption,
                sort_order=repository.next_position(session, gallery_id),
            )
        )
        session.flush()
        gallery.updated_at = datetime.now(UTC)
        _audit(session, user, "photo.add", gallery_id, {"photo": str(asset_id)})
        count = repository.count_items(session, gallery_id)
        session.commit()
    except publication.Changed:
        session.rollback()
        publication.discard(storage, copies)
        raise Conflict from None
    except Exception:
        session.rollback()
        publication.discard(storage, copies)
        raise
    publication.discard(storage, surplus)
    return PhotoSaved(id=asset_id, photo_count=count)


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
    # The photo is shared with the library (and maybe other albums): lock it, so marking it as
    # decoration on the Images page at the same moment cannot cross this edit.
    locked = media_repository.get(session, asset_id, lock=True)
    if locked is None:
        session.rollback()
        raise NotFound
    asset = locked
    if asset.decorative and data.alt_text:
        # A photo marked as decoration has no description (the database says the same).
        session.rollback()
        raise NotAccepted
    changed = []
    if asset.alt_text != data.alt_text:
        changed.append("alt_text")
    if item.caption != data.caption:
        changed.append("caption")
    asset.alt_text = data.alt_text
    item.caption = data.caption
    if changed:
        gallery.updated_at = datetime.now(UTC)
        if "alt_text" in changed:
            asset.updated_at = gallery.updated_at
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
    library = asset.purpose is not None
    keys = (asset.storage_key, asset.thumb_key)
    gone = repository.delete_item(session, item, asset)
    if library:
        _release(session, asset_id)
    gallery.updated_at = datetime.now(UTC)
    _audit(session, user, "photo.remove", gallery_id, {"photo": str(asset_id)})
    session.commit()
    if gone:
        _discard(storage, *keys)
    if library:
        publication.withdraw(session, storage, user, asset_id)
