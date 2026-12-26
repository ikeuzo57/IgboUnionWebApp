import json
import uuid

import pytest
from auth_support import EMAIL, ISSUER, Signer
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import get_session
from app.main import create_app
from app.modules.auth import service as auth_service
from app.modules.auth.models import AuditLog
from app.modules.auth.tokens import SigningKeys, TokenVerifier
from app.modules.members.models import Member
from app.modules.new_membership.models import NewMembership

URL = "/api/v1/admin/applications"
# What the approval step takes: the $50 received, and nothing more.
PAY = {"received_on": "2026-01-02", "method": "cash", "registration_received": True}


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
    def headers(*roles: str, aal: str = "aal2", **token) -> dict[str, str]:
        user_id = uuid.uuid4()
        for role in roles:
            auth_service.grant_role(db_session, user_id, role, actor_id=None, actor_kind="cli")
        db_session.flush()
        return {"Authorization": f"Bearer {signer.token(user_id, aal=aal, **token)}"}

    return headers


def application(db_session: Session, **values) -> NewMembership:
    row = NewMembership(
        **{
            "first_name": "Ada",
            "last_name": "Example",
            "email": f"{uuid.uuid4().hex}@example.org",
            "phone": "314-555-0100",
            "marital_status": "single",
            "birth_month": 5,
            "birth_day": 4,
            "heard_about": "event",
            "privacy_notice_accepted_at": "2026-12-01T00:00:00Z",
            "privacy_notice_version": "test",
            **values,
        }
    )
    db_session.add(row)
    db_session.flush()
    return row


def entries(db_session: Session, prefix: str = "application.") -> list[AuditLog]:
    query = select(AuditLog).where(AuditLog.action.startswith(prefix))
    return list(db_session.scalars(query))


def statuses(api: TestClient, headers: dict, application_id) -> list[int]:
    """List, read, approve and reject, in that order."""
    one = f"{URL}/{application_id}"
    reject = {"reason": "no", "seen_status": "submitted"}
    return [
        api.get(URL, headers=headers).status_code,
        api.get(one, headers=headers).status_code,
        api.post(f"{one}/approve", headers=headers, json=PAY).status_code,
        api.post(f"{one}/reject", headers=headers, json=reject).status_code,
    ]


# --- who may do what --------------------------------------------------------------------------


def test_signed_out_is_refused(api: TestClient, db_session: Session) -> None:
    row = application(db_session)

    assert statuses(api, {}, row.id) == [401, 401, 401, 401]


@pytest.mark.parametrize(
    "roles", [(), ("MEMBER",), ("SUPER_ADMIN",), ("ROLE_CONFIRMER",), ("CONTENT_MANAGER",)]
)
def test_others_are_refused_and_nothing_changes(
    api: TestClient, db_session: Session, officer, roles
) -> None:
    row = application(db_session)

    assert statuses(api, officer(*roles), row.id) == [403, 403, 403, 403]
    db_session.refresh(row)
    assert row.status == "submitted"
    assert entries(db_session) == []


@pytest.mark.parametrize("role", ["TREASURER", "SECRETARY", "EXECUTIVE"])
def test_without_the_second_factor_an_officer_is_refused(
    api: TestClient, db_session: Session, officer, role
) -> None:
    row = application(db_session)

    assert statuses(api, officer(role, aal="aal1"), row.id) == [403, 403, 403, 403]


def test_a_secretary_reads_but_cannot_decide(api: TestClient, db_session: Session, officer) -> None:
    row = application(db_session)
    headers = officer("SECRETARY")

    assert statuses(api, headers, row.id) == [200, 200, 403, 403]
    body = api.get(f"{URL}/{row.id}", headers=headers).json()
    assert (body["can_approve"], body["can_reject"]) == (False, False)


