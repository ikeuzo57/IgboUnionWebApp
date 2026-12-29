import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.db import get_session
from app.modules.events import repository
from app.modules.events.schemas import CategoryOut, EventOut, EventPage
from app.modules.events.service import Period, period_window
from app.modules.media import publication

router = APIRouter(tags=["events"])

DbSession = Annotated[Session, Depends(get_session)]


def _with_pictures(session: Session, events) -> list[EventOut]:
    pictures = publication.public_pictures(
        session, {event.image_asset_id for event in events if event.image_asset_id}
    )
    return [
        EventOut.model_validate(event).model_copy(
            update={"image": pictures.get(event.image_asset_id)}
        )
        for event in events
    ]


@router.get("/events", response_model=EventPage)
def list_events(
    session: DbSession,
    when: Literal["upcoming", "past"] = "upcoming",
    period: Period = Period.ALL,
    category: Annotated[str | None, Query(max_length=50, pattern=r"^[a-z0-9-]+$")] = None,
    # NUL is rejected because PostgreSQL cannot store it and would raise.
    q: Annotated[str | None, Query(max_length=100, pattern=r"^[^\x00]*$")] = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0, le=10_000)] = 0,
):
    now = datetime.now(UTC)
    events, total = repository.find_public_events(
        session,
        now=now,
        past=when == "past",
        window=period_window(period, now),
        category=category,
        search=q.strip() if q else None,
        limit=limit,
        offset=offset,
    )
    items = _with_pictures(session, events)
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.get(
    "/events/{event_id}", response_model=EventOut, responses={404: {"description": "Not found"}}
)
def get_event(session: DbSession, event_id: uuid.UUID):
    event = repository.get_public_event(session, event_id)
    if event is None:
        # Same answer for missing and hidden events, so drafts cannot be probed.
        raise HTTPException(status_code=404, detail="Event not found")
    return _with_pictures(session, [event])[0]


@router.get("/event-categories", response_model=list[CategoryOut])
def list_event_categories(session: DbSession):
    return repository.list_categories(session)
