import uuid
from datetime import date, timedelta

import pytest
from auth_support import ISSUER, Signer
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import get_session
from app.main import create_app
from app.modules.auth import service as auth_service
from app.modules.auth.models import AuditLog
from app.modules.auth.tokens import SigningKeys, TokenVerifier
from app.modules.sponsors import service

URL = "/api/v1/admin/sponsors"
TODAY = date(2027, 3, 10)


@pytest.fixture
def signer() -> Signer:
    return Signer()


@pytest.fixture
def api(db_session: Session, signer: Signer, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setattr(service, "today", lambda: TODAY)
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
def secretary(officer) -> dict[str, str]:
    return officer("SECRETARY")


def create(api: TestClient, headers: dict, name: str = "Ada Foods", **fields) -> str:
    response = api.post(URL, headers=headers, json={"name": name, **fields})
    assert response.status_code == 201, response.text
    return response.json()["id"]


def detail(api: TestClient, headers: dict, sponsor_id: str) -> dict:
    return api.get(f"{URL}/{sponsor_id}", headers=headers).json()


def act(api: TestClient, headers: dict, sponsor_id: str, action: str) -> int:
    body = {"version": detail(api, headers, sponsor_id)["version"]}
    return api.post(f"{URL}/{sponsor_id}/{action}", headers=headers, json=body).status_code


def names(api: TestClient) -> list[str]:
    return [item["name"] for item in api.get("/api/v1/sponsors").json()]


def actions(db_session: Session) -> list[str]:
    query = select(AuditLog.action).where(AuditLog.action.startswith("sponsor."))
    return sorted(db_session.scalars(query))


def every_request(api: TestClient, headers: dict, sponsor_id: str) -> list[int]:
    """List, read, create, update, publish and hide, in that order."""
    one = f"{URL}/{sponsor_id}"
    old = {"version": "2000-01-01T00:00:00Z"}
    return [
        api.get(URL, headers=headers).status_code,
        api.get(one, headers=headers).status_code,
        api.post(URL, headers=headers, json={"name": "X"}).status_code,
        api.post(one, headers=headers, json={"name": "X", **old}).status_code,
        api.post(f"{one}/publish", headers=headers, json=old).status_code,
        api.post(f"{one}/hide", headers=headers, json=old).status_code,
    ]


@pytest.mark.parametrize("roles", [(), ("MEMBER",), ("TREASURER",), ("SUPER_ADMIN",)])
def test_others_can_neither_see_nor_change_them(
    api: TestClient, db_session: Session, officer, secretary, roles
) -> None:
    sponsor_id = create(api, secretary)

    assert every_request(api, officer(*roles), sponsor_id) == [403] * 6
    assert every_request(api, {}, sponsor_id) == [401] * 6
    assert every_request(api, officer("SECRETARY", aal="aal1"), sponsor_id) == [403] * 6
    assert actions(db_session) == ["sponsor.create"]


def test_the_executive_reads_only(api: TestClient, officer, secretary) -> None:
    sponsor_id = create(api, secretary)
    executive = officer("EXECUTIVE")

    assert every_request(api, executive, sponsor_id) == [200, 200, 403, 403, 403, 403]
    assert detail(api, executive, sponsor_id)["can_manage"] is False


def test_shown_only_while_published(api: TestClient, db_session: Session, secretary) -> None:
    sponsor_id = create(api, secretary, tagline="Food", website_url="https://ada.example")
    assert names(api) == []

    assert act(api, secretary, sponsor_id, "publish") == 200
    assert api.get("/api/v1/sponsors").json() == [
        {
            "name": "Ada Foods",
            "tagline": "Food",
            "website_url": "https://ada.example",
            "logo_path": None,
            "logo": None,
        }
    ]
    assert act(api, secretary, sponsor_id, "publish") == 409

    assert act(api, secretary, sponsor_id, "hide") == 200
    assert names(api) == []
    assert actions(db_session) == ["sponsor.create", "sponsor.hide", "sponsor.publish"]


@pytest.mark.parametrize(
    ("starts", "ends", "shown"),
    [
        (None, None, True),
        (0, 0, True),
        (1, None, False),
        (None, -1, False),
        (-5, 5, True),
    ],
)
def test_shown_only_between_its_dates(api: TestClient, secretary, starts, ends, shown) -> None:
    def day(offset: int | None) -> str | None:
        return None if offset is None else (TODAY + timedelta(days=offset)).isoformat()

    sponsor_id = create(api, secretary, starts_on=day(starts), ends_on=day(ends))
    act(api, secretary, sponsor_id, "publish")

    assert (names(api) == ["Ada Foods"]) is shown
    assert detail(api, secretary, sponsor_id)["showing"] is shown


def test_order_is_by_position_then_name_and_the_count_follows(api: TestClient, secretary) -> None:
    assert api.get("/api/v1/stats").json()["sponsors"] is None
    for name, order in (("zebra", 2), ("Beta", 5), ("alpha", 5)):
        act(api, secretary, create(api, secretary, name, sort_order=order), "publish")
    create(api, secretary, "Hidden")

    assert names(api) == ["zebra", "alpha", "Beta"]
    assert api.get("/api/v1/stats").json()["sponsors"] == 3
    assert len(api.get(URL, headers=secretary).json()["items"]) == 4


def test_an_out_of_date_save_changes_nothing(
    api: TestClient, db_session: Session, secretary
) -> None:
    sponsor_id = create(api, secretary)
    seen = {"version": detail(api, secretary, sponsor_id)["version"]}
    first = api.post(f"{URL}/{sponsor_id}", headers=secretary, json={"name": "First", **seen})
    second = api.post(f"{URL}/{sponsor_id}", headers=secretary, json={"name": "Second", **seen})

    assert (first.status_code, second.status_code) == (200, 409)
    assert detail(api, secretary, sponsor_id)["name"] == "First"
    assert actions(db_session) == ["sponsor.create", "sponsor.update"]


@pytest.mark.parametrize(
    "changes",
    [
        {"name": " "},
        {"name": "x" * 101},
        {"name": "hidden\u202etext"},
        {"tagline": "x" * 151},
        {"website_url": "http://ada.example"},
        {"website_url": "javascript:alert(1)"},
        {"website_url": "https://bank.example@evil.example"},
        {"website_url": "https://localhost"},
        {"website_url": "https://ada.example/a b"},
        {"website_url": "https://ada.example\\@evil.example"},
        {"website_url": "https://\u0430da.example"},
        {"website_url": "https://xn--ada-8cd.example"},
        {"website_url": "https://sub.xn--ada-8cd.example"},
        {"website_url": "https://192.168.0.1/ada"},
        {"website_url": "https://ada.example:notaport"},
        {"sort_order": 0},
        {"starts_on": "2027-02-02", "ends_on": "2027-02-01"},
        {"is_published": True},
    ],
)
def test_bad_input_is_refused(api: TestClient, db_session: Session, secretary, changes) -> None:
    response = api.post(URL, headers=secretary, json={"name": "Ada Foods", **changes})

    assert response.status_code == 422
    assert actions(db_session) == []


def test_empty_optional_fields_are_stored_as_nothing(api: TestClient, secretary) -> None:
    sponsor_id = create(api, secretary, tagline="  ", website_url="")

    body = detail(api, secretary, sponsor_id)
    assert (body["tagline"], body["website_url"]) == (None, None)


def test_an_unknown_sponsor(api: TestClient, secretary) -> None:
    codes = every_request(api, secretary, str(uuid.uuid4()))

    assert [codes[1], *codes[3:]] == [404] * 4


def test_a_changed_link_is_recorded_with_where_it_pointed(
    api: TestClient, db_session: Session, secretary
) -> None:
    sponsor_id = create(api, secretary, website_url="https://ada.example")
    version = detail(api, secretary, sponsor_id)["version"]
    body = {"name": "Ada Foods", "website_url": "https://new.example", "version": version}

    assert api.post(f"{URL}/{sponsor_id}", headers=secretary, json=body).status_code == 200

    [entry] = [e for e in db_session.scalars(select(AuditLog)) if e.action == "sponsor.update"]
    assert entry.detail == {
        "fields": ["website_url"],
        "website_url": {"from": "https://ada.example", "to": "https://new.example"},
    }


def test_saving_without_changes_leaves_the_version_and_the_log_alone(
    api: TestClient, db_session: Session, secretary
) -> None:
    sponsor_id = create(api, secretary)
    before = detail(api, secretary, sponsor_id)
    body = {"name": "Ada Foods", "version": before["version"]}

    assert api.post(f"{URL}/{sponsor_id}", headers=secretary, json=body).status_code == 200

    assert detail(api, secretary, sponsor_id)["version"] == before["version"]
    assert actions(db_session) == ["sponsor.create"]
