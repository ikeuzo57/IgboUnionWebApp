import uuid
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.exc import TimeoutError as PoolTimeoutError
from sqlalchemy.orm import Session

from app import seed
from app.config import Settings
from app.db import get_session
from app.main import create_app
from app.modules.events.models import Event, EventCategory
from app.modules.events.service import LOCAL_ZONE, Period, period_window


def add_event(
    session: Session,
    title: str,
    *,
    days: float = 10,
    status: str = "published",
    categories: tuple[str, ...] = (),
    **fields: str,
) -> Event:
    starts_at = datetime.now(UTC) + timedelta(days=days)
    event = Event(
        title=title,
        description=fields.get("description", "Description"),
        location=fields.get("location", "Hall"),
        starts_at=starts_at,
        ends_at=starts_at + timedelta(hours=2),
        status=status,
        categories=list(
            session.scalars(select(EventCategory).where(EventCategory.code.in_(categories)))
        ),
    )
    session.add(event)
    session.commit()
    return event


def titles(api: TestClient, **params: str | int) -> list[str]:
    response = api.get("/api/v1/events", params=params)
    assert response.status_code == 200, response.text
    return [item["title"] for item in response.json()["items"]]


def test_upcoming_and_past_are_separated_and_ordered(api: TestClient, db_session: Session) -> None:
    add_event(db_session, "later", days=20)
    add_event(db_session, "sooner", days=5)
    add_event(db_session, "long ago", days=-40, status="completed")
    add_event(db_session, "last week", days=-7)

    assert titles(api) == ["sooner", "later"]
    assert titles(api, when="past") == ["last week", "long ago"]


def test_event_in_progress_is_still_upcoming(api: TestClient, db_session: Session) -> None:
    add_event(db_session, "happening now", days=-1 / 24)

    assert titles(api) == ["happening now"]


@pytest.mark.parametrize("status", ["draft", "cancelled"])
def test_hidden_events_are_not_exposed(api: TestClient, db_session: Session, status: str) -> None:
    upcoming = add_event(db_session, "hidden", status=status)
    add_event(db_session, "hidden past", days=-3, status=status)

    assert titles(api) == []
    assert titles(api, when="past") == []
    assert api.get(f"/api/v1/events/{upcoming.id}").status_code == 404


def test_detail_returns_only_public_fields(api: TestClient, db_session: Session) -> None:
    event = add_event(db_session, "Festival", categories=("social-family", "cultural"))

    body = api.get(f"/api/v1/events/{event.id}").json()

    assert set(body) == {
        "id",
        "title",
        "description",
        "location",
        "starts_at",
        "ends_at",
        "image_path",
        "image",
        "categories",
    }
    # Categories come back in sidebar order.
    assert [c["code"] for c in body["categories"]] == ["cultural", "social-family"]


def test_unknown_event_is_not_found(api: TestClient) -> None:
    assert api.get(f"/api/v1/events/{uuid.uuid4()}").status_code == 404


def test_category_filter(api: TestClient, db_session: Session) -> None:
    add_event(db_session, "culture", categories=("cultural",))
    add_event(db_session, "online", categories=("virtual",))

    assert titles(api, category="virtual") == ["online"]
    assert titles(api, category="no-such-category") == []


def test_search_covers_text_fields_and_treats_wildcards_literally(
    api: TestClient, db_session: Session
) -> None:
    add_event(db_session, "Yam Festival", days=1)
    add_event(db_session, "Picnic", days=2, location="Forest Park")
    add_event(db_session, "Raffle", days=3, description="100% of proceeds")

    assert titles(api, q="yam") == ["Yam Festival"]
    assert titles(api, q="forest") == ["Picnic"]
    assert titles(api, q="%") == ["Raffle"]
    assert titles(api, q="_") == []


def test_paging_reports_the_total(api: TestClient, db_session: Session) -> None:
    for number in range(3):
        add_event(db_session, f"event {number}", days=number + 1)

    body = api.get("/api/v1/events", params={"limit": 2, "offset": 2}).json()

    assert (body["total"], body["limit"], body["offset"]) == (3, 2, 2)
    assert [item["title"] for item in body["items"]] == ["event 2"]