@pytest.mark.parametrize(("role", "backup"), [("TREASURER", False), ("EXECUTIVE", True)])
def test_approving_records_who_and_flags_a_backup(
    api: TestClient, db_session: Session, officer, role, backup
) -> None:
    row = application(db_session)

    response = api.post(f"{URL}/{row.id}/approve", headers=officer(role), json=PAY)

    assert (response.status_code, response.json()) == (200, {"status": "approved"})
    db_session.refresh(row)
    assert row.status == "approved"
    assert row.decided_by and row.decided_at
    [entry] = entries(db_session, "application.approve")
    assert entry.actor_id == row.decided_by
    assert entry.target_id == str(row.id)
    member = db_session.scalar(select(Member).where(Member.application_id == row.id))
    assert entry.detail == {
        "from": "submitted",
        "member": str(member.id),
        "payment": entry.detail["payment"],
        **({"backup": True} if backup else {}),
    }


def test_a_second_decision_is_refused(api: TestClient, db_session: Session, officer) -> None:
    row = application(db_session)
    headers = officer("TREASURER")
    reject = {"reason": "Duplicate", "seen_status": "submitted"}
    assert api.post(f"{URL}/{row.id}/reject", headers=headers, json=reject).status_code == 200

    assert api.post(f"{URL}/{row.id}/approve", headers=headers, json=PAY).status_code == 409
    assert api.post(f"{URL}/{row.id}/reject", headers=headers, json=reject).status_code == 409
    assert len(entries(db_session)) == 1


def test_a_stale_screen_cannot_overturn_an_approval(
    api: TestClient, db_session: Session, officer
) -> None:
    row = application(db_session)
    headers = officer("TREASURER")
    api.post(f"{URL}/{row.id}/approve", headers=headers, json=PAY)

    stale = {"reason": "Not eligible", "seen_status": "submitted"}
    assert api.post(f"{URL}/{row.id}/reject", headers=headers, json=stale).status_code == 409
    db_session.refresh(row)
    assert row.status == "approved"

    # Knowing it was approved, an officer may still correct the mistake.
    seen = {"reason": "Approved in error", "seen_status": "approved"}
    assert api.post(f"{URL}/{row.id}/reject", headers=headers, json=seen).status_code == 200
    db_session.refresh(row)
    assert (row.status, row.decision_note) == ("rejected", "Approved in error")


def test_rejecting_frees_the_email_address(api: TestClient, db_session: Session, officer) -> None:
    row = application(db_session, email="again@example.org")
    body = {"reason": "Please apply again\nwith your own phone", "seen_status": "submitted"}
    api.post(f"{URL}/{row.id}/reject", headers=officer("TREASURER"), json=body)

    # The one-open-application rule would refuse this if the first were still open.
    assert application(db_session, email="again@example.org").id != row.id


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"reason": "", "seen_status": "submitted"},
        {"reason": "   ", "seen_status": "submitted"},
        {"reason": "x" * 501, "seen_status": "submitted"},
        {"reason": "hidden\u202etext", "seen_status": "submitted"},
        {"reason": "fine", "seen_status": "rejected"},
        {"reason": "fine", "seen_status": "submitted", "status": "approved"},
    ],
)
def test_a_rejection_needs_a_plain_reason(
    api: TestClient, db_session: Session, officer, body
) -> None:
    row = application(db_session)

    response = api.post(f"{URL}/{row.id}/reject", headers=officer("TREASURER"), json=body)

    assert response.status_code == 422
    db_session.refresh(row)
    assert row.status == "submitted"


def test_nobody_decides_their_own_application(
    api: TestClient, db_session: Session, officer
) -> None:
    row = application(db_session, email=EMAIL)
    headers = officer("TREASURER")

    assert statuses(api, headers, row.id) == [200, 200, 403, 403]
    body = api.get(f"{URL}/{row.id}", headers=headers).json()
    assert (body["is_own"], body["can_approve"], body["can_reject"]) == (True, False, False)


def test_a_token_without_an_email_cannot_decide(
    api: TestClient, db_session: Session, officer
) -> None:
    row = application(db_session)
    headers = officer("TREASURER", remove=("email",))

    assert api.post(f"{URL}/{row.id}/approve", headers=headers, json=PAY).status_code == 403


def test_an_unknown_application(api: TestClient, officer) -> None:
    assert statuses(api, officer("TREASURER"), uuid.uuid4())[1:] == [404, 404, 404]


# --- what is shown and recorded ---------------------------------------------------------------


