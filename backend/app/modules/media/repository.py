import uuid
from datetime import datetime

from sqlalchemy import delete, exists, func, select
from sqlalchemy.orm import Session

from app.db import Base
from app.modules.gallery.models import MediaAsset
from app.modules.media.models import MediaUploadKey, MediaVariant
from app.modules.members.models import Member

# Tables that belong to the image module itself: they do not "use" a picture.
OWN_TABLES = {"media_variants", "media_upload_keys"}


def get(session: Session, asset_id: uuid.UUID, *, lock: bool = False) -> MediaAsset | None:
    return session.get(MediaAsset, asset_id, with_for_update=lock, populate_existing=lock)


def list_ready(
    session: Session, purpose: str | None, limit: int, offset: int, *, avatars: bool
) -> tuple[int, list[MediaAsset]]:
    """The image module's finished pictures, newest first. Pictures made before the module (no
    purpose) and ones still being made are not listed."""
    where = [MediaAsset.purpose.is_not(None), MediaAsset.status == "ready"]
    if purpose is not None:
        where.append(MediaAsset.purpose == purpose)
    if not avatars:
        # Members' own photos are listed only for those who may see the members themselves.
        where.append(MediaAsset.purpose != "avatar")
    total = session.scalar(select(func.count()).select_from(MediaAsset).where(*where)) or 0
    rows = session.scalars(
        select(MediaAsset)
        .where(*where)
        .order_by(MediaAsset.created_at.desc(), MediaAsset.id)
        .limit(limit)
        .offset(offset)
    )
    return total, list(rows)


def variants_for(
    session: Session, asset_ids: list[uuid.UUID]
) -> dict[uuid.UUID, list[MediaVariant]]:
    """The sizes of several pictures in one query, smallest first."""
    found: dict[uuid.UUID, list[MediaVariant]] = {asset_id: [] for asset_id in asset_ids}
    if asset_ids:
        for row in session.scalars(
            select(MediaVariant)
            .where(MediaVariant.asset_id.in_(asset_ids))
            .order_by(MediaVariant.width)
        ):
            found[row.asset_id].append(row)
    return found


def variants(session: Session, asset_id: uuid.UUID) -> list[MediaVariant]:
    return list(
        session.scalars(
            select(MediaVariant)
            .where(MediaVariant.asset_id == asset_id)
            .order_by(MediaVariant.width)
        )
    )


def variant(session: Session, asset_id: uuid.UUID, variant_id: uuid.UUID) -> MediaVariant | None:
    return session.scalar(
        select(MediaVariant).where(MediaVariant.id == variant_id, MediaVariant.asset_id == asset_id)
    )


def member(session: Session, member_id: uuid.UUID) -> Member | None:
    return session.get(Member, member_id)


def member_for_user(session: Session, user_id: uuid.UUID) -> Member | None:
    return session.scalar(select(Member).where(Member.auth_user_id == user_id))


def upload_key(
    session: Session, actor_id: uuid.UUID, operation: str, key: str
) -> MediaUploadKey | None:
    return session.get(MediaUploadKey, (actor_id, operation, key))


def add_pending(session: Session, asset: MediaAsset, key: MediaUploadKey) -> None:
    """Reserve the retry key and the picture together; the unique key stops a second upload."""
    session.add(asset)
    session.flush()
    session.add(key)
    session.flush()


def add_variants(session: Session, rows: list[MediaVariant]) -> None:
    session.add_all(rows)
    session.flush()


def delete_asset(session: Session, asset_id: uuid.UUID) -> None:
    """The picture, its sizes and its retry keys (they go with it)."""
    session.execute(delete(MediaAsset).where(MediaAsset.id == asset_id))


def _referencing_columns() -> list:
    """Every column in the database that points at a picture, other than the image module's own.

    Found from the table definitions, so a feature that starts using pictures is counted without
    anyone remembering to list it here.
    """
    columns = []
    for table in Base.metadata.sorted_tables:
        if table.name in OWN_TABLES:
            continue
        for key in table.foreign_keys:
            if key.column.table.name == "media_assets":
                columns.append(key.parent)
    return columns


def is_used(session: Session, asset_id: uuid.UUID) -> bool:
    for column in _referencing_columns():
        if session.scalar(select(exists().where(column == asset_id))):
            return True
    return False


def stale_unfinished(session: Session, before: datetime) -> list[MediaAsset]:
    """Uploads that never finished: still pending, or failed, and older than this."""
    return list(
        session.scalars(
            select(MediaAsset)
            .where(
                MediaAsset.purpose.is_not(None),
                MediaAsset.status.in_(("pending", "failed")),
                MediaAsset.created_at < before,
            )
            .order_by(MediaAsset.created_at)
        )
    )


def unused_since(session: Session, before: datetime) -> list[MediaAsset]:
    """Finished pictures nothing uses, last used or uploaded before this."""
    candidates = session.scalars(
        select(MediaAsset)
        .where(
            MediaAsset.purpose.is_not(None),
            MediaAsset.status.in_(("ready", "archived")),
            func.coalesce(MediaAsset.released_at, MediaAsset.created_at) < before,
        )
        .order_by(MediaAsset.created_at)
    )
    return [asset for asset in candidates if not is_used(session, asset.id)]


def forget_old_keys(session: Session, before: datetime) -> int:
    result = session.execute(delete(MediaUploadKey).where(MediaUploadKey.created_at < before))
    return result.rowcount


def uploads_since(session: Session, user_id: uuid.UUID, since: datetime) -> int:
    return (
        session.scalar(
            select(func.count())
            .select_from(MediaAsset)
            .where(MediaAsset.uploaded_by == user_id, MediaAsset.created_at >= since)
        )
        or 0
    )


def avatar_count(session: Session, member_id: uuid.UUID) -> int:
    return (
        session.scalar(
            select(func.count())
            .select_from(MediaAsset)
            .where(
                MediaAsset.owner_member_id == member_id,
                MediaAsset.purpose == "avatar",
                MediaAsset.status.in_(("pending", "ready")),
            )
        )
        or 0
    )
