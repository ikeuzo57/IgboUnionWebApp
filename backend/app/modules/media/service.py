"""The image module: upload, read, edit and remove pictures, all kept private.

An upload reserves its retry key first, so a repeated tap or a second tab can never make two
copies; it is then checked, processed (one at a time), stored and recorded. If anything fails, the
files already written and the reserved rows are removed, so nothing half-made stays usable.
Nothing here publishes a picture or attaches it to a page: that belongs to the owning module.

Every action is audited in the same transaction with ids and fixed words only: descriptions
(alt text) live in the picture's own row.
"""

import hashlib
import logging
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.modules.auth.dependencies import CurrentUser
from app.modules.auth.service import record_audit
from app.modules.gallery.models import MediaAsset
from app.modules.media import processing, publication, repository
from app.modules.media.models import MediaUploadKey, MediaVariant
from app.modules.media.schemas import (
    MediaImage,
    MediaImagePage,
    MediaImageUpdate,
    MediaVariantOut,
)
from app.storage import StorageUnavailable, SupabaseStorage

logger = logging.getLogger(__name__)

BUCKET = "media-staging"
MIME = "image/webp"
OPERATION = "upload"
MANAGE_PERMISSION = "content.manage"
READ_PERMISSIONS = frozenset({"content.manage", "view.all"})
AVATAR_LIST_PERMISSIONS = frozenset({"members.read", "view.all"})
# How much one person may upload: a member only ever needs their own photo, an officer may load a
# whole album. The limits keep one person from using up the processor or the storage.
MEMBER_UPLOADS_PER_HOUR = 5
OFFICER_UPLOADS_PER_HOUR = 300
MAX_AVATARS_PER_MEMBER = 5
MANIFEST_PATH = "/api/v1/media/images/{asset}/variants/{variant}"


class NotFound(Exception):  # noqa: N818
    pass


class Forbidden(Exception):  # noqa: N818
    pass


class Conflict(Exception):  # noqa: N818
    """A retry that does not match the first request, or one still being worked on, or in use."""


class NotAccepted(Exception):  # noqa: N818
    pass


class TooMany(Exception):  # noqa: N818
    """This person has uploaded as much as is allowed for now."""

    retry_after = 600


@dataclass(frozen=True)
class Limits:
    max_bytes: int
    gate: processing.Gate


@dataclass(frozen=True)
class UploadParams:
    purpose: str
    alt_text: str | None
    decorative: bool
    focal_x: float | None
    focal_y: float | None
    member_id: uuid.UUID | None


def now() -> datetime:
    return datetime.now(UTC)


def _audit(session: Session, user: CurrentUser | None, action: str, asset_id: uuid.UUID, detail):
    record_audit(
        session,
        actor_id=user.id if user else None,
        actor_kind="user" if user else "cli",
        action=f"media.{action}",
        target_type="media_asset",
        target_id=str(asset_id),
        detail=detail,
    )


# --- who may do what ----------------------------------------------------------------------------


def _mfa_ok(user: CurrentUser) -> bool:
    # Officers need the second factor; a member holds no permission and does not.
    return user.mfa_verified or not user.mfa_required


def _is_owner(session: Session, user: CurrentUser, asset: MediaAsset) -> bool:
    if asset.owner_member_id is None:
        return False
    member = repository.member_for_user(session, user.id)
    return member is not None and member.id == asset.owner_member_id


# Having uploaded a picture gives no right to it: what a person may do depends on what they hold
# now, so an officer who loses their office loses their access to members' photos too.
def _can_read(session: Session, user: CurrentUser, asset: MediaAsset) -> bool:
    if not _mfa_ok(user):
        return False
    return bool(READ_PERMISSIONS & user.permissions) or _is_owner(session, user, asset)


def _can_change(session: Session, user: CurrentUser, asset: MediaAsset) -> bool:
    if not _mfa_ok(user):
        return False
    return MANAGE_PERMISSION in user.permissions or _is_owner(session, user, asset)


def may_upload(session: Session, user: CurrentUser, purpose: str) -> bool:
    """A quick check, made before the photo itself is read, of whether this person could upload."""
    if not _mfa_ok(user):
        return False
    if MANAGE_PERMISSION in user.permissions:
        return True
    return purpose == "avatar" and repository.member_for_user(session, user.id) is not None


def _owner_for_upload(
    session: Session, user: CurrentUser, params: UploadParams
) -> uuid.UUID | None:
    """Who the picture is about (for an avatar), after checking that this person may upload it."""
    if not _mfa_ok(user):
        raise Forbidden
    manager = MANAGE_PERMISSION in user.permissions
    if params.purpose != "avatar":
        if params.member_id is not None:
            raise NotAccepted
        if not manager:
            raise Forbidden
        return None
    if manager:
        if params.member_id is None:
            raise NotAccepted
        member = repository.member(session, params.member_id)
        if member is None:
            raise NotFound
        return member.id
    own = repository.member_for_user(session, user.id)
    if own is None or params.member_id not in (None, own.id):
        raise Forbidden
    return own.id