def test_the_list_is_newest_first_filtered_and_paged(
    api: TestClient, db_session: Session, officer
) -> None:
    old = application(db_session, created_at="2026-12-01T00:00:00Z")
    new = application(db_session, created_at="2026-12-02T00:00:00Z")
    application(db_session, status="approved")
    headers = officer("TREASURER")

    pending = api.get(URL, headers=headers).json()
    assert [item["id"] for item in pending["items"]] == [str(new.id), str(old.id)]
    assert pending["total"] == 2
    assert api.get(f"{URL}?view=all", headers=headers).json()["total"] == 3
    assert api.get(f"{URL}?view=rejected", headers=headers).json()["items"] == []
    second = api.get(f"{URL}?limit=1&offset=1", headers=headers).json()
    assert [item["id"] for item in second["items"]] == [str(old.id)]
    assert api.get(f"{URL}?limit=51", headers=headers).status_code == 422
    assert api.get(f"{URL}?view=withdrawn", headers=headers).status_code == 422


def test_the_detail_gives_marital_status_and_birthday_and_no_year(
    api: TestClient, db_session: Session, officer
) -> None:
    row = application(db_session, marital_status="married", birth_month=2, birth_day=29)

    response = api.get(f"{URL}/{row.id}", headers=officer("TREASURER"))

    body = response.json()
    assert (body["marital_status"], body["birth_month"], body["birth_day"]) == ("married", 2, 29)
    assert body["adult_confirmed_at"] is None  # the helper makes an older-style application
    assert "age" not in body and "date_of_birth" not in response.text
    assert response.headers["cache-control"] == "private, no-store"


def test_an_application_from_before_the_question_shows_no_marital_status(
    api: TestClient, db_session: Session, officer
) -> None:
    row = application(db_session, marital_status=None)

    body = api.get(f"{URL}/{row.id}", headers=officer("TREASURER")).json()

    assert body["marital_status"] is None


def test_possible_duplicates_are_pointed_out(api: TestClient, db_session: Session, officer) -> None:
    row = application(db_session)
    same_phone = application(db_session, first_name="Obi", phone="(314) 555 0100")
    same_name = application(db_session, first_name="ADA", phone="314-555-0199")
    application(db_session, first_name="Eze", phone="314-555-0111")

    body = api.get(f"{URL}/{row.id}", headers=officer("TREASURER")).json()

    found = {item["id"]: item["matches"] for item in body["duplicates"]}
    assert found == {str(same_phone.id): ["phone"], str(same_name.id): ["name"]}
    [entry] = entries(db_session, "application.read")
    assert set(entry.detail["also_shown"]) == set(found)


def test_every_read_is_audited_without_personal_data(
    api: TestClient, db_session: Session, officer
) -> None:
    row = application(db_session, first_name="Chinwe", email="chinwe@example.org")
    headers = officer("SECRETARY")

    listed = api.get(URL, headers=headers)
    api.get(f"{URL}/{row.id}", headers=headers)

    assert listed.headers["cache-control"] == "private, no-store"
    recorded = {entry.action: entry for entry in entries(db_session)}
    assert set(recorded) == {"application.list", "application.read"}
    assert recorded["application.list"].detail == {"ids": [str(row.id)]}
    written = json.dumps([[e.target_id, e.detail] for e in recorded.values()])
    assert "Chinwe" not in written
    assert "chinwe" not in written
    assert "555" not in written
    for word in ("married", "single", "birth_", "marital"):
        assert word not in written


def test_refusals_are_not_cacheable_either(api: TestClient, db_session: Session, officer) -> None:
    one = f"{URL}/{application(db_session).id}"
    headers = officer("TREASURER")
    api.post(f"{one}/approve", headers=headers, json=PAY)

    for response, code in (
        (api.get(URL), 401),
        (api.get(URL, headers=officer("MEMBER")), 403),
        (api.get(f"{URL}/{uuid.uuid4()}", headers=headers), 404),
        (api.post(f"{one}/approve", headers=headers, json=PAY), 409),
        (api.post(f"{one}/reject", headers=headers, json={}), 422),
    ):
        assert response.status_code == code
        assert response.headers["cache-control"] == "private, no-store"
