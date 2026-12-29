"""Featured businesses and sponsors. Every change is audited with the entry's id and fixed words."""

import logging
import uuid
from datetime import UTC, date, datetime

from sqlalchemy.orm import Session

from app.modules.auth.dependencies import CurrentUser
from app.modules.auth.service import record_audit
from app.modules.events.service import LOCAL_ZONE
from app.modules.media import publication
from app.modules.media import repository as media_repository
from app.modules.media import service as media_service
from app.modules.sponsors import repository
from app.modules.sponsors.models import Sponsor
from app.modules.sponsors.schemas import (
    AdminSponsor,
    AdminSponsorDetail,
    AdminSponsorList,
    SponsorIn,
    SponsorSaved,
    SponsorUpdateIn,
)
from app.storage import StorageUnavailable, SupabaseStorage

logger = logging.getLogger(__name__)

# The public bucket. A stored key is "<bucket>/<name>"; only keys in it are ever deleted.
BUCKET = "sponsor-logos"

MANAGE_PERMISSION = "content.manage"
READ_PERMISSIONS = (MANAGE_PERMISSION, "view.all")

FIELDS = ("name", "tagline", "website_url", "sort_order", "starts_on", "ends_on")


class NotFound(Exception):  # noqa: N818
    pass


class Conflict(Exception):  # noqa: N818
    """Someone else changed it first."""


def today() -> date:
    """The Union's date, not the server's."""
    return datetime.now(LOCAL_ZONE).date()


def _admin_fields(sponsor: Sponsor, day: date) -> dict:
    fields = {name: getattr(sponsor, name) for name in (*FIELDS, "id", "is_published", "logo_path")}
    fields["showing"] = (
        sponsor.is_published
        and (sponsor.starts_on is None or sponsor.starts_on <= day)
        and (sponsor.ends_on is None or sponsor.ends_on >= day)
    )
    return fields


def _audit(
    session: Session, user: CurrentUser, action: str, sponsor_id: uuid.UUID, detail=None
) -> None:
    record_audit(
        session,
        actor_id=user.id,
        actor_kind="user",
        action=f"sponsor.{action}",
        target_type="sponsor",
        target_id=str(sponsor_id),
        detail=detail,
    )


def list_all(session: Session) -> AdminSponsorList:
    day = today()
    return AdminSponsorList(
        items=[AdminSponsor(**_admin_fields(s, day)) for s in repository.every(session)]
    )


def read(session: Session, user: CurrentUser, sponsor_id: uuid.UUID) -> AdminSponsorDetail:
    sponsor = repository.get(session, sponsor_id)
    if sponsor is None:
        raise NotFound
    picture = None
    if sponsor.logo_asset_id is not None:
        try:
            picture = media_service.read(session, user, sponsor.logo_asset_id)
        except media_service.NotFound:
            picture = None
    return AdminSponsorDetail(
        **_admin_fields(sponsor, today()),
        picture=picture,
        version=sponsor.updated_at,
        can_manage=MANAGE_PERMISSION in user.permissions,
    )


def create(session: Session, user: CurrentUser, data: SponsorIn) -> SponsorSaved:
    sponsor = Sponsor(
        **{name: getattr(data, name) for name in FIELDS},
        is_published=False,
        updated_at=datetime.now(UTC),
    )
    repository.add(session, sponsor)
    saved = SponsorSaved(id=sponsor.id, version=sponsor.updated_at)
    _audit(session, user, "create", sponsor.id)
    session.commit()
    return saved


def _locked(session: Session, sponsor_id: uuid.UUID, version: datetime) -> Sponsor:
    sponsor = repository.lock(session, sponsor_id)
    if sponsor is None:
        raise NotFound
    if sponsor.updated_at != version:
        session.rollback()
        raise Conflict
    return sponsor


def update(
    session: Session, user: CurrentUser, sponsor_id: uuid.UUID, data: SponsorUpdateIn
) -> SponsorSaved:
    sponsor = _locked(session, sponsor_id, data.version)
    changed = [name for name in FIELDS if getattr(sponsor, name) != getattr(data, name)]
    if not changed:
        # Nothing to save: no new version, and no entry for the audit log to carry.
        session.rollback()
        return SponsorSaved(id=sponsor_id, version=data.version)
    detail: dict = {"fields": changed}
    if "website_url" in changed:
        # A public business address, not personal data. It is where visitors are sent, so what it
        # was and what it became must be on record.
        detail["website_url"] = {"from": sponsor.website_url, "to": data.website_url}
    for name in FIELDS:
        setattr(sponsor, name, getattr(data, name))
    sponsor.updated_at = datetime.now(UTC)
    saved = SponsorSaved(id=sponsor_id, version=sponsor.updated_at)
    _audit(session, user, "update", sponsor_id, detail)
    session.commit()
    return saved


