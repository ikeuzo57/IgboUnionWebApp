"""Officers managing events. Every change is audited in the same transaction, with the event's id
and fixed words only."""

import logging
import uuid
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.images import clean_picture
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
from app.modules.events.models import Event, EventStatus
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
    return AdminEventDetail(
        **_summary(event),
        description=event.description,
        categories=[category.code for category in event.categories],
        image_path=event.image_path,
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


def publish(session: Session, user: CurrentUser, event_id: uuid.UUID, version: datetime):
    return _set_status(
        session,
        user,
        event_id,
        version,
        (EventStatus.DRAFT,),
        EventStatus.PUBLISHED,
        "publish",
    )


def cancel(session: Session, user: CurrentUser, event_id: uuid.UUID, version: datetime):
    return _set_status(
        session, user, event_id, version, CANCELLABLE, EventStatus.CANCELLED, "cancel"
    )


def _discard(storage: SupabaseStorage | None, key: str | None) -> None:
    """Delete a picture no event uses any more. A failure leaves a stray file, nothing worse."""
    if storage is None or not key or not key.startswith(f"{BUCKET}/"):
        return
    try:
        storage.delete(key)
    except StorageUnavailable:
        # The key is a random name, so it is safe to log and lets someone remove the file.
        logger.warning("Stored picture was not deleted: %s", key)


def set_image(
    session: Session,
    storage: SupabaseStorage | None,
    user: CurrentUser,
    event_id: uuid.UUID,
    version: datetime,
    data: bytes,
) -> EventSaved:
    if storage is None:
        raise StorageUnavailable
    picture = clean_picture(data)
    # Checked before uploading so a stale or forbidden change sends nothing, and again, with the
    # row locked, afterwards. The row is not held while the file is on its way.
    event = repository.get(session, event_id)
    if event is None:
        raise NotFound
    if event.updated_at != version or event.status not in EDITABLE:
        raise Conflict
    session.commit()
    key = f"{BUCKET}/{uuid.uuid4().hex}.{picture.extension}"
    storage.upload(key, picture.data, picture.content_type)
    try:
        event = _locked(session, event_id, version, EDITABLE)
        previous = event.image_path
        moment = datetime.now(UTC)
        event.image_path = key
        event.updated_at = moment
        saved = EventSaved(id=event_id, status=event.status, version=moment)
        _audit(session, user, "image.set", event_id)
        session.commit()
    except Exception:
        _discard(storage, key)
        raise
    _discard(storage, previous)
    return saved


def remove_image(
    session: Session,
    storage: SupabaseStorage | None,
    user: CurrentUser,
    event_id: uuid.UUID,
    version: datetime,
) -> EventSaved:
    event = _locked(session, event_id, version, EDITABLE)
    previous = event.image_path
    moment = datetime.now(UTC)
    event.image_path = None
    event.updated_at = moment
    saved = EventSaved(id=event_id, status=event.status, version=moment)
    _audit(session, user, "image.remove", event_id)
    session.commit()
    _discard(storage, previous)
    return saved


def delete(
    session: Session,
    storage: SupabaseStorage | None,
    user: CurrentUser,
    event_id: uuid.UUID,
    version: datetime,
):
    event = _locked(session, event_id, version, (EventStatus.DRAFT,))
    picture = event.image_path
    repository.delete(session, event)
    _audit(session, user, "delete", event_id)
    session.commit()
    _discard(storage, picture)
    return EventSaved(id=event_id, status=EventStatus.DRAFT, version=version)