@pytest.mark.parametrize(
    "params",
    [
        {"limit": 0},
        {"limit": 51},
        {"offset": -1},
        {"offset": 10**20},
        {"q": "x" * 101},
        {"q": "a\x00b"},
        {"when": "someday"},
        {"period": "next_decade"},
        {"category": "Not A Code"},
    ],
)
def test_bad_parameters_are_rejected(api: TestClient, params: dict) -> None:
    assert api.get("/api/v1/events", params=params).status_code == 422


def test_categories_are_listed_in_sidebar_order(api: TestClient) -> None:
    names = [c["name"] for c in api.get("/api/v1/event-categories").json()]

    assert len(names) == 7
    assert names[0] == "Cultural Events"
    assert names[-1] == "Virtual Events"


def test_sample_data_can_be_loaded_twice(api: TestClient, db_session: Session) -> None:
    for _ in range(2):
        seed.seed(db_session)
        db_session.commit()

    assert titles(api) == [sample[2] for sample in seed.SAMPLES]


@pytest.mark.parametrize(
    ("app_env", "url"),
    [
        ("uat", "postgresql://u:p@localhost/igbo"),
        ("local", "postgresql://u:p@db.example.supabase.co/postgres"),
        ("local", "postgresql://u:p@localhost/igbo?host=db.example.supabase.co"),
        ("local", None),
    ],
)
def test_sample_data_refuses_non_local_targets(app_env: str, url: str | None) -> None:
    with pytest.raises(SystemExit):
        seed.require_local(Settings(app_env=app_env, database_url=url))


@pytest.mark.parametrize(
    "path", ["/api/v1/events", f"/api/v1/events/{uuid.uuid4()}", "/api/v1/event-categories"]
)
def test_database_outage_is_a_503_without_details(path: str) -> None:
    url = "postgresql://user:secret@127.0.0.1:1/missing"
    api = TestClient(create_app(Settings(app_env="local", database_url=url)))

    response = api.get(path)

    assert response.status_code == 503
    assert response.json() == {"detail": "Service unavailable"}


def test_exhausted_connection_pool_is_a_503() -> None:
    def busy() -> None:
        raise PoolTimeoutError("pool is full")

    app = create_app(Settings(app_env="local"))
    app.dependency_overrides[get_session] = busy

    assert TestClient(app).get("/api/v1/events").status_code == 503


@pytest.mark.parametrize("variable", ["PGHOSTADDR", "PGSERVICE"])
def test_sample_data_refuses_redirecting_environment(
    variable: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(variable, "elsewhere")
    settings = Settings(app_env="local", database_url="postgresql://u:p@localhost/igbo")

    with pytest.raises(SystemExit):
        seed.require_local(settings)


# 02:00 UTC on 1 January is still 31 December in St. Louis.
NEW_YEAR_UTC = datetime(2027, 1, 1, 2, tzinfo=UTC)


def local(year: int, month: int, day: int) -> datetime:
    return datetime(year, month, day, tzinfo=LOCAL_ZONE)


@pytest.mark.parametrize(
    ("period", "expected"),
    [
        (Period.ALL, None),
        (Period.THIS_MONTH, (local(2026, 12, 1), local(2027, 1, 1))),
        (Period.NEXT_THREE_MONTHS, (local(2026, 12, 31), local(2027, 3, 31))),
        (Period.THIS_YEAR, (local(2026, 1, 1), local(2027, 1, 1))),
    ],
)
def test_periods_follow_the_st_louis_calendar(period: Period, expected: tuple | None) -> None:
    assert period_window(period, NEW_YEAR_UTC) == expected


def test_period_filter_limits_by_date(api: TestClient, db_session: Session) -> None:
    add_event(db_session, "soon", days=1)
    add_event(db_session, "far off", days=200)

    assert titles(api, period="next_3_months") == ["soon"]
    assert titles(api, period="all") == ["soon", "far off"]


def test_running_multi_day_event_stays_in_this_month(api: TestClient, db_session: Session) -> None:
    event = add_event(db_session, "convention", days=-40)
    event.ends_at = datetime.now(UTC) + timedelta(days=2)
    db_session.commit()

    assert titles(api, period="this_month") == ["convention"]
