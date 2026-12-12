from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.modules.events.models import Event
from app.modules.stats.models import SiteStat

EMPTY = {"members": None, "newsletters": None, "programs": None, "sponsors": None}


def add_event(session: Session, status: str, starts_at: datetime) -> None:
    session.add(
        Event(
            title="t",
            description="d",
            location="l",
            starts_at=starts_at,
            ends_at=starts_at + timedelta(hours=1),
            status=status,
        )
    )
    session.commit()


def test_counts_are_null_until_recorded(api: TestClient) -> None:
    assert api.get("/api/v1/stats").json() == {"events_this_year": 0, **EMPTY}


def test_recorded_counts_are_returned(api: TestClient, db_session: Session) -> None:
    db_session.add_all([SiteStat(key="members", value=312), SiteStat(key="sponsors", value=0)])
    db_session.commit()

    body = api.get("/api/v1/stats").json()

    assert body["members"] == 312
    assert body["sponsors"] == 0
    assert body["newsletters"] is None


def test_events_this_year_counts_only_public_events_in_the_year(
    api: TestClient, db_session: Session
) -> None:
    mid_year = datetime(datetime.now(UTC).year, 6, 15, 12, tzinfo=UTC)
    add_event(db_session, "published", mid_year)
    add_event(db_session, "completed", mid_year)
    add_event(db_session, "draft", mid_year)
    add_event(db_session, "cancelled", mid_year)
    add_event(db_session, "published", mid_year.replace(year=mid_year.year + 1))

    assert api.get("/api/v1/stats").json()["events_this_year"] == 2
