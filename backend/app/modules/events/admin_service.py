"""Officers managing events. Every change is audited in the same transaction, with the event's id
and fixed words only."""

import logging
import uuid
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.modules.auth.dependencies import CurrentUser
from app.modules.auth.service import record_audit
from app.modules.events import admin_repository as repository
from app.modules.events.admin_schemas import (
    AdminEventDetail,
    AdminEventPage,
    AdminEventSummary,
    AdminView,
    EventIn,
    EventSaved,
    EventUpdateIn,
)
from app.modules.events.models import PUBLIC_STATUSES, Event, EventStatus
from app.modules.media import publication
from app.modules.media import repository as media_repository
from app.modules.media import service as media_service
from app.storage import StorageUnavailable, SupabaseStorage

logger = logging.getLogger(__name__)

# The public bucket. A stored key is "<bucket>/<name>"; only keys in it are ever deleted.
BUCKET = "event-images"

MANAGE_PERMISSION = "content.manage"
READ_PERMISSIONS = (MANAGE_PERMISSION, "view.all")

# A cancelled event is a record of what was called off, so it is not changed again.
EDITABLE = (EventStatus.DRAFT, EventStatus.PUBLISHED, EventStatus.COMPLETED)
CANCELLABLE = (EventStatus.PUBLISHED, EventStatus.COMPLETED)

FIELDS = ("title", "location", "description", "starts_at", "ends_at")


class NotFound(Exception):  # noqa: N818
    pass


class Conflict(Exception):  # noqa: N818
    """Someone else changed it, or its status no longer allows this."""


class UnknownCategory(Exception):  # noqa: N818
    pass


NeedsDescription = publication.NeedsDescription


def _summary(event: Event) -> dict:
    return {name: getattr(event, name) for name in AdminEventSummary.model_fields}


def _audit(
    session: Session, user: CurrentUser, action: str, event_id: uuid.UUID, detail=None
) -> None:
    record_audit(
        session,
        actor_id=user.id,
        actor_kind="user",
        action=f"event.{action}",
        target_type="event",
        target_id=str(event_id),
        detail=detail,
    )


def list_events(
    session: Session, view: AdminView, limit: int, offset: int, now: datetime | None = None
) -> AdminEventPage:
    events, total = repository.page(session, view, now or datetime.now(UTC), limit, offset)
    return AdminEventPage(
        items=[AdminEventSummary(**_summary(event)) for event in events],
        total=total,
        limit=limit,
        offset=offset,
    )


def read(session: Session, user: CurrentUser, event_id: uuid.UUID) -> AdminEventDetail:
    event = repository.get(session, event_id)
    if event is None:
        raise NotFound
    manage = MANAGE_PERMISSION in user.permissions
    picture = None
    if event.image_asset_id is not None:
        try:
            picture = media_service.read(session, user, event.image_asset_id)
        except media_service.NotFound:
            picture = None
    return AdminEventDetail(
        **_summary(event),
        description=event.description,
        categories=[category.code for category in event.categories],
        image_path=event.image_path,
        picture=picture,
        version=event.updated_at,
        can_edit=manage and event.status in EDITABLE,
        can_publish=manage and event.status == EventStatus.DRAFT,
        can_cancel=manage and event.status in CANCELLABLE,
        can_delete=manage and event.status == EventStatus.DRAFT,
    )


def _categories(session: Session, codes: list[str]):
    found = repository.categories(session, codes)
    if len(found) != len(set(codes)):
        raise UnknownCategory
    return found


def create(session: Session, user: CurrentUser, data: EventIn) -> EventSaved:
    event = Event(
        **{name: getattr(data, name) for name in FIELDS},
        status=EventStatus.DRAFT,
        updated_at=datetime.now(UTC),
        categories=_categories(session, data.categories),
    )
    repository.add(session, event)
    saved = EventSaved(id=event.id, status=event.status, version=event.updated_at)
    _audit(session, user, "create", event.id)
    session.commit()
    return saved


