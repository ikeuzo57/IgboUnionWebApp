import uuid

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
from app.modules.events.models import Event

URL = "/api/v1/admin/events"

EVENT = {
    "title": "New Yam Festival",
    "location": "Forest Park",
    "description": "Our yearly celebration.\nAll are welcome.",
    "starts_at": "2098-09-01T17:00:00Z",
    "ends_at": "2098-09-01T22:00:00Z",
    "categories": ["cultural"],
}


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
def secretary(officer) -> dict[str, str]:
    return officer("SECRETARY")


def create(api: TestClient, headers: dict, **changes) -> str:
    response = api.post(URL, headers=headers, json={**EVENT, **changes})
    assert response.status_code == 201, response.text
    return response.json()["id"]


def detail(api: TestClient, headers: dict, event_id: str) -> dict:
    return api.get(f"{URL}/{event_id}", headers=headers).json()


def version(api: TestClient, headers: dict, event_id: str) -> dict:
    return {"version": detail(api, headers, event_id)["version"]}


def act(api: TestClient, headers: dict, event_id: str, action: str) -> int:
    body = version(api, headers, event_id)
    return api.post(f"{URL}/{event_id}/{action}", headers=headers, json=body).status_code


def public(api: TestClient, event_id: str) -> int:
    return api.get(f"/api/v1/events/{event_id}").status_code


def audit(db_session: Session) -> list[AuditLog]:
    query = select(AuditLog).where(AuditLog.action.startswith("event."))
    return list(db_session.scalars(query))


def every_request(api: TestClient, headers: dict, event_id: str) -> list[int]:
    """List, read, create, update, publish, cancel and delete, in that order."""
    one = f"{URL}/{event_id}"
    old = {"version": "2000-01-01T00:00:00Z"}
    return [
        api.get(URL, headers=headers).status_code,
        api.get(one, headers=headers).status_code,
        api.post(URL, headers=headers, json=EVENT).status_code,
        api.post(one, headers=headers, json={**EVENT, **old}).status_code,
        api.post(f"{one}/publish", headers=headers, json=old).status_code,
        api.post(f"{one}/cancel", headers=headers, json=old).status_code,
        api.post(f"{one}/delete", headers=headers, json=old).status_code,
    ]


@pytest.mark.parametrize("roles", [(), ("MEMBER",), ("TREASURER",), ("SUPER_ADMIN",)])
def test_others_can_neither_see_drafts_nor_change_anything(
    api: TestClient, db_session: Session, officer, secretary, roles
) -> None:
    event_id = create(api, secretary)

    assert every_request(api, officer(*roles), event_id) == [403] * 7
    assert every_request(api, {}, event_id) == [401] * 7
    assert every_request(api, officer("SECRETARY", aal="aal1"), event_id) == [403] * 7
    assert detail(api, secretary, event_id)["status"] == "draft"
    assert [entry.action for entry in audit(db_session)] == ["event.create"]


def test_the_executive_reads_but_changes_nothing(api: TestClient, officer, secretary) -> None:
    event_id = create(api, secretary)
    executive = officer("EXECUTIVE")

    assert every_request(api, executive, event_id) == [200, 200, 403, 403, 403, 403, 403]
    body = detail(api, executive, event_id)
    assert not any(body[f"can_{a}"] for a in ("edit", "publish", "cancel", "delete"))


def test_a_content_manager_may_manage_events(api: TestClient, officer) -> None:
    headers = officer("CONTENT_MANAGER")

    assert act(api, headers, create(api, headers), "publish") == 200


def test_an_event_is_public_only_while_published(
    api: TestClient, db_session: Session, secretary
) -> None:
    event_id = create(api, secretary)
    assert public(api, event_id) == 404

    assert act(api, secretary, event_id, "publish") == 200
    assert public(api, event_id) == 200

    assert act(api, secretary, event_id, "cancel") == 200
    assert public(api, event_id) == 404
    assert [e.action for e in audit(db_session)].count("event.cancel") == 1
    body = detail(api, secretary, event_id)
    assert body["status"] == "cancelled"
    assert not any(body[f"can_{a}"] for a in ("edit", "publish", "cancel", "delete"))


def test_only_a_draft_can_be_deleted(api: TestClient, db_session: Session, secretary) -> None:
    published = create(api, secretary)
    act(api, secretary, published, "publish")
    draft = create(api, secretary)

    assert act(api, secretary, published, "delete") == 409
    assert act(api, secretary, draft, "delete") == 200
    assert db_session.get(Event, uuid.UUID(draft)) is None
    assert db_session.get(Event, uuid.UUID(published)) is not None


def test_an_out_of_date_save_changes_nothing(
    api: TestClient, db_session: Session, secretary
) -> None:
    event_id = create(api, secretary)
    seen = version(api, secretary, event_id)
    first = {**EVENT, "title": "First save", **seen}
    second = {**EVENT, "title": "Second save", **seen}

    assert api.post(f"{URL}/{event_id}", headers=secretary, json=first).status_code == 200
    assert api.post(f"{URL}/{event_id}", headers=secretary, json=second).status_code == 409
    for action in ("publish", "delete"):
        response = api.post(f"{URL}/{event_id}/{action}", headers=secretary, json=seen)
        assert response.status_code == 409

    assert detail(api, secretary, event_id)["title"] == "First save"
    [change] = [e for e in audit(db_session) if e.action == "event.update"]
    assert change.detail == {"fields": ["title"]}
    assert "First" not in str(change.detail)


def test_what_was_typed_comes_back(api: TestClient, secretary) -> None:
    event_id = create(api, secretary, categories=["educational", "cultural"])

    body = detail(api, secretary, event_id)

    assert body["categories"] == ["cultural", "educational"]
    assert body["description"] == EVENT["description"]
    assert body["starts_at"].startswith("2098-09-01T17:00:00")


@pytest.mark.parametrize(
    "changes",
    [
        {"title": "  "},
        {"title": "x" * 201},
        {"title": "hidden\u202etext"},
        {"description": ""},
        {"ends_at": "2098-09-01T16:00:00Z"},
        {"starts_at": "2098-09-01T17:00:00"},
        {"starts_at": "1998-09-01T17:00:00Z"},
        {"categories": ["no-such-category"]},
        {"status": "published"},
        {"image_path": "../secret"},
    ],
)
def test_bad_input_is_refused(api: TestClient, db_session: Session, secretary, changes) -> None:
    response = api.post(URL, headers=secretary, json={**EVENT, **changes})

    assert response.status_code == 422
    assert audit(db_session) == []


def test_the_list_views(api: TestClient, secretary) -> None:
    draft = create(api, secretary, title="Draft")
    past = create(api, secretary, starts_at="2001-01-01T10:00:00Z", ends_at="2001-01-01T11:00:00Z")

    def ids(view: str) -> list[str]:
        response = api.get(f"{URL}?view={view}", headers=secretary)
        assert response.headers["cache-control"] == "private, no-store"
        return [item["id"] for item in response.json()["items"]]

    assert draft in ids("drafts") and draft in ids("upcoming")
    assert past in ids("past") and past not in ids("upcoming")
    assert ids("cancelled") == []
    assert {draft, past} <= set(ids("all"))


def test_an_unknown_event(api: TestClient, secretary) -> None:
    assert every_request(api, secretary, str(uuid.uuid4()))[1:2] == [404]
    assert every_request(api, secretary, str(uuid.uuid4()))[3:] == [404] * 4