def set_published(
    session: Session,
    storage: SupabaseStorage | None,
    user: CurrentUser,
    sponsor_id: uuid.UUID,
    version: datetime,
    published: bool,
) -> SponsorSaved:
    """Publishing puts the sponsor's logo on the public site too: its sizes are copied to the
    public bucket first, and recorded together with the new state (or removed if that fails).
    Hiding takes the copies away unless another published sponsor uses the same logo."""
    sponsor = repository.get(session, sponsor_id)
    if sponsor is None:
        raise NotFound
    if sponsor.updated_at != version or sponsor.is_published == published:
        raise Conflict
    asset_id = sponsor.logo_asset_id
    copies: list[publication.Copy] = []
    if published and asset_id is not None:
        _logo(session, user, asset_id)
        session.commit()
        copies = publication.copy_to_public(session, storage, asset_id)
    try:
        sponsor = _locked(session, sponsor_id, version)
        if sponsor.is_published == published:
            session.rollback()
            raise Conflict
        sponsor.is_published = published
        sponsor.updated_at = datetime.now(UTC)
        saved = SponsorSaved(id=sponsor_id, version=sponsor.updated_at)
        surplus = _record(session, user, asset_id, copies) if published and asset_id else []
        _audit(session, user, "publish" if published else "hide", sponsor_id)
        session.commit()
    except Exception:
        publication.discard(storage, copies)
        raise
    publication.discard(storage, surplus)
    if not published and asset_id is not None:
        publication.withdraw(session, storage, user, asset_id)
    return saved


def _record(session: Session, user: CurrentUser, asset_id: uuid.UUID, copies):
    """Records the copies; a logo that changed or went while they were made is a conflict."""
    try:
        return publication.record(session, user, asset_id, copies, describe=False)
    except publication.Changed:
        session.rollback()
        raise Conflict from None


def _discard(storage: SupabaseStorage | None, key: str | None) -> None:
    """Delete an older-style logo no sponsor uses any more. A failure leaves a stray file."""
    if storage is None or not key or not key.startswith(f"{BUCKET}/"):
        return
    try:
        storage.delete(key)
    except StorageUnavailable:
        # The key is a random name, so it is safe to log and lets someone remove the file.
        logger.warning("Stored logo was not deleted: %s", key)


def _logo(session: Session, user: CurrentUser, asset_id: uuid.UUID):
    try:
        return media_service.attachable(session, user, asset_id, "sponsor")
    except media_service.NotFound:
        raise NotFound from None


def _release(session: Session, asset_id: uuid.UUID | None) -> None:
    """Note when a logo stopped being used; the 30 days before clean-up count from here."""
    asset = repository.asset(session, asset_id) if asset_id else None
    if asset is not None:
        asset.released_at = datetime.now(UTC)


def _lock_assets(session: Session, new: uuid.UUID, old: uuid.UUID | None) -> None:
    """Lock the new and the old logo in a fixed order before the pointer changes, so two changes at
    once cannot wait on each other, and a logo deleted meanwhile is "not found", not an error."""
    for asset_id in sorted({new, *([old] if old else [])}, key=str):
        if media_repository.get(session, asset_id, lock=True) is None:
            session.rollback()
            raise NotFound


def attach_logo(
    session: Session,
    storage: SupabaseStorage | None,
    user: CurrentUser,
    sponsor_id: uuid.UUID,
    version: datetime,
    asset_id: uuid.UUID,
) -> SponsorSaved:
    """Use a logo from the library for this sponsor, replacing any other. On a published sponsor
    the new logo's sizes go public in the same step and the old one's are taken away."""
    sponsor = repository.get(session, sponsor_id)
    if sponsor is None:
        raise NotFound
    if sponsor.updated_at != version:
        raise Conflict
    _logo(session, user, asset_id)
    public = sponsor.is_published
    # Ends the read, so the row is not held while files are copied.
    session.commit()
    copies = publication.copy_to_public(session, storage, asset_id) if public else []
    try:
        sponsor = _locked(session, sponsor_id, version)
        previous, legacy = sponsor.logo_asset_id, sponsor.logo_path
        _lock_assets(session, asset_id, previous)
        sponsor.logo_asset_id = asset_id
        sponsor.logo_path = None
        sponsor.updated_at = datetime.now(UTC)
        surplus = _record(session, user, asset_id, copies) if public else []
        if previous is not None and previous != asset_id:
            _release(session, previous)
        saved = SponsorSaved(id=sponsor_id, version=sponsor.updated_at)
        replaced = str(previous) if previous else legacy
        _audit(session, user, "logo.set", sponsor_id, {"picture": str(asset_id), "from": replaced})
        session.commit()
    except Exception:
        publication.discard(storage, copies)
        raise
    publication.discard(storage, surplus)
    _discard(storage, legacy)
    if previous is not None and previous != asset_id:
        publication.withdraw(session, storage, user, previous)
    return saved


def remove_logo(
    session: Session,
    storage: SupabaseStorage | None,
    user: CurrentUser,
    sponsor_id: uuid.UUID,
    version: datetime,
) -> SponsorSaved:
    sponsor = _locked(session, sponsor_id, version)
    previous, legacy = sponsor.logo_asset_id, sponsor.logo_path
    if previous is None and legacy is None:
        # Nothing to remove: no new version, and no entry for the audit log to carry.
        session.rollback()
        return SponsorSaved(id=sponsor_id, version=version)
    sponsor.logo_asset_id = None
    sponsor.logo_path = None
    sponsor.updated_at = datetime.now(UTC)
    _release(session, previous)
    saved = SponsorSaved(id=sponsor_id, version=sponsor.updated_at)
    _audit(
        session, user, "logo.remove", sponsor_id, {"from": str(previous) if previous else legacy}
    )
    session.commit()
    _discard(storage, legacy)
    if previous is not None:
        publication.withdraw(session, storage, user, previous)
    return saved
