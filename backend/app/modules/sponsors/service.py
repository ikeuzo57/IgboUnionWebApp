"""Featured businesses and sponsors. Every change is audited with the entry's id and fixed words."""

import logging
import uuid
from datetime import UTC, date, datetime

from sqlalchemy.orm import Session

from app.images import clean_picture
from app.modules.auth.dependencies import CurrentUser
from app.modules.auth.service import record_audit
from app.modules.events.service import LOCAL_ZONE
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
    return AdminSponsorDetail(
        **_admin_fields(sponsor, today()),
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
    session: Session, user: CurrentUser, sponsor_id: uuid.UUID, version: datetime, published: bool
) -> SponsorSaved:
    sponsor = _locked(session, sponsor_id, version)
    if sponsor.is_published == published:
        session.rollback()
        raise Conflict
    sponsor.is_published = published
    sponsor.updated_at = datetime.now(UTC)
    saved = SponsorSaved(id=sponsor_id, version=sponsor.updated_at)
    _audit(session, user, "publish" if published else "hide", sponsor_id)
    session.commit()
    return saved


def _discard(storage: SupabaseStorage | None, key: str | None) -> None:
    """Delete a logo no sponsor uses any more. A failure leaves a stray file, nothing worse."""
    if storage is None or not key or not key.startswith(f"{BUCKET}/"):
        return
    try:
        storage.delete(key)
    except StorageUnavailable:
        # The key is a random name, so it is safe to log and lets someone remove the file.
        logger.warning("Stored logo was not deleted: %s", key)


def set_logo(
    session: Session,
    storage: SupabaseStorage | None,
    user: CurrentUser,
    sponsor_id: uuid.UUID,
    version: datetime,
    data: bytes,
) -> SponsorSaved:
    if storage is None:
        raise StorageUnavailable
    picture = clean_picture(data)
    # Checked before uploading so a stale change sends nothing, and again, with the row locked,
    # afterwards. The row is not held while the file is on its way.
    sponsor = repository.get(session, sponsor_id)
    if sponsor is None:
        raise NotFound
    if sponsor.updated_at != version:
        raise Conflict
    session.commit()
    key = f"{BUCKET}/{uuid.uuid4().hex}.{picture.extension}"
    storage.upload(key, picture.data, picture.content_type)
    try:
        sponsor = _locked(session, sponsor_id, version)
        previous = sponsor.logo_path
        sponsor.logo_path = key
        sponsor.updated_at = datetime.now(UTC)
        saved = SponsorSaved(id=sponsor_id, version=sponsor.updated_at)
        # Random file names, no personal data: they say which file was added and which replaced.
        _audit(session, user, "logo.set", sponsor_id, {"from": previous, "to": key})
        session.commit()
    except Exception:
        _discard(storage, key)
        raise
    _discard(storage, previous)
    return saved


def remove_logo(
    session: Session,
    storage: SupabaseStorage | None,
    user: CurrentUser,
    sponsor_id: uuid.UUID,
    version: datetime,
) -> SponsorSaved:
    sponsor = _locked(session, sponsor_id, version)
    previous = sponsor.logo_path
    if previous is None:
        # Nothing to remove: no new version, and no entry for the audit log to carry.
        session.rollback()
        return SponsorSaved(id=sponsor_id, version=version)
    sponsor.logo_path = None
    sponsor.updated_at = datetime.now(UTC)
    saved = SponsorSaved(id=sponsor_id, version=sponsor.updated_at)
    _audit(session, user, "logo.remove", sponsor_id, {"from": previous})
    session.commit()
    _discard(storage, previous)
    return saved
