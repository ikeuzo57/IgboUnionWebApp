"""The member portal's own endpoints: a member sees their own record, dues and attendance, and
nobody else's."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from auth_support import ISSUER, Signer
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import link_member
from app.config import Settings
from app.db import get_session
from app.main import create_app
from app.modules.auth import service as auth_service
from app.modules.auth.models import AuditLog
from app.modules.auth.tokens import SigningKeys, TokenVerifier
from app.modules.members import repository as members
from app.modules.members.models import Member
from app.modules.new_membership.models import NewMembership

ME = "/api/v1/me"
DUES = "/api/v1/admin/dues"
APPLICATIONS = "/api/v1/admin/applications"
ATTENDANCE = "/api/v1/admin/attendance"
RECEIVED = "2026-01-02"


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
def treasurer(officer) -> dict[str, str]:
    return officer("TREASURER")


@pytest.fixture
def second_treasurer(officer) -> dict[str, str]:
    return officer("TREASURER")


@pytest.fixture
def secretary(officer) -> dict[str, str]:
    return officer("SECRETARY")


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


def joined(api: TestClient, db_session: Session, headers: dict, **values) -> Member:
    """A member approved through the API (so the registration payment and the charges exist)."""
    row = application(db_session, **values)
    body = {"received_on": RECEIVED, "method": "cash", "registration_received": True}
    response = api.post(f"{APPLICATIONS}/{row.id}/approve", headers=headers, json=body)
    assert response.status_code == 200, response.text
    return db_session.scalar(select(Member).where(Member.application_id == row.id))


def bare_member(db_session: Session, **values) -> Member:
    """A member with no charges at all."""
    row = application(db_session, status="approved", **values)
    member = members.create_from_application(db_session, row)
    db_session.flush()
    return member


def sign_in(db_session: Session, signer: Signer, member: Member, aal: str = "aal1") -> dict:
    """Link a new sign-in account to the member (as accepting an invitation will) and return its
    headers. A member alone needs no second factor."""
    user_id = uuid.uuid4()
    link_member.run(db_session, member.member_no, user_id, reason="test")
    return {"Authorization": f"Bearer {signer.token(user_id, aal=aal)}"}


def owed(api: TestClient, headers: dict, member: Member) -> dict:
    return api.get(f"{DUES}/members/{member.id}", headers=headers).json()


def settle(api: TestClient, treasurer: dict, other: dict, member: Member) -> None:
    """Pay everything that is owed, approved by a second officer."""
    now = owed(api, treasurer, member)
    body = {
        "received_on": RECEIVED,
        "method": "check",
        "reference": "9001",
        "registration_cents": now["registration"]["balance_cents"],
        "superfund_cents": now["superfund"]["balance_cents"],
        "dues_cents": now["dues"]["balance_cents"],
    }
    saved = api.post(f"{DUES}/members/{member.id}/payments", headers=treasurer, json=body)
    assert saved.status_code == 201, saved.text
    approved = api.post(f"{DUES}/payments/{saved.json()['id']}/approve", headers=other)
    assert approved.status_code == 200, approved.text


def meeting(api: TestClient, headers: dict, days: int = -3) -> str:
    when = datetime.now(UTC) + timedelta(days=days)
    body = {"title": "Monthly general meeting", "starts_at": when.isoformat(), "place": "Hall"}
    response = api.post(f"{ATTENDANCE}/meetings", headers=headers, json=body)
    assert response.status_code == 201, response.text
    return response.json()["id"]


def register(api: TestClient, headers: dict, meeting_id: str, *entries: tuple[Member, str]) -> None:
    body = {"entries": [{"member_id": str(m.id), "status": s} for m, s in entries]}
    response = api.post(f"{ATTENDANCE}/meetings/{meeting_id}/register", headers=headers, json=body)
    assert response.status_code == 200, response.text


def test_a_member_sees_their_own_dashboard(api, db_session, signer, treasurer, secretary) -> None:
    ada = joined(api, db_session, treasurer, first_name="Ada", last_name="Obi")
    headers = sign_in(db_session, signer, ada)
    first = meeting(api, secretary, -5)
    second = meeting(api, secretary, -4)
    register(api, secretary, first, (ada, "present"))
    register(api, secretary, second, (ada, "absent"))

    response = api.get(f"{ME}/dashboard", headers=headers)

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["member"]["member_no"] == ada.member_no
    assert (body["member"]["first_name"], body["member"]["last_name"]) == ("Ada", "Obi")
    assert body["dues"]["status"] == "due"
    assert body["dues"]["balance_cents"] == owed(api, treasurer, ada)["total_balance_cents"] > 0
    assert len(body["recent_payments"]) == 1
    assert body["recent_payments"][0]["total_cents"] == 5_000
    attendance = body["attendance"]
    assert (attendance["present"], attendance["excused"], attendance["absent"]) == (1, 0, 1)
    assert attendance["per_year"] == 10
    assert response.headers["cache-control"] == "private, no-store"


def test_the_dues_card_says_none_due_or_current(
    api, db_session, signer, treasurer, second_treasurer
) -> None:
    nothing = bare_member(db_session)
    assert (
        api.get(f"{ME}/dashboard", headers=sign_in(db_session, signer, nothing)).json()["dues"][
            "status"
        ]
        == "none"
    )

    ada = joined(api, db_session, treasurer)
    headers = sign_in(db_session, signer, ada)
    due = api.get(f"{ME}/dashboard", headers=headers).json()["dues"]
    assert due["status"] == "due" and due["paid_up_year"] is None

    settle(api, treasurer, second_treasurer, ada)

    current = api.get(f"{ME}/dashboard", headers=headers).json()["dues"]
    assert current["status"] == "current" and current["balance_cents"] == 0
    assert current["paid_up_year"] == datetime.now(UTC).year


def test_my_dues_lists_my_payments_and_hides_what_officers_wrote(
    api, db_session, signer, treasurer, second_treasurer
) -> None:
    ada = joined(api, db_session, treasurer)
    headers = sign_in(db_session, signer, ada)
    settle(api, treasurer, second_treasurer, ada)
    # A rejected attempt and a payment that was taken back.
    rejected = api.post(
        f"{DUES}/members/{ada.id}/payments",
        headers=treasurer,
        json={"received_on": RECEIVED, "method": "cash", "dues_cents": 100},
    ).json()
    api.post(
        f"{DUES}/payments/{rejected['id']}/reject",
        headers=second_treasurer,
        json={"reason": "Secret officer note"},
    )

    response = api.get(f"{ME}/dues", headers=headers)

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["status"] == "current"
    assert [p["status"] for p in body["payments"]] == ["approved", "approved"]
    assert all(p["total_cents"] > 0 for p in body["payments"])
    assert body["registration"]["balance_cents"] == 0
    text = response.text
    for hidden in (
        "Secret officer note",
        "decision_reason",
        "entered_by_me",
        "created_by",
        "reason",
    ):
        assert hidden not in text


def test_a_reversed_payment_is_marked_and_the_reversal_is_not_listed(
    api, db_session, signer, treasurer, second_treasurer
) -> None:
    ada = joined(api, db_session, treasurer)
    headers = sign_in(db_session, signer, ada)
    payment = owed(api, treasurer, ada)["payments"][-1]
    reversal = api.post(
        f"{DUES}/payments/{payment['id']}/reverse",
        headers=treasurer,
        json={"reason": "Entered twice by mistake"},
    )
    assert reversal.status_code == 201, reversal.text
    approved = api.post(
        f"{DUES}/payments/{reversal.json()['id']}/approve", headers=second_treasurer
    )
    assert approved.status_code == 200, approved.text

    body = api.get(f"{ME}/dues", headers=headers).json()

    assert [(p["id"], p["reversed"]) for p in body["payments"]] == [(payment["id"], True)]
    assert "Entered twice" not in str(body)


def test_my_attendance_counts_the_year_and_lists_the_meetings(
    api, db_session, signer, treasurer, secretary
) -> None:
    ada = joined(api, db_session, treasurer)
    headers = sign_in(db_session, signer, ada)
    meetings = [meeting(api, secretary, -days) for days in (6, 5, 4)]
    register(api, secretary, meetings[0], (ada, "present"))
    register(api, secretary, meetings[1], (ada, "excused"))
    register(api, secretary, meetings[2], (ada, "present"))
    # A correction: only the final status is shown, never the reason.
    api.post(
        f"{ATTENDANCE}/meetings/{meetings[1]}/members/{ada.id}/correct",
        headers=secretary,
        json={"seen_status": "excused", "new_status": "absent", "reason": "Secret reason"},
    )
    future = meeting(api, secretary, 20)

    response = api.get(f"{ME}/attendance", headers=headers)

    body = response.json()
    assert (body["present"], body["excused"], body["absent"]) == (2, 0, 1)
    assert [m["status"] for m in body["meetings"]] == ["present", "absent", "present"]
    assert future not in str(body)
    assert "Secret reason" not in response.text and "adjustments" not in response.text
    last_year = api.get(f"{ME}/attendance", headers=headers, params={"year": 2000}).json()
    assert last_year["meetings"] == [] and last_year["present"] == 0
    assert api.get(f"{ME}/attendance", headers=headers, params={"year": 1999}).status_code == 422


def test_each_member_sees_only_their_own_data(
    api, db_session, signer, treasurer, secretary
) -> None:
    ada = joined(api, db_session, treasurer, first_name="Ada", last_name="One")
    bola = joined(api, db_session, treasurer, first_name="Bola", last_name="Two")
    ada_headers, bola_headers = sign_in(db_session, signer, ada), sign_in(db_session, signer, bola)
    held = meeting(api, secretary)
    register(api, secretary, held, (ada, "present"), (bola, "absent"))

    mine = api.get(f"{ME}/dashboard", headers=ada_headers).json()
    theirs = api.get(f"{ME}/dashboard", headers=bola_headers).json()

    assert mine["member"]["member_no"] == ada.member_no
    assert theirs["member"]["member_no"] == bola.member_no
    assert (mine["attendance"]["present"], theirs["attendance"]["absent"]) == (1, 1)
    assert bola.member_no not in str(mine) and "Bola" not in str(mine)
    # There is no way to name someone else: no id is accepted.
    assert api.get(f"{ME}/dues/{bola.id}", headers=ada_headers).status_code == 404
    assert (
        api.get(f"{ME}/attendance", headers=ada_headers, params={"member_id": str(bola.id)}).json()[
            "present"
        ]
        == 1
    )


@pytest.mark.parametrize("path", ["dashboard", "dues", "attendance"])
def test_only_a_linked_active_member_gets_in(
    api, db_session, signer, officer, treasurer, path
) -> None:
    assert api.get(f"{ME}/{path}").status_code == 401
    # An officer who is not a member.
    assert api.get(f"{ME}/{path}", headers=officer("SECRETARY")).status_code == 403
    assert api.get(f"{ME}/{path}", headers=officer()).status_code == 403
    # The role without a member record behind it.
    unlinked = uuid.uuid4()
    auth_service.grant_role(db_session, unlinked, "MEMBER", actor_id=None, actor_kind="cli")
    token = signer.token(unlinked, aal="aal1")
    assert api.get(f"{ME}/{path}", headers={"Authorization": f"Bearer {token}"}).status_code == 404
    # A member who has left.
    gone = joined(api, db_session, treasurer)
    headers = sign_in(db_session, signer, gone)
    gone.status = "inactive"
    db_session.flush()
    assert api.get(f"{ME}/{path}", headers=headers).status_code == 403


def test_a_member_who_is_also_an_officer_needs_the_second_factor(
    api, db_session, signer, treasurer
) -> None:
    ada = joined(api, db_session, treasurer)
    user_id = uuid.uuid4()
    link_member.run(db_session, ada.member_no, user_id, reason="test")
    auth_service.grant_role(db_session, user_id, "SECRETARY", actor_id=None, actor_kind="cli")
    db_session.flush()

    weak = {"Authorization": f"Bearer {signer.token(user_id, aal='aal1')}"}
    strong = {"Authorization": f"Bearer {signer.token(user_id, aal='aal2')}"}

    assert api.get(f"{ME}/dashboard", headers=weak).status_code == 403
    assert api.get(f"{ME}/dashboard", headers=strong).status_code == 200


# --- the local link helper ----------------------------------------------------------------------


def test_linking_sets_the_account_and_the_role_and_is_audited(db_session: Session) -> None:
    ada = bare_member(db_session)
    user_id = uuid.uuid4()

    assert link_member.run(db_session, ada.member_no, user_id, reason="local test") is (
        link_member.Result.LINKED
    )

    assert db_session.get(Member, ada.id).auth_user_id == user_id
    assert "MEMBER" in auth_service.repository.roles_and_permissions(db_session, user_id)[0]
    rows = db_session.scalars(
        select(AuditLog).where(AuditLog.action.in_(["member.link", "role.grant"]))
    )
    logged = " ".join(f"{row.action} {row.detail} {row.target_id}" for row in rows)
    assert "member.link" in logged and "local test" in logged
    # Ids and the reason only: no name, email or phone.
    assert ada.first_name not in logged and ada.email not in logged


def test_linking_again_changes_nothing_and_a_clash_is_refused(db_session: Session) -> None:
    ada, bola = bare_member(db_session), bare_member(db_session)
    first, second = uuid.uuid4(), uuid.uuid4()
    link_member.run(db_session, ada.member_no, first, reason="t")

    assert (
        link_member.run(db_session, ada.member_no, first, reason="t")
        is link_member.Result.UNCHANGED
    )
    with pytest.raises(link_member.Refused):  # the member already has an account
        link_member.run(db_session, ada.member_no, second, reason="t")
    with pytest.raises(link_member.Refused):  # the account already belongs to a member
        link_member.run(db_session, bola.member_no, first, reason="t")
    with pytest.raises(link_member.Refused):  # no such member
        link_member.run(db_session, "IU-0000-0000", second, reason="t")


def test_unlinking_takes_the_account_and_the_role_away(db_session: Session) -> None:
    ada = bare_member(db_session)
    user_id = uuid.uuid4()
    link_member.run(db_session, ada.member_no, user_id, reason="t")

    done = link_member.run(db_session, ada.member_no, user_id, reason="t", unlink=True)
    again = link_member.run(db_session, ada.member_no, user_id, reason="t", unlink=True)

    assert done is link_member.Result.UNLINKED and again is link_member.Result.UNCHANGED
    assert db_session.get(Member, ada.id).auth_user_id is None
    assert "MEMBER" not in auth_service.repository.roles_and_permissions(db_session, user_id)[0]


def test_the_command_refuses_without_confirm(capsys: pytest.CaptureFixture) -> None:
    args = ["--member-no", "IU-2026-0001", "--auth-user-id", str(uuid.uuid4()), "--reason", "t"]

    assert link_member.main(args) == 2
    assert "--confirm" in capsys.readouterr().err


@pytest.mark.parametrize(
    ("url", "env", "local"),
    [
        ("postgresql+psycopg://u:p@localhost:5432/x", "local", True),
        ("postgresql+psycopg://u:p@127.0.0.1/x", "local", True),
        ("postgresql+psycopg://u:p@db:5432/x", "local", True),
        # A local label on a remote database is not enough.
        ("postgresql+psycopg://u:p@db.project.supabase.co/x", "local", False),
        ("postgresql+psycopg://u:p@localhost/x?host=db.project.supabase.co", "local", False),
        ("postgresql+psycopg://u:p@localhost/x?hostaddr=203.0.113.5", "local", False),
        # And a local host with another environment label is refused too.
        ("postgresql+psycopg://u:p@localhost/x", "uat", False),
        ("postgresql+psycopg://u:p@localhost/x", "production", False),
    ],
)
def test_the_command_runs_only_against_a_database_on_this_machine(url, env, local) -> None:
    assert link_member.is_local_database(url, env) is local


def test_the_command_refuses_a_remote_database_even_when_labelled_local(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture
) -> None:
    monkeypatch.setenv("APP_ENV", "local")
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://u:p@db.project.supabase.co/x")
    args = ["--member-no", "IU-2026-0001", "--auth-user-id", str(uuid.uuid4()), "--reason", "t"]

    assert link_member.main([*args, "--confirm"]) == 2
    assert "on this machine" in capsys.readouterr().err
    assert "supabase" not in capsys.readouterr().out


def test_a_member_who_has_left_cannot_be_linked(db_session: Session) -> None:
    gone = bare_member(db_session)
    gone.status = "inactive"
    db_session.flush()

    with pytest.raises(link_member.Refused):
        link_member.run(db_session, gone.member_no, uuid.uuid4(), reason="t")


def test_linking_again_puts_right_a_role_that_was_taken_away(db_session: Session) -> None:
    ada = bare_member(db_session)
    user_id = uuid.uuid4()
    link_member.run(db_session, ada.member_no, user_id, reason="t")
    auth_service.revoke_role(db_session, user_id, "MEMBER", actor_id=None, actor_kind="cli")

    again = link_member.run(db_session, ada.member_no, user_id, reason="t")

    assert again is link_member.Result.LINKED
    assert "MEMBER" in auth_service.repository.roles_and_permissions(db_session, user_id)[0]


def test_taking_the_member_role_away_closes_the_portal_at_once(
    api, db_session, signer, treasurer
) -> None:
    ada = joined(api, db_session, treasurer)
    headers = sign_in(db_session, signer, ada)
    assert api.get(f"{ME}/dashboard", headers=headers).status_code == 200
    user_id = ada.auth_user_id

    auth_service.revoke_role(db_session, user_id, "MEMBER", actor_id=None, actor_kind="cli")
    db_session.flush()

    assert api.get(f"{ME}/dashboard", headers=headers).status_code == 403
