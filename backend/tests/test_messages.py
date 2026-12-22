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
from app.modules.contact.models import ContactMessage

URL = "/api/v1/admin/messages"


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


def add(db_session: Session, status: str = "new", **fields) -> str:
    message = ContactMessage(
        name=fields.get("name", "Ada Obi"),
        email=fields.get("email", "ada@example.org"),
        subject=fields.get("subject", "Dues question"),
        message=fields.get("message", "When are dues <b>due</b>?\nThanks."),
        status=status,
    )
    db_session.add(message)
    db_session.flush()
    return str(message.id)


def actions(db_session: Session) -> list[str]:
    query = select(AuditLog.action).where(AuditLog.action.startswith("message."))
    return sorted(db_session.scalars(query))


def test_the_list_is_filtered_by_view_and_newest_first(
    api: TestClient, db_session: Session, secretary
) -> None:
    new = add(db_session, "new", subject="A")
    read = add(db_session, "read", subject="B")
    archived = add(db_session, "archived", subject="C")

    def ids(view: str) -> list[str]:
        body = api.get(URL, params={"view": view}, headers=secretary).json()
        return [item["id"] for item in body["items"]]

    assert ids("new") == [new]
    assert ids("read") == [read]
    assert ids("archived") == [archived]
    assert set(ids("all")) == {new, read, archived}
    assert api.get(URL, params={"view": "x"}, headers=secretary).status_code == 422


def test_the_list_never_carries_the_text(api: TestClient, db_session: Session, secretary) -> None:
    add(db_session)

    [item] = api.get(URL, headers=secretary).json()["items"]

    assert "message" not in item
    assert item["email"] == "ada@example.org"


def test_counts_show_only_the_new_ones(api: TestClient, db_session: Session, secretary) -> None:
    before = api.get(f"{URL}/counts", headers=secretary).json()["new"]
    add(db_session, "new")
    add(db_session, "read")

    assert api.get(f"{URL}/counts", headers=secretary).json() == {"new": before + 1}


def test_opening_a_new_message_marks_it_read_and_is_audited(
    api: TestClient, db_session: Session, secretary
) -> None:
    message_id = add(db_session)

    first = api.post(f"{URL}/{message_id}/open", headers=secretary).json()
    again = api.post(f"{URL}/{message_id}/open", headers=secretary).json()

    assert first["status"] == "read" and again["status"] == "read"
    assert first["message"] == "When are dues <b>due</b>?\nThanks."
    entries = db_session.scalars(
        select(AuditLog).where(AuditLog.action == "message.read", AuditLog.target_id == message_id)
    ).all()
    assert sorted(entry.detail["from"] for entry in entries) == ["new", "read"]


def test_opening_an_archived_message_leaves_it_archived(
    api: TestClient, db_session: Session, secretary
) -> None:
    message_id = add(db_session, "archived")

    assert api.post(f"{URL}/{message_id}/open", headers=secretary).json()["status"] == "archived"


def test_archiving_and_restoring(api: TestClient, db_session: Session, secretary) -> None:
    message_id = add(db_session, "read")

    def change(seen: str, new: str):
        return api.post(
            f"{URL}/{message_id}/status",
            headers=secretary,
            json={"seen_status": seen, "status": new},
        )

    assert change("read", "archived").json() == {"status": "archived"}
    assert change("archived", "new").json() == {"status": "new"}
    assert actions(db_session) == ["message.status", "message.status"]


def test_a_change_from_a_stale_screen_does_nothing(
    api: TestClient, db_session: Session, secretary
) -> None:
    message_id = add(db_session, "archived")
    body = {"seen_status": "read", "status": "archived"}

    assert api.post(f"{URL}/{message_id}/status", headers=secretary, json=body).status_code == 409
    assert actions(db_session) == []


def test_asking_for_the_status_it_already_has_changes_nothing(
    api: TestClient, db_session: Session, secretary
) -> None:
    message_id = add(db_session, "archived")
    body = {"seen_status": "archived", "status": "archived"}

    response = api.post(f"{URL}/{message_id}/status", headers=secretary, json=body)

    assert (response.status_code, response.json()) == (200, {"status": "archived"})
    assert actions(db_session) == []


def test_an_unknown_message_is_not_found(api: TestClient, secretary) -> None:
    missing = uuid.uuid4()
    body = {"seen_status": "new", "status": "read"}

    assert api.post(f"{URL}/{missing}/open", headers=secretary).status_code == 404
    assert api.post(f"{URL}/{missing}/status", headers=secretary, json=body).status_code == 404


def test_audit_entries_hold_no_personal_data(
    api: TestClient, db_session: Session, secretary
) -> None:
    message_id = add(db_session, name="Zed Unique", email="zed.unique@example.org")
    api.get(URL, headers=secretary)
    api.post(f"{URL}/{message_id}/open", headers=secretary)
    api.post(
        f"{URL}/{message_id}/status",
        headers=secretary,
        json={"seen_status": "read", "status": "archived"},
    )

    entries = db_session.scalars(select(AuditLog).where(AuditLog.action.startswith("message.")))
    text = " ".join(f"{e.action} {e.target_type} {e.target_id} {e.detail}" for e in entries)
    assert "Zed" not in text and "unique" not in text and "dues" not in text.lower()
    assert {"message.list", "message.read", "message.status"} <= set(actions(db_session))


def every_request(api: TestClient, headers: dict, message_id: str) -> list[int]:
    one = f"{URL}/{message_id}"
    body = {"seen_status": "new", "status": "read"}
    return [
        api.get(URL, headers=headers).status_code,
        api.get(f"{URL}/counts", headers=headers).status_code,
        api.post(f"{one}/open", headers=headers).status_code,
        api.post(f"{one}/status", headers=headers, json=body).status_code,
    ]


@pytest.mark.parametrize(
    "roles",
    [(), ("MEMBER",), ("TREASURER",), ("CONTENT_MANAGER",), ("SUPER_ADMIN",)],
)
def test_nobody_else_can_see_or_change_messages(
    api: TestClient, db_session: Session, officer, roles
) -> None:
    message_id = add(db_session)

    assert every_request(api, officer(*roles), message_id) == [403] * 4
    assert every_request(api, {}, message_id) == [401] * 4
    assert db_session.get(ContactMessage, uuid.UUID(message_id)).status == "new"
    assert actions(db_session) == []


def test_the_president_and_vice_president_may_use_the_inbox(
    api: TestClient, db_session: Session, officer
) -> None:
    message_id = add(db_session)

    assert every_request(api, officer("EXECUTIVE"), message_id) == [
        200,
        200,
        200,
        409,
    ]  # the last: opening already made it read


@pytest.mark.parametrize("role", ["SECRETARY", "EXECUTIVE"])
def test_they_need_the_second_factor(api: TestClient, db_session: Session, officer, role) -> None:
    message_id = add(db_session)

    assert every_request(api, officer(role, aal="aal1"), message_id) == [403] * 4


def test_answers_are_never_cached(api: TestClient, secretary) -> None:
    response = api.get(URL, headers=secretary)

    assert response.headers["cache-control"] == "private, no-store"
