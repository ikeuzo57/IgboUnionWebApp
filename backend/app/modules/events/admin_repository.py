import uuid
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.events.models import Event, EventCategory, EventStatus
from app.modules.gallery.models import MediaAsset


def asset(session: Session, asset_id: uuid.UUID) -> MediaAsset | None:
    return session.get(MediaAsset, asset_id)


def page(
    session: Session, view: str, now: datetime, limit: int, offset: int
) -> tuple[Sequence[Event], int]:
    conditions = {
        "upcoming": [Event.ends_at >= now],
        "past": [Event.ends_at < now],
        "drafts": [Event.status == EventStatus.DRAFT],
        "cancelled": [Event.status == EventStatus.CANCELLED],
        "all": [],
    }[view]
    total = session.scalar(select(func.count()).select_from(Event).where(*conditions))
    order = Event.starts_at.asc() if view == "upcoming" else Event.starts_at.desc()
    events = session.scalars(
        select(Event).where(*conditions).order_by(order, Event.id).limit(limit).offset(offset)
    ).all()
    return events, total or 0


def get(session: Session, event_id: uuid.UUID) -> Event | None:
    return session.get(Event, event_id)


def lock(session: Session, event_id: uuid.UUID) -> Event | None:
    """The event, held until the transaction ends so it cannot change meanwhile."""
    return session.get(Event, event_id, with_for_update=True, populate_existing=True)


def categories(session: Session, codes: Sequence[str]) -> list[EventCategory]:
    query = select(EventCategory).where(EventCategory.code.in_(codes))
    return list(session.scalars(query.order_by(EventCategory.sort_order)))


def add(session: Session, event: Event) -> None:
    session.add(event)
    session.flush()


def delete(session: Session, event: Event) -> None:
    session.delete(event)
