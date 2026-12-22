from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import get_session
from app.modules.events.models import PUBLIC_STATUSES, Event
from app.modules.events.service import Period, period_window
from app.modules.members import repository as members
from app.modules.sponsors import repository as sponsors
from app.modules.sponsors.service import today as local_today
from app.modules.stats.models import SiteStat, StatKey
from app.modules.stats.schemas import PublicStats

router = APIRouter(tags=["stats"])


@router.get("/stats", response_model=PublicStats)
def public_stats(session: Annotated[Session, Depends(get_session)]):
    window = period_window(Period.THIS_YEAR, datetime.now(UTC))
    if window is None:  # THIS_YEAR always has a window
        raise RuntimeError("No window for this year")
    # Same overlap rule as the events list, so the number matches what visitors can browse.
    events_this_year = session.scalar(
        select(func.count())
        .select_from(Event)
        .where(
            Event.status.in_(PUBLIC_STATUSES),
            Event.starts_at < window[1],
            Event.ends_at >= window[0],
        )
    )
    recorded = dict(session.execute(select(SiteStat.key, SiteStat.value)).all())
    # Active members are counted. Until there is one, a recorded placeholder stands in (only local
    # and test databases have one; production records nothing), and without it the tile is left out.
    recorded["members"] = members.count_active(session) or recorded.get("members")
    return {
        "events_this_year": events_this_year or 0,
        **{key.value: recorded.get(key.value) for key in StatKey},
        # Counted from the sponsors shown today; with none, the tile is left out.
        "sponsors": sponsors.count_showing(session, local_today()) or None,
    }
