import uuid
from datetime import UTC, date, datetime, timedelta

import pytest
from auth_support import ISSUER, Signer
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import get_session
from app.main import create_app
from app.modules.audit.service import _start_of
from app.modules.auth import service as auth_service
from app.modules.auth.models import AuditLog
from app.modules.auth.tokens import SigningKeys, TokenVerifier
from app.modules.events.service import LOCAL_ZONE

URL = "/api/v1/admin/audit"


@pytest.fixture
def signer() -> Signer:
    return Signer()


@pytest.fixture
def api(db_session: Session, signer: Signer) -> TestClient:
    app = create_app(Settings(app_env="local"))
    app.state.token_verifier = TokenVerifier(ISSUER, SigningKeys(lambda: signer.jwks))
    app.dependency_overrides[get_session] = lambda: db_session
    return TestClient(app)


@pytest.fixture
def officer(db_session: Session, signer: Signer):
    def headers(*roles: str, aal: str = "aal2") -> dict[str, str]:
        user_id = uuid.uuid4()
        for role in roles:
            auth_service.grant_role(db_session, user_id, role, actor_id=None, actor_kind="cli")
        db_session.flush()
        return {"Authorization": f"Bearer {signer.token(user_id, aal=aal)}"}

    return headers


@pytest.fixture
def tech(officer) -> dict[str, str]:
    return officer("SUPER_ADMIN")


def entry(
    db_session: Session,
    action: str = "event.create",
    *,
    actor: uuid.UUID | None = None,
    target: str = "t-1",
    at: datetime | None = None,
    detail: dict | None = None,
) -> AuditLog:
    row = AuditLog(
        actor_id=actor,
        actor_kind="user" if actor else "cli",
        action=action,
        target_type="event",
        target_id=target,
        detail=detail,
        occurred_at=at or datetime.now(UTC),
    )
    db_session.add(row)
    db_session.flush()
    return row


def ids(api: TestClient, headers: dict, **params) -> list[str]:
    response = api.get(URL, headers=headers, params=params)
    assert response.status_code == 200, response.text
    return [item["id"] for item in response.json()["items"]]


def test_entries_come_newest_first_with_everything_stored(
    api: TestClient, db_session: Session, tech
) -> None:
    entry(db_session, "sponsor.hide", target="shown", detail={"from": "new"})

    body = api.get(URL, headers=tech, params={"target_id": "shown"}).json()

    [item] = body["items"]
    assert item["detail"] == {"from": "new"}
    assert set(item) == {
        "id",
        "occurred_at",
        "actor_id",
        "actor_kind",
        "action",
        "target_type",
        "target_id",
        "detail",
        "request_id",
    }
    everything = api.get(URL, headers=tech).json()["items"]
    times = [row["occurred_at"] for row in everything]
    assert times == sorted(times, reverse=True)


def test_the_database_stamps_the_time_so_an_entry_cannot_be_backdated(
    db_session: Session,
) -> None:
    row = entry(db_session, at=datetime(2001, 1, 1, tzinfo=UTC))
    db_session.refresh(row)

    assert row.occurred_at > datetime(2020, 1, 1, tzinfo=UTC)


def test_filters_narrow_the_list(api: TestClient, db_session: Session, tech) -> None:
    person = uuid.uuid4()
    other = uuid.uuid4()
    a = entry(db_session, "message.read", actor=person, target="m-1")
    b = entry(db_session, "message.status", actor=person, target="m-2")
    c = entry(db_session, "message.read", actor=other, target="m-2")

    assert set(ids(api, tech, action="message.read")) >= {str(a.id), str(c.id)}
    assert str(b.id) not in ids(api, tech, action="message.read")
    assert set(ids(api, tech, actor_id=str(person))) == {str(a.id), str(b.id)}
    assert set(ids(api, tech, target_id="m-2")) == {str(b.id), str(c.id)}
    assert ids(api, tech, actor_id=str(person), target_id="m-2", action="message.status") == [
        str(b.id)
    ]


def test_a_day_runs_from_midnight_to_midnight_in_st_louis() -> None:
    # In January St. Louis is six hours behind UTC; in July, five.
    assert _start_of(date(2098, 1, 10)).astimezone(UTC) == datetime(2098, 1, 10, 6, tzinfo=UTC)
    assert _start_of(date(2098, 7, 10)).astimezone(UTC) == datetime(2098, 7, 10, 5, tzinfo=UTC)


