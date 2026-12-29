"""Publishing a picture: copying its sizes to the public bucket, and taking them away again.

Only an owning module's publish workflow calls this (events today; sponsors and the gallery as they
move over). The master stays private; every other size gets a public copy under a new random name,
so a replaced picture has a new address and a long cache lifetime is safe. Nothing here decides
*when* a picture is published: a picture is public while at least one published record uses it.

The order keeps a failure harmless. Copies are made first and only written into the database in
the same transaction as the owner's change; if that fails the copies are removed. Taking copies
away clears the database first and removes the files after, so no row names a file that is gone.
Both are audited with ids and counts only.
"""

import logging
import uuid
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.auth.dependencies import CurrentUser
from app.modules.auth.service import record_audit
from app.modules.events.models import PUBLIC_STATUSES, Event
from app.modules.gallery.models import Gallery, GalleryItem, GalleryStatus, MediaAsset
from app.modules.media import repository
from app.modules.media.models import MediaVariant
from app.modules.media.schemas import PublicPicture, PublicPictureSize
from app.modules.sponsors.models import Sponsor
from app.storage import StorageUnavailable, SupabaseStorage

logger = logging.getLogger(__name__)

PUBLIC_BUCKET = "media-public"
MIME = "image/webp"


class NeedsDescription(Exception):  # noqa: N818
    """A public picture must carry a description, or be marked as decoration."""


class Changed(Exception):  # noqa: N818
    """The picture's public copies changed (or it was removed) while a change was being made."""


@dataclass
class Copy:
    variant_id: uuid.UUID
    key: str


def has_description(asset: MediaAsset) -> bool:
    return asset.decorative or bool(asset.alt_text)


def _remove(storage: SupabaseStorage | None, keys: list[str]) -> list[str]:
    """Delete public files; returns the keys that could not be deleted. A file left behind has a
    random name and is logged, so it can be removed by hand."""
    failed: list[str] = []
    for key in keys:
        if storage is None or not key.startswith(f"{PUBLIC_BUCKET}/"):
            logger.warning("Could not remove a public file (no storage): %s", key)
            failed.append(key)
            continue
        try:
            storage.delete(key)
        except StorageUnavailable:
            logger.warning("Could not remove a public file: %s", key)
            failed.append(key)
    return failed


def discard(storage: SupabaseStorage | None, copies: list[Copy] | list[str]) -> bool:
    """Remove files made but never recorded. True when every one was removed."""
    return not _remove(storage, [c.key if isinstance(c, Copy) else c for c in copies])


def copy_to_public(
    session: Session,
    storage: SupabaseStorage | None,
    asset_id: uuid.UUID,
    *,
    max_age: int | None = None,
) -> list[Copy]:
    """Copy every size that has no public copy yet. Nothing is recorded; the caller does that in
    its own transaction (record), or removes the copies (discard) if its change fails. The database
    is not held while the files travel."""
    if storage is None:
        raise StorageUnavailable
    todo = [
        (size.id, size.private_key)
        for size in repository.variants(session, asset_id)
        if size.public_key is None
    ]
    session.commit()
    made: list[Copy] = []
    try:
        for variant_id, private_key in todo:
            key = f"{PUBLIC_BUCKET}/{uuid.uuid4().hex}.webp"
            data = storage.download(private_key)
            if max_age is None:
                storage.upload(key, data, MIME)
            else:
                # Photos of people are cached for less, so a photo that is taken down stops
                # being served within the time given.
                storage.upload(key, data, MIME, max_age)
            made.append(Copy(variant_id, key))
    except Exception:
        discard(storage, made)
        raise
    return made