def _locked(
    session: Session, event_id: uuid.UUID, version: datetime, allowed: tuple[str, ...]
) -> Event:
    event = repository.lock(session, event_id)
    if event is None:
        raise NotFound
    if event.updated_at != version or event.status not in allowed:
        session.rollback()
        raise Conflict
    return event


def update(
    session: Session, user: CurrentUser, event_id: uuid.UUID, data: EventUpdateIn
) -> EventSaved:
    categories = _categories(session, data.categories)
    event = _locked(session, event_id, data.version, EDITABLE)
    changed = [name for name in FIELDS if getattr(event, name) != getattr(data, name)]
    if {c.code for c in event.categories} != {c.code for c in categories}:
        changed.append("categories")
    for name in FIELDS:
        setattr(event, name, getattr(data, name))
    event.categories = categories
    event.updated_at = datetime.now(UTC)
    saved = EventSaved(id=event.id, status=event.status, version=event.updated_at)
    _audit(session, user, "update", event_id, {"fields": changed})
    session.commit()
    return saved


def _set_status(
    session: Session,
    user: CurrentUser,
    event_id: uuid.UUID,
    version: datetime,
    allowed: tuple[str, ...],
    status: EventStatus,
    action: str,
) -> EventSaved:
    event = _locked(session, event_id, version, allowed)
    previous = event.status
    event.status = status
    moment = datetime.now(UTC)
    event.updated_at = moment
    _audit(session, user, action, event_id, {"from": previous})
    session.commit()
    return EventSaved(id=event_id, status=status, version=moment)


def publish(
    session: Session,
    storage: SupabaseStorage | None,
    user: CurrentUser,
    event_id: uuid.UUID,
    version: datetime,
) -> EventSaved:
    """Publishing puts the event's picture on the public site too: its sizes are copied to the
    public bucket first, and recorded together with the new status (or removed if that fails)."""
    event = repository.get(session, event_id)
    if event is None:
        raise NotFound
    if event.updated_at != version or event.status != EventStatus.DRAFT:
        raise Conflict
    asset_id = event.image_asset_id
    copies: list[publication.Copy] = []
    if asset_id is not None:
        asset = _picture(session, user, asset_id)
        if not publication.has_description(asset):
            raise NeedsDescription
        session.commit()
        copies = publication.copy_to_public(session, storage, asset_id)
    try:
        event = _locked(session, event_id, version, (EventStatus.DRAFT,))
        event.status = EventStatus.PUBLISHED
        moment = datetime.now(UTC)
        event.updated_at = moment
        surplus = _record(session, user, asset_id, copies) if asset_id else []
        _audit(session, user, "publish", event_id, {"from": EventStatus.DRAFT})
        session.commit()
    except Exception:
        publication.discard(storage, copies)
        raise
    publication.discard(storage, surplus)
    return EventSaved(id=event_id, status=EventStatus.PUBLISHED, version=moment)


def cancel(
    session: Session,
    storage: SupabaseStorage | None,
    user: CurrentUser,
    event_id: uuid.UUID,
    version: datetime,
) -> EventSaved:
    """A cancelled event leaves the public site, and so does its library picture's public copy (an
    older-style picture file stays where it is, as before)."""
    event = repository.get(session, event_id)
    asset_id = event.image_asset_id if event else None
    saved = _set_status(
        session, user, event_id, version, CANCELLABLE, EventStatus.CANCELLED, "cancel"
    )
    if asset_id is not None:
        publication.withdraw(session, storage, user, asset_id)
    return saved


def _discard(storage: SupabaseStorage | None, key: str | None) -> None:
    """Delete a picture no event uses any more. A failure leaves a stray file, nothing worse."""
    if storage is None or not key or not key.startswith(f"{BUCKET}/"):
        return
    try:
        storage.delete(key)
    except StorageUnavailable:
        # The key is a random name, so it is safe to log and lets someone remove the file.
        logger.warning("Stored picture was not deleted: %s", key)


