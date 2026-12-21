"""Featured businesses and sponsors. Every change is audited with the entry's id and fixed words."""

import uuid
from datetime import UTC, date, datetime

from sqlalchemy.orm import Session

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
    fields = {name: getattr(sponsor, name) for name in (*FIELDS, "id", "is_published")}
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
    saved = SponsorSaved(id=sponsor.id)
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
        return SponsorSaved(id=sponsor_id)
    detail: dict = {"fields": changed}
    if "website_url" in changed:
        # A public business address, not personal data. It is where visitors are sent, so what it
        # was and what it became must be on record.
        detail["website_url"] = {"from": sponsor.website_url, "to": data.website_url}
    for name in FIELDS:
        setattr(sponsor, name, getattr(data, name))
    sponsor.updated_at = datetime.now(UTC)
    _audit(session, user, "update", sponsor_id, detail)
    session.commit()
    return SponsorSaved(id=sponsor_id)


def set_published(
    session: Session, user: CurrentUser, sponsor_id: uuid.UUID, version: datetime, published: bool
) -> SponsorSaved:
    sponsor = _locked(session, sponsor_id, version)
    if sponsor.is_published == published:
        session.rollback()
        raise Conflict
    sponsor.is_published = published
    sponsor.updated_at = datetime.now(UTC)
    _audit(session, user, "publish" if published else "hide", sponsor_id)
    session.commit()
    return SponsorSaved(id=sponsor_id)
