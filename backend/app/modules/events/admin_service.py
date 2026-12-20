"""Officers managing events. Every change is audited in the same transaction, with the event's id
and fixed words only."""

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
from app.modules.events.models import Event, EventStatus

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
    saved = EventSaved(id=event.id, status=event.status)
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
    saved = EventSaved(id=event.id, status=event.status)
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
    event.updated_at = datetime.now(UTC)
    _audit(session, user, action, event_id, {"from": previous})
    session.commit()
    return EventSaved(id=event_id, status=status)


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


def delete(session: Session, user: CurrentUser, event_id: uuid.UUID, version: datetime):
    event = _locked(session, event_id, version, (EventStatus.DRAFT,))
    repository.delete(session, event)
    _audit(session, user, "delete", event_id)
    session.commit()
    return EventSaved(id=event_id, status=EventStatus.DRAFT)