def test_date_filters_include_the_last_day_and_exclude_other_days(
    api: TestClient, db_session: Session, tech
) -> None:
    row = entry(db_session, target="dated")
    today = datetime.now(LOCAL_ZONE).date()
    yesterday, tomorrow = today - timedelta(days=1), today + timedelta(days=1)

    def found(**params) -> bool:
        return str(row.id) in ids(api, tech, target_id="dated", **params)

    assert found(date_from=today.isoformat(), date_to=today.isoformat())
    assert found(date_to=today.isoformat())
    assert found(date_from=today.isoformat())
    assert found(date_from=yesterday.isoformat(), date_to=tomorrow.isoformat())
    assert not found(date_to=yesterday.isoformat())
    assert not found(date_from=tomorrow.isoformat())


def test_paging_reports_the_total_and_stays_bounded(
    api: TestClient, db_session: Session, tech
) -> None:
    for number in range(5):
        entry(db_session, "page.test", target=f"p-{number}")

    first = api.get(URL, headers=tech, params={"action": "page.test", "limit": 2}).json()
    last = api.get(
        URL, headers=tech, params={"action": "page.test", "limit": 2, "offset": 4}
    ).json()

    assert (first["total"], len(first["items"])) == (5, 2)
    assert (last["total"], len(last["items"])) == (5, 1)
    for params in ({"limit": 51}, {"limit": 0}, {"offset": -1}, {"offset": 100_001}):
        assert api.get(URL, headers=tech, params=params).status_code == 422


@pytest.mark.parametrize(
    "params",
    [
        {"action": "Bad Action"},
        {"action": "x" * 61},
        {"actor_id": "not-a-uuid"},
        {"target_id": "has space"},
        {"target_id": "a" * 65},
        {"date_from": "yesterday"},
        {"date_to": "9999-12-31"},
        {"date_from": "0001-01-01"},
        {"date_from": "2098-02-02", "date_to": "2098-02-01"},
    ],
)
def test_bad_filters_are_refused(api: TestClient, tech, params) -> None:
    assert api.get(URL, headers=tech, params=params).status_code == 422


def test_the_list_of_actions(api: TestClient, db_session: Session, tech) -> None:
    entry(db_session, "zzz.first")
    entry(db_session, "zzz.first")
    entry(db_session, "zzz.second")

    actions = api.get(f"{URL}/actions", headers=tech).json()["actions"]

    assert actions == sorted(actions)
    assert actions.count("zzz.first") == 1 and "zzz.second" in actions


@pytest.mark.parametrize("roles", [("SUPER_ADMIN",), ("EXECUTIVE", "ROLE_CONFIRMER")])
def test_tech_and_a_president_who_confirms_roles_may_read(api: TestClient, officer, roles) -> None:
    headers = officer(*roles)

    assert api.get(URL, headers=headers).status_code == 200
    assert api.get(f"{URL}/actions", headers=headers).status_code == 200


@pytest.mark.parametrize(
    "roles",
    [
        (),
        ("MEMBER",),
        ("EXECUTIVE",),
        ("SECRETARY",),
        ("TREASURER",),
        ("CONTENT_MANAGER",),
        ("ADMIN",),
    ],
)
def test_nobody_else_may_read(api: TestClient, officer, roles) -> None:
    headers = officer(*roles)

    assert api.get(URL, headers=headers).status_code == 403
    assert api.get(f"{URL}/actions", headers=headers).status_code == 403
    assert api.get(URL).status_code == 401
    assert api.get(f"{URL}/actions").status_code == 401


def test_the_second_factor_is_required(api: TestClient, officer) -> None:
    assert api.get(URL, headers=officer("SUPER_ADMIN", aal="aal1")).status_code == 403


def test_nothing_can_be_changed_through_the_api(api: TestClient, db_session: Session, tech) -> None:
    row = entry(db_session)
    before = db_session.scalar(select(AuditLog.action).where(AuditLog.id == row.id))

    for method in ("post", "put", "patch", "delete"):
        for path in (URL, f"{URL}/{row.id}", f"{URL}/actions"):
            assert getattr(api, method)(path, headers=tech).status_code in (404, 405)
    assert db_session.scalar(select(AuditLog.action).where(AuditLog.id == row.id)) == before


def test_answers_are_never_cached(api: TestClient, tech) -> None:
    response = api.get(URL, headers=tech)

    assert response.headers["cache-control"] == "private, no-store"
    assert response.headers["vary"] == "Authorization"


def test_reading_the_log_does_not_write_to_it(api: TestClient, db_session: Session, tech) -> None:
    before = db_session.scalar(select(AuditLog.id).order_by(AuditLog.occurred_at.desc()).limit(1))

    api.get(URL, headers=tech)
    api.get(f"{URL}/actions", headers=tech)

    after = db_session.scalar(select(AuditLog.id).order_by(AuditLog.occurred_at.desc()).limit(1))
    assert before == after