def _visible(session: Session, user: CurrentUser, asset_id: uuid.UUID, lock: bool = False):
    """The picture, if this person may see it. Others get "not found", so it does not leak."""
    asset = repository.get(session, asset_id, lock=lock)
    # A picture made before the image module has no purpose, and is not this module's to show.
    if asset is None or asset.purpose is None or not _can_read(session, user, asset):
        raise NotFound
    return asset


# --- the manifest -------------------------------------------------------------------------------


def _manifest(
    session: Session,
    user: CurrentUser,
    asset: MediaAsset,
    *,
    sizes: list[MediaVariant] | None = None,
    can_change: bool | None = None,
) -> MediaImage:
    if sizes is None:
        sizes = repository.variants(session, asset.id) if asset.status == "ready" else []
    return MediaImage(
        id=asset.id,
        purpose=asset.purpose,
        status=asset.status,
        width=asset.width,
        height=asset.height,
        mime_type=asset.mime_type,
        size_bytes=asset.size_bytes,
        alt_text=asset.alt_text,
        decorative=asset.decorative,
        focal_x=0.5 if asset.focal_x is None else asset.focal_x,
        focal_y=0.5 if asset.focal_y is None else asset.focal_y,
        owner_member_id=asset.owner_member_id,
        created_at=asset.created_at,
        variants=[
            MediaVariantOut(
                id=row.id,
                format=row.format,
                width=row.width,
                height=row.height,
                bytes=row.bytes,
                path=MANIFEST_PATH.format(asset=asset.id, variant=row.id),
            )
            for row in sizes
        ],
        can_change=_can_change(session, user, asset) if can_change is None else can_change,
    )


def attachable(
    session: Session, user: CurrentUser, asset_id: uuid.UUID, purpose: str
) -> MediaAsset:
    """A finished picture of the right kind that this person may see, for an owning module to use.
    Anything else is "not found", so a picture's existence is not revealed."""
    asset = _visible(session, user, asset_id)
    if asset.purpose != purpose or asset.status != "ready":
        raise NotFound
    return asset


def manifests(
    session: Session, user: CurrentUser, assets: list[MediaAsset]
) -> dict[uuid.UUID, MediaImage]:
    """The manifests of several finished pictures an owning module shows to an officer who may
    read them (one query for all the sizes). Pictures this person may not read are left out."""
    readable = [a for a in assets if a.purpose is not None and a.status == "ready"]
    readable = [a for a in readable if _can_read(session, user, a)]
    sizes = repository.variants_for(session, [a.id for a in readable])
    return {a.id: _manifest(session, user, a, sizes=sizes[a.id]) for a in readable}


def list_images(
    session: Session, user: CurrentUser, purpose: str | None, limit: int, offset: int
) -> MediaImagePage:
    """Every finished picture, for the officers who may look at them (not for a member, who can
    only open their own avatar by its address)."""
    if not _mfa_ok(user) or not (READ_PERMISSIONS & user.permissions):
        raise Forbidden
    # Members' own photos are listed only for those who may see the members (a content officer
    # may open one by its address, but cannot page through everyone's).
    avatars = bool(AVATAR_LIST_PERMISSIONS & user.permissions)
    if purpose == "avatar" and not avatars:
        raise Forbidden
    total, rows = repository.list_ready(session, purpose, limit, offset, avatars=avatars)
    sizes = repository.variants_for(session, [row.id for row in rows])
    manager = MANAGE_PERMISSION in user.permissions
    own = None if manager else repository.member_for_user(session, user.id)
    return MediaImagePage(
        items=[
            _manifest(
                session,
                user,
                row,
                sizes=sizes[row.id],
                can_change=manager
                or (
                    own is not None
                    and row.owner_member_id is not None
                    and own.id == row.owner_member_id
                ),
            )
            for row in rows
        ],
        total=total,
    )


def read(session: Session, user: CurrentUser, asset_id: uuid.UUID) -> MediaImage:
    return _manifest(session, user, _visible(session, user, asset_id))


def read_variant(
    session: Session,
    storage: SupabaseStorage | None,
    user: CurrentUser,
    asset_id: uuid.UUID,
    variant_id: uuid.UUID,
) -> tuple[bytes, str]:
    asset = _visible(session, user, asset_id)
    size = repository.variant(session, asset.id, variant_id)
    if asset.status != "ready" or size is None:
        raise NotFound
    if storage is None:
        raise StorageUnavailable
    key = size.private_key
    # Ends the transaction, so no database connection is held while the file comes back.
    session.commit()
    return storage.download(key), MIME


