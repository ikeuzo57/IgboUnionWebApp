import uuid
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.modules.events.models import PUBLIC_STATUSES, Event, EventCategory


def find_public_events(
    session: Session,
    *,
    now: datetime,
    past: bool,
    window: tuple[datetime, datetime] | None,
    category: str | None,
    search: str | None,
    limit: int,
    offset: int,
) -> tuple[Sequence[Event], int]:
    conditions = [
        Event.status.in_(PUBLIC_STATUSES),
        Event.ends_at < now if past else Event.ends_at >= now,
    ]
    if window:
        # Overlap, so a multi-day event that is already running still counts.
        conditions += [Event.starts_at < window[1], Event.ends_at >= window[0]]
    if category:
        conditions.append(Event.categories.any(EventCategory.code == category))
    if search:
        # autoescape makes % and _ in the visitor's text match literally.
        columns = (Event.title, Event.description, Event.location)
        conditions.append(or_(*(c.icontains(search, autoescape=True) for c in columns)))

    total = session.scalar(select(func.count()).select_from(Event).where(*conditions))
    order = Event.starts_at.desc() if past else Event.starts_at.asc()
    events = session.scalars(
        select(Event)
        .where(*conditions)
        .options(selectinload(Event.categories))
        # id breaks ties, so paging never repeats or skips an event.
        .order_by(order, Event.id)
        .limit(limit)
        .offset(offset)
    ).all()
    return events, total or 0


def get_public_event(session: Session, event_id: uuid.UUID) -> Event | None:
    return session.scalar(
        select(Event)
        .where(Event.id == event_id, Event.status.in_(PUBLIC_STATUSES))
        .options(selectinload(Event.categories))
    )


def list_categories(session: Session) -> Sequence[EventCategory]:
    return session.scalars(select(EventCategory).order_by(EventCategory.sort_order)).all()