def _picture(session: Session, user: CurrentUser, asset_id: uuid.UUID):
    try:
        return media_service.attachable(session, user, asset_id, "event")
    except media_service.NotFound:
        raise NotFound from None


def _record(session: Session, user: CurrentUser, asset_id: uuid.UUID, copies):
    """Records the copies; a picture that changed or went while they were made is a conflict."""
    try:
        return publication.record(session, user, asset_id, copies)
    except publication.Changed:
        session.rollback()
        raise Conflict from None


def _lock_assets(session: Session, new: uuid.UUID, old: uuid.UUID | None) -> None:
    """Lock the new and the old picture in a fixed order before the pointer changes, so two
    changes at once cannot wait on each other, and a picture deleted meanwhile is "not found"."""
    for asset_id in sorted({new, *([old] if old else [])}, key=str):
        if media_repository.get(session, asset_id, lock=True) is None:
            session.rollback()
            raise NotFound


def _release(session: Session, asset_id: uuid.UUID | None) -> None:
    """Note when a picture stopped being used; the 30 days before clean-up count from here."""
    asset = repository.asset(session, asset_id) if asset_id else None
    if asset is not None:
        asset.released_at = datetime.now(UTC)


def attach_picture(
    session: Session,
    storage: SupabaseStorage | None,
    user: CurrentUser,
    event_id: uuid.UUID,
    version: datetime,
    asset_id: uuid.UUID,
) -> EventSaved:
    """Use a picture from the library for this event, replacing any other. On a public event the
    new picture's sizes go public in the same step and the old one's are taken away."""
    event = repository.get(session, event_id)
    if event is None:
        raise NotFound
    if event.updated_at != version or event.status not in EDITABLE:
        raise Conflict
    asset = _picture(session, user, asset_id)
    public = event.status in PUBLIC_STATUSES
    if public and not publication.has_description(asset):
        raise NeedsDescription
    # Ends the read, so the row is not held while files are copied.
    session.commit()
    copies = publication.copy_to_public(session, storage, asset_id) if public else []
    try:
        event = _locked(session, event_id, version, EDITABLE)
        previous, legacy = event.image_asset_id, event.image_path
        _lock_assets(session, asset_id, previous)
        event.image_asset_id = asset_id
        event.image_path = None
        moment = datetime.now(UTC)
        event.updated_at = moment
        surplus = _record(session, user, asset_id, copies) if public else []
        if previous is not None and previous != asset_id:
            _release(session, previous)
        saved = EventSaved(id=event_id, status=event.status, version=moment)
        _audit(session, user, "image.set", event_id, {"picture": str(asset_id)})
        session.commit()
    except Exception:
        publication.discard(storage, copies)
        raise
    publication.discard(storage, surplus)
    _discard(storage, legacy)
    if previous is not None and previous != asset_id:
        publication.withdraw(session, storage, user, previous)
    return saved


def remove_image(
    session: Session,
    storage: SupabaseStorage | None,
    user: CurrentUser,
    event_id: uuid.UUID,
    version: datetime,
) -> EventSaved:
    event = _locked(session, event_id, version, EDITABLE)
    previous, legacy = event.image_asset_id, event.image_path
    moment = datetime.now(UTC)
    event.image_asset_id = None
    event.image_path = None
    event.updated_at = moment
    _release(session, previous)
    saved = EventSaved(id=event_id, status=event.status, version=moment)
    _audit(session, user, "image.remove", event_id)
    session.commit()
    _discard(storage, legacy)
    if previous is not None:
        publication.withdraw(session, storage, user, previous)
    return saved


def delete(
    session: Session,
    storage: SupabaseStorage | None,
    user: CurrentUser,
    event_id: uuid.UUID,
    version: datetime,
):
    event = _locked(session, event_id, version, (EventStatus.DRAFT,))
    legacy = event.image_path
    _release(session, event.image_asset_id)
    repository.delete(session, event)
    _audit(session, user, "delete", event_id)
    session.commit()
    _discard(storage, legacy)
    return EventSaved(id=event_id, status=EventStatus.DRAFT, version=version)