# --- uploading ----------------------------------------------------------------------------------


def _fingerprint(params: UploadParams, owner: uuid.UUID | None, data: bytes) -> str:
    """What this request was, so a retry with the same key can be told from a different one."""
    said = "|".join(
        str(part)
        for part in (
            params.purpose,
            owner,
            params.alt_text,
            params.decorative,
            params.focal_x,
            params.focal_y,
        )
    )
    return hashlib.sha256(said.encode() + b"\0" + hashlib.sha256(data).digest()).hexdigest()


def _discard(storage: SupabaseStorage | None, keys: list[str]) -> bool:
    """Delete files nothing uses. A failure leaves a stray file, nothing worse."""
    if storage is None:
        return False
    clean = True
    for key in keys:
        if not key.startswith(f"{BUCKET}/"):
            continue
        try:
            storage.delete(key)
        except StorageUnavailable:
            # The key is a random name, so it is safe to log and lets someone remove the file.
            logger.warning("Could not remove a stored file: %s", key)
            clean = False
    return clean


def _abandon(session: Session, storage: SupabaseStorage | None, asset_id: uuid.UUID, keys):
    """Undo an upload that did not finish, so the same retry key can be used again."""
    session.rollback()
    repository.delete_asset(session, asset_id)
    session.commit()
    _discard(storage, keys)


def _replay(session: Session, user: CurrentUser, key: MediaUploadKey, fingerprint: str):
    if key.fingerprint != fingerprint:
        raise Conflict
    asset = repository.get(session, key.asset_id)
    if asset is None or asset.status != "ready":
        # The first request is still being worked on.
        raise Conflict
    return _manifest(session, user, asset), False


def _check_quota(
    session: Session, user: CurrentUser, params: UploadParams, owner: uuid.UUID | None
) -> None:
    hour_ago = now() - timedelta(hours=1)
    manager = MANAGE_PERMISSION in user.permissions
    limit = OFFICER_UPLOADS_PER_HOUR if manager else MEMBER_UPLOADS_PER_HOUR
    if repository.uploads_since(session, user.id, hour_ago) >= limit:
        raise TooMany
    if owner is not None and repository.avatar_count(session, owner) >= MAX_AVATARS_PER_MEMBER:
        # Until a picture is attached and replaced (IMG-003), the old ones have to be removed first.
        raise TooMany


def upload(
    session: Session,
    storage: SupabaseStorage | None,
    limits: Limits,
    user: CurrentUser,
    params: UploadParams,
    data: bytes,
    retry_key: str,
) -> tuple[MediaImage, bool]:
    """Store a photo. Returns the picture and whether it was just made (False for a retry)."""
    if storage is None:
        raise StorageUnavailable
    owner = _owner_for_upload(session, user, params)
    if params.decorative and params.alt_text:
        raise NotAccepted
    # Refused from its header alone, before anything is reserved or stored.
    processing.check(data, limits.max_bytes)
    fingerprint = _fingerprint(params, owner, data)
    existing = repository.upload_key(session, user.id, OPERATION, retry_key)
    if existing is not None:
        return _replay(session, user, existing, fingerprint)
    _check_quota(session, user, params, owner)

    name = uuid.uuid4().hex
    master_key = f"{BUCKET}/{name}-m.webp"
    asset_id = uuid.uuid4()
    asset = MediaAsset(
        id=asset_id,
        storage_key=master_key,
        mime_type=MIME,
        size_bytes=0,
        purpose=params.purpose,
        status="pending",
        uploaded_by=user.id,
        owner_member_id=owner,
        alt_text=params.alt_text,
        decorative=params.decorative,
        focal_x=params.focal_x,
        focal_y=params.focal_y,
    )
    try:
        repository.add_pending(
            session,
            asset,
            MediaUploadKey(
                actor_id=user.id,
                operation=OPERATION,
                key=retry_key,
                fingerprint=fingerprint,
                asset_id=asset_id,
            ),
        )
        session.commit()
    except IntegrityError:
        # The same key arrived twice at once: the other request won.
        session.rollback()
        winner = repository.upload_key(session, user.id, OPERATION, retry_key)
        if winner is None:
            raise Conflict from None
        return _replay(session, user, winner, fingerprint)

    keys = [master_key]
    try:
        # No database connection is held while the photo is worked on or its files are on their
        # way: each step below ends its transaction first.
        done = limits.gate.run(lambda: processing.process(data, params.purpose, limits.max_bytes))
        rows = []
        for size in done.variants:
            key = f"{BUCKET}/{name}-{size.width}.webp"
            keys.append(key)
            rows.append(
                MediaVariant(
                    id=uuid.uuid4(),
                    asset_id=asset_id,
                    width=size.width,
                    height=size.height,
                    bytes=len(size.data),
                    private_key=key,
                )
            )
        # Recorded before the files are stored, so a clean-up after a crash knows every file.
        repository.add_variants(session, rows)
        session.commit()
        storage.upload(master_key, done.master.data, MIME, 0)
        for size, row in zip(done.variants, rows, strict=True):
            storage.upload(row.private_key, size.data, MIME, 0)
        finished = repository.get(session, asset_id, lock=True)
        if finished is None:
            raise Conflict
        finished.width, finished.height = done.master.width, done.master.height
        finished.size_bytes = len(done.master.data)
        finished.checksum = done.checksum
        finished.status = "ready"
        finished.updated_at = now()
        session.flush()
        detail: dict = {"purpose": params.purpose}
        if owner is not None:
            detail["member"] = str(owner)
        _audit(session, user, "upload", asset_id, detail)
        session.commit()
    except BaseException:
        # Whatever went wrong, no half-made picture stays, and the key can be used again.
        _abandon(session, storage, asset_id, keys)
        raise
    ready = repository.get(session, asset_id)
    return _manifest(session, user, ready), True