def record(
    session: Session,
    user: CurrentUser,
    asset_id: uuid.UUID,
    copies: list[Copy],
    *,
    describe: bool = True,
) -> list[str]:
    """Write the copies into the picture's sizes (the caller commits) and return the copies that
    are not needed. The picture is locked first (after the record that uses it, before its sizes,
    the same order everywhere), so a withdrawal cannot slip in between: if a size has no public
    copy and none was made for it, or the picture lost its description, nothing is recorded."""
    asset = repository.get(session, asset_id, lock=True)
    if asset is None:
        raise Changed
    # Events need a description (a photo has no name to fall back on); sponsor logos use the name.
    if describe and not has_description(asset):
        raise NeedsDescription
    made = {copy.variant_id: copy for copy in copies}
    surplus: list[str] = []
    recorded = 0
    sizes = session.scalars(
        select(MediaVariant)
        .where(MediaVariant.asset_id == asset_id)
        .order_by(MediaVariant.width)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    for size in sizes:
        copy = made.pop(size.id, None)
        if size.public_key is None:
            if copy is None:
                raise Changed
            size.public_key = copy.key
            recorded += 1
        elif copy is not None:
            surplus.append(copy.key)
    surplus.extend(copy.key for copy in made.values())
    if recorded:
        _audit(session, user, "publish", asset_id, {"copies": recorded})
    return surplus


def _audit(session, user: CurrentUser | None, action: str, asset_id: uuid.UUID, detail) -> None:
    record_audit(
        session,
        actor_id=user.id if user else None,
        actor_kind="user" if user else "cli",
        action=f"media.{action}",
        target_type="media_asset",
        target_id=str(asset_id),
        detail=detail,
    )


def event_published(session: Session, asset_id: uuid.UUID) -> bool:
    """Whether a published event uses this picture (its description is then required)."""
    return (
        session.scalar(
            select(Event.id)
            .where(Event.image_asset_id == asset_id, Event.status.in_(PUBLIC_STATUSES))
            .limit(1)
        )
        is not None
    )


def sponsor_published(session: Session, asset_id: uuid.UUID) -> bool:
    """Whether a published sponsor uses this logo, whether or not today is inside its dates (the
    dates only decide whether Home lists it)."""
    return (
        session.scalar(
            select(Sponsor.id)
            .where(Sponsor.logo_asset_id == asset_id, Sponsor.is_published)
            .limit(1)
        )
        is not None
    )


def gallery_published(session: Session, asset_id: uuid.UUID) -> bool:
    """Whether a published album holds this photo."""
    return (
        session.scalar(
            select(GalleryItem.gallery_id)
            .join(Gallery, Gallery.id == GalleryItem.gallery_id)
            .where(
                GalleryItem.media_asset_id == asset_id, Gallery.status == GalleryStatus.PUBLISHED
            )
            .limit(1)
        )
        is not None
    )


def is_published(session: Session, asset_id: uuid.UUID) -> bool:
    """Whether a published record uses this picture. Each owner that goes public adds its test."""
    return (
        event_published(session, asset_id)
        or sponsor_published(session, asset_id)
        or gallery_published(session, asset_id)
    )


def has_public_copies(session: Session, asset_id: uuid.UUID) -> bool:
    return any(size.public_key for size in repository.variants(session, asset_id))


def with_public_copies(session: Session, asset_ids: list[uuid.UUID]) -> list[uuid.UUID]:
    """Which of these pictures have a public copy of any size (one query)."""
    if not asset_ids:
        return []
    found = set(
        session.scalars(
            select(MediaVariant.asset_id).where(
                MediaVariant.asset_id.in_(asset_ids), MediaVariant.public_key.is_not(None)
            )
        )
    )
    return [asset_id for asset_id in asset_ids if asset_id in found]


def fully_public(session: Session, asset_id: uuid.UUID) -> bool:
    """Every size of the picture has a public copy."""
    sizes = repository.variants(session, asset_id)
    return bool(sizes) and all(size.public_key for size in sizes)


def require_public(session: Session, asset_ids: list[uuid.UUID]) -> None:
    """Lock these pictures (in a fixed order, after the record that uses them) and check that every
    size has a public copy; Changed if one was withdrawn or removed meanwhile."""
    for asset_id in sorted(asset_ids, key=str):
        if repository.get(session, asset_id, lock=True) is None:
            raise Changed
        sizes = session.scalars(
            select(MediaVariant)
            .where(MediaVariant.asset_id == asset_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        ).all()
        if not sizes or not all(size.public_key for size in sizes):
            raise Changed


def withdraw(
    session: Session, storage: SupabaseStorage | None, user: CurrentUser | None, asset_id: uuid.UUID
) -> bool:
    """Take the public copies away, unless a published record still uses the picture. The picture
    is locked first, so a record publishing it at the same moment is not missed. Commits. The names
    of the files are written to the audit entry (random names, no personal data), so a file that
    could not be deleted, or one cached elsewhere, can be found. Returns False if a file is left."""
    asset = repository.get(session, asset_id, lock=True)
    if asset is None or is_published(session, asset_id):
        session.rollback()
        return True
    # Read again under the lock, so keys another session just changed are not taken from a stale
    # copy.
    rows = session.scalars(
        select(MediaVariant)
        .where(MediaVariant.asset_id == asset_id)
        .order_by(MediaVariant.width)
        .execution_options(populate_existing=True)
    )
    sizes = [size for size in rows if size.public_key]
    keys = [size.public_key for size in sizes]
    for size in sizes:
        size.public_key = None
    if sizes:
        _audit(session, user, "unpublish", asset_id, {"copies": len(sizes), "files": keys})
    session.commit()
    failed = _remove(storage, keys)
    if failed:
        _audit(session, user, "unpublish_incomplete", asset_id, {"files": failed})
        session.commit()
    return not failed


def still_public(session: Session) -> list[uuid.UUID]:
    """Pictures that have public copies although no published record uses them: an unpublish that
    was interrupted. The clean-up command takes these copies away."""
    candidates = session.scalars(
        select(MediaVariant.asset_id).where(MediaVariant.public_key.is_not(None)).distinct()
    ).all()
    return [asset_id for asset_id in candidates if not is_published(session, asset_id)]


def public_pictures(session: Session, asset_ids: set[uuid.UUID]) -> dict[uuid.UUID, PublicPicture]:
    """What visitors may see for these pictures: only sizes that have a public copy."""
    if not asset_ids:
        return {}
    assets = session.scalars(
        select(MediaAsset).where(MediaAsset.id.in_(asset_ids), MediaAsset.status == "ready")
    ).all()
    sizes = repository.variants_for(session, [asset.id for asset in assets])
    found: dict[uuid.UUID, PublicPicture] = {}
    for asset in assets:
        public = [
            PublicPictureSize(path=size.public_key, width=size.width, height=size.height)
            for size in sizes[asset.id]
            if size.public_key
        ]
        if public:
            found[asset.id] = PublicPicture(
                alt_text=None if asset.decorative else asset.alt_text,
                decorative=asset.decorative,
                width=asset.width,
                height=asset.height,
                focal_x=0.5 if asset.focal_x is None else asset.focal_x,
                focal_y=0.5 if asset.focal_y is None else asset.focal_y,
                sizes=public,
            )
    return found