# --- editing and removing -----------------------------------------------------------------------


def update(
    session: Session, user: CurrentUser, asset_id: uuid.UUID, data: MediaImageUpdate
) -> MediaImage:
    asset = _visible(session, user, asset_id, lock=True)
    if not _can_change(session, user, asset):
        raise Forbidden
    sent = data.model_fields_set
    changed = []
    if "alt_text" in sent and data.alt_text != asset.alt_text:
        asset.alt_text = data.alt_text
        changed.append("alt_text")
    if "decorative" in sent and data.decorative is not None and data.decorative != asset.decorative:
        asset.decorative = data.decorative
        changed.append("decorative")
        # Marking a picture decorative drops its description, unless one is sent with it.
        if asset.decorative and "alt_text" not in sent and asset.alt_text:
            asset.alt_text = None
            changed.append("alt_text")
    if "focal_x" in sent and (data.focal_x, data.focal_y) != (asset.focal_x, asset.focal_y):
        asset.focal_x, asset.focal_y = data.focal_x, data.focal_y
        changed.append("focal_point")
    # A picture marked decorative has no description (the database says the same).
    if asset.decorative and asset.alt_text:
        session.rollback()
        raise NotAccepted
    # A picture on a published event keeps its description (or stays decoration). A sponsor logo
    # needs none: the page uses the sponsor's name.
    if (
        changed
        and not publication.has_description(asset)
        and publication.event_published(session, asset.id)
    ):
        session.rollback()
        raise NotAccepted
    if changed:
        asset.updated_at = now()
        session.flush()
        _audit(session, user, "update", asset.id, {"fields": changed})
    session.commit()
    return _manifest(session, user, asset)


def purge(
    session: Session,
    storage: SupabaseStorage | None,
    user: CurrentUser | None,
    asset: MediaAsset,
    action: str,
    *,
    only_if_unused: bool = False,
) -> bool:
    """Remove a picture: its rows, with an audit entry, and then its files.

    The rows go first, so a row never points at a file that has been removed. A file that cannot be
    removed is logged by its random name and left. Returns whether every file was removed. With
    only_if_unused the picture is locked and checked again first, and Conflict is raised if
    something now uses it.
    """
    asset_id = asset.id
    if only_if_unused:
        locked = repository.get(session, asset_id, lock=True)
        if locked is None or repository.is_used(session, asset_id):
            session.rollback()
            raise Conflict
        asset = locked
    sizes = repository.variants(session, asset_id)
    keys = [asset.storage_key] + [row.private_key for row in sizes]
    public_keys = [row.public_key for row in sizes if row.public_key]
    detail: dict = {"purpose": asset.purpose}
    if asset.owner_member_id is not None:
        detail["member"] = str(asset.owner_member_id)
    repository.delete_asset(session, asset_id)
    _audit(session, user, action, asset_id, detail)
    session.commit()
    clean_public = publication.discard(storage, public_keys)
    return _discard(storage, keys) and clean_public


def delete(
    session: Session, storage: SupabaseStorage | None, user: CurrentUser, asset_id: uuid.UUID
) -> None:
    asset = _visible(session, user, asset_id, lock=True)
    if not _can_change(session, user, asset):
        raise Forbidden
    if repository.is_used(session, asset.id):
        session.rollback()
        raise Conflict
    purge(session, storage, user, asset, "delete")
