import uuid
from datetime import UTC, datetime, timedelta

import pytest
from auth_support import ISSUER, Signer
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import get_session
from app.main import create_app
from app.modules.auth import repository as auth_repository
from app.modules.auth import service as auth_service
from app.modules.auth.models import AuditLog
from app.modules.auth.tokens import SigningKeys, TokenVerifier
from app.modules.members import repository as members
from app.modules.members.models import Member
from app.modules.new_membership.models import NewMembership
from app.modules.roles import service
from app.modules.roles.models import RoleChange
from app.modules.roles.schemas import RoleChangeIn

URL = "/api/v1/admin/roles"


class Account:
    def __init__(self, user_id: uuid.UUID, headers: dict[str, str]) -> None:
        self.id = user_id
        self.headers = headers


@pytest.fixture
def signer() -> Signer:
    return Signer()


@pytest.fixture
def api(db_session: Session, signer: Signer) -> TestClient:
    app = create_app(Settings(app_env="local"))
    app.state.token_verifier = TokenVerifier(ISSUER, SigningKeys(lambda: signer.jwks))
    app.dependency_overrides[get_session] = lambda: db_session
    return TestClient(app)


def member(db_session: Session, first: str, last: str, user_id: uuid.UUID | None = None) -> Member:
    application = NewMembership(
        first_name=first,
        last_name=last,
        email=f"{uuid.uuid4().hex}@example.org",
        phone="314-555-0100",
        marital_status="single",
        birth_month=5,
        birth_day=4,
        heard_about="event",
        privacy_notice_accepted_at="2026-12-01T00:00:00Z",
        privacy_notice_version="test",
        status="approved",
    )
    db_session.add(application)
    db_session.flush()
    row = members.create_from_application(db_session, application)
    row.auth_user_id = user_id
    db_session.flush()
    return row


@pytest.fixture
def account(db_session: Session, signer: Signer):
    """A signed-in person with these roles, and a member record to go with it when named."""

    def make(*roles: str, name: str | None = None, aal: str = "aal2") -> Account:
        user_id = uuid.uuid4()
        for role in roles:
            auth_service.grant_role(db_session, user_id, role, actor_id=None, actor_kind="cli")
        if name:
            member(db_session, name, "Example", user_id)
        db_session.flush()
        return Account(user_id, {"Authorization": f"Bearer {signer.token(user_id, aal=aal)}"})

    return make


@pytest.fixture
def tech(account) -> Account:
    return account("SUPER_ADMIN", name="Tech")


@pytest.fixture
def president(account) -> Account:
    return account("EXECUTIVE", "ROLE_CONFIRMER", name="President")


def holds(db_session: Session, who: Account, role: str) -> bool:
    return auth_repository.has_role(db_session, who.id, role)


def ask(api: TestClient, who: Account, kind: str, role: str, target: Account, **more):
    body = {"kind": kind, "role": role, "target_user_id": str(target.id), "reason": "new term"}
    body.update(more)
    return api.post(f"{URL}/changes", json=body, headers=who.headers)


def decide(api: TestClient, who: Account, change_id: str, action: str, note: str | None = None):
    return api.post(f"{URL}/changes/{change_id}/{action}", json={"note": note}, headers=who.headers)


def audit_actions(db_session: Session) -> list[str]:
    return list(db_session.scalars(select(AuditLog.action).order_by(AuditLog.occurred_at)))


# --- who may use it ------------------------------------------------------------------------------


def test_the_pages_need_a_sign_in(api: TestClient) -> None:
    for path in ("", "/people", "/changes"):
        assert api.get(f"{URL}{path}").status_code == 401


@pytest.mark.parametrize(
    ("roles", "allowed"),
    [
        (("SUPER_ADMIN",), True),
        (("ROLE_CONFIRMER",), True),
        (("EXECUTIVE", "ROLE_CONFIRMER"), True),
        (("EXECUTIVE",), False),
        (("SECRETARY",), False),
        (("TREASURER",), False),
        (("CONTENT_MANAGER",), False),
        (("MEMBER",), False),
        ((), False),
    ],
)
def test_who_can_read(api: TestClient, account, roles, allowed) -> None:
    who = account(*roles)
    for path in ("", "/changes"):
        response = api.get(f"{URL}{path}", headers=who.headers)
        assert (response.status_code == 200) is allowed, path
        if not allowed:
            assert response.status_code == 403


def test_only_the_one_who_asks_can_search_people(api: TestClient, account) -> None:
    # Members' emails are for the person who asks for changes, not for everyone who confirms.
    assert api.get(f"{URL}/people", headers=account("SUPER_ADMIN").headers).status_code == 200
    for roles in (("ROLE_CONFIRMER",), ("EXECUTIVE", "ROLE_CONFIRMER"), ("SECRETARY",), ()):
        assert api.get(f"{URL}/people", headers=account(*roles).headers).status_code == 403


def test_officers_need_the_second_factor(api: TestClient, account) -> None:
    who = account("SUPER_ADMIN", aal="aal1")
    assert api.get(URL, headers=who.headers).status_code == 403


def test_answers_are_never_cached(api: TestClient, tech: Account) -> None:
    response = api.get(URL, headers=tech.headers)
    assert response.headers["cache-control"] == "private, no-store"


def test_only_the_super_admin_asks_and_only_confirmers_decide(
    api: TestClient, account, tech: Account, president: Account
) -> None:
    target = account("MEMBER", name="Chidi")
    # The President confirms but does not ask.
    assert ask(api, president, "grant", "SECRETARY", target).status_code == 403
    first = ask(api, tech, "grant", "SECRETARY", target)
    assert first.status_code == 201
    # A plain Secretary can do neither.
    secretary = account("SECRETARY", name="Sec")
    assert decide(api, secretary, first.json()["id"], "confirm").status_code == 403
    assert ask(api, secretary, "grant", "SECRETARY", target).status_code == 403


# --- looking people up --------------------------------------------------------------------------


def test_roles_list_shows_holders_and_permissions(
    api: TestClient, tech: Account, president: Account
) -> None:
    items = {r["name"]: r for r in api.get(URL, headers=tech.headers).json()["items"]}
    assert "roles.manage" in items["SUPER_ADMIN"]["permissions"]
    assert [h["name"] for h in items["SUPER_ADMIN"]["holders"]] == ["Tech Example"]
    assert items["ROLE_CONFIRMER"]["managed"] is True
    assert items["ADMIN"]["managed"] is False
    assert items["MEMBER"]["managed"] is False


def test_a_holder_without_a_member_record_is_shown_by_id(
    api: TestClient, account, tech: Account
) -> None:
    lone = account("SUPER_ADMIN")
    roles = api.get(URL, headers=tech.headers).json()["items"]
    holders = next(r for r in roles if r["name"] == "SUPER_ADMIN")["holders"]
    row = next(h for h in holders if h["user_id"] == str(lone.id))
    assert row["name"] is None
    assert row["member_no"] is None


def test_people_are_found_by_name_number_and_email(
    api: TestClient, db_session: Session, account, tech: Account
) -> None:
    ada = account("MEMBER", name="Adaeze")
    row = db_session.scalar(select(Member).where(Member.auth_user_id == ada.id))
    member(db_session, "Nobody", "Account")  # a member with no sign-in never appears

    def found(q: str) -> list[str]:
        response = api.get(f"{URL}/people", params={"q": q}, headers=tech.headers)
        assert response.status_code == 200
        return [item["name"] for item in response.json()["items"]]

    assert found("adaez") == ["Adaeze Example"]
    assert found(row.member_no.lower()) == ["Adaeze Example"]
    assert found(row.email.upper()) == ["Adaeze Example"]
    assert found("Nobody") == []
    everyone = api.get(f"{URL}/people", headers=tech.headers).json()
    assert everyone["total"] == 2  # Tech and Adaeze
    adaeze = next(i for i in everyone["items"] if i["name"] == "Adaeze Example")
    assert adaeze["roles"] == ["MEMBER"]


def test_a_search_word_is_taken_literally(api: TestClient, account, tech: Account) -> None:
    account("MEMBER", name="Adaeze")
    response = api.get(f"{URL}/people", params={"q": "%"}, headers=tech.headers)
    assert response.json()["items"] == []


def test_paging_limits(api: TestClient, tech: Account) -> None:
    assert api.get(f"{URL}/people?limit=0", headers=tech.headers).status_code == 422
    assert api.get(f"{URL}/people?limit=51", headers=tech.headers).status_code == 422
    assert api.get(f"{URL}/people?offset=-1", headers=tech.headers).status_code == 422
    assert api.get(f"{URL}/people?q={'x' * 101}", headers=tech.headers).status_code == 422


# --- grant and revoke ---------------------------------------------------------------------------


def test_a_grant_waits_for_a_second_person(
    api: TestClient, db_session: Session, account, tech: Account, president: Account
) -> None:
    target = account("MEMBER", name="Chidi")
    created = ask(api, tech, "grant", "SECRETARY", target)
    assert created.status_code == 201
    body = created.json()
    assert body["status"] == "pending"
    assert body["target"]["name"] == "Chidi Example"
    assert body["can_decide"] is False  # the one who asked cannot confirm
    assert body["can_cancel"] is True
    assert not holds(db_session, target, "SECRETARY")

    pending = api.get(f"{URL}/changes", headers=president.headers).json()
    assert [c["id"] for c in pending["items"]] == [body["id"]]
    assert pending["items"][0]["can_decide"] is True

    done = decide(api, president, body["id"], "confirm")
    assert done.status_code == 200
    assert done.json()["status"] == "confirmed"
    assert done.json()["decided_by"]["name"] == "President Example"
    assert holds(db_session, target, "SECRETARY")
    # It leaves the pending list and appears in the history.
    assert api.get(f"{URL}/changes", headers=president.headers).json()["items"] == []
    history = api.get(f"{URL}/changes?history=true", headers=president.headers).json()
    assert [c["status"] for c in history["items"]] == ["confirmed"]


def test_a_confirmed_request_cannot_be_confirmed_again(
    api: TestClient, account, tech: Account, president: Account
) -> None:
    target = account("MEMBER", name="Chidi")
    change = ask(api, tech, "grant", "SECRETARY", target).json()
    assert decide(api, president, change["id"], "confirm").status_code == 200
    assert decide(api, president, change["id"], "confirm").status_code == 409
    assert decide(api, president, change["id"], "reject", "no").status_code == 409


def test_the_one_who_asked_cannot_confirm(api: TestClient, account, tech: Account) -> None:
    # The Tech holds both powers and still cannot confirm their own request.
    target = account("MEMBER", name="Chidi")
    change = ask(api, tech, "grant", "SECRETARY", target).json()
    assert decide(api, tech, change["id"], "confirm").status_code == 403
    assert decide(api, tech, change["id"], "reject", "x").status_code == 403


def test_nobody_asks_for_a_change_to_themselves(
    api: TestClient, db_session: Session, tech: Account
) -> None:
    assert ask(api, tech, "grant", "TREASURER", tech).status_code == 403
    assert ask(api, tech, "revoke", "SUPER_ADMIN", tech).status_code == 403
    assert not holds(db_session, tech, "TREASURER")


def test_the_person_it_is_about_cannot_decide(
    api: TestClient, account, tech: Account, president: Account
) -> None:
    # A grant about the President cannot be confirmed by the President.
    change = ask(api, tech, "grant", "SECRETARY", president).json()
    assert decide(api, president, change["id"], "confirm").status_code == 403
    assert decide(api, president, change["id"], "reject", "x").status_code == 403
    other = account("ROLE_CONFIRMER", name="Vice")
    assert decide(api, other, change["id"], "confirm").status_code == 200


def test_a_revoke_takes_the_role_away(
    api: TestClient, db_session: Session, account, tech: Account, president: Account
) -> None:
    holder = account("TREASURER", name="Old Treasurer")
    change = ask(api, tech, "revoke", "TREASURER", holder).json()
    assert holds(db_session, holder, "TREASURER")
    assert decide(api, president, change["id"], "confirm").status_code == 200
    assert not holds(db_session, holder, "TREASURER")


def test_a_revoke_for_an_account_without_a_member_record(
    api: TestClient, db_session: Session, account, tech: Account, president: Account
) -> None:
    lone = account("TREASURER")
    change = ask(api, tech, "revoke", "TREASURER", lone)
    assert change.status_code == 201
    assert change.json()["target"]["name"] is None
    assert decide(api, president, change.json()["id"], "confirm").status_code == 200
    assert not holds(db_session, lone, "TREASURER")


def test_a_grant_needs_a_member_who_can_sign_in(api: TestClient, account, tech: Account) -> None:
    lone = account("MEMBER")  # an account with no member record
    assert ask(api, tech, "grant", "TREASURER", lone).status_code == 404
    assert ask(api, tech, "grant", "TREASURER", Account(uuid.uuid4(), {})).status_code == 404


def test_what_is_already_so_is_a_conflict(api: TestClient, account, tech: Account) -> None:
    holder = account("TREASURER", name="Treasurer")
    nothing = account("MEMBER", name="Plain")
    assert ask(api, tech, "grant", "TREASURER", holder).status_code == 409
    assert ask(api, tech, "revoke", "TREASURER", nothing).status_code == 409


def test_the_same_change_cannot_wait_twice(api: TestClient, account, tech: Account) -> None:
    target = account("MEMBER", name="Chidi")
    assert ask(api, tech, "grant", "SECRETARY", target).status_code == 201
    assert ask(api, tech, "grant", "SECRETARY", target).status_code == 409
    # A different office for the same person is a different change.
    assert ask(api, tech, "grant", "TREASURER", target).status_code == 201


@pytest.mark.parametrize("role", ["ADMIN", "MEMBER", "NOT_A_ROLE"])
def test_offices_this_page_does_not_manage(
    api: TestClient, account, tech: Account, role: str
) -> None:
    target = account("MEMBER", name="Chidi")
    assert ask(api, tech, "grant", role, target).status_code == 422


def test_things_that_changed_since_asking_are_checked_again(
    api: TestClient, db_session: Session, account, tech: Account, president: Account
) -> None:
    target = account("MEMBER", name="Chidi")
    change = ask(api, tech, "grant", "SECRETARY", target).json()
    # The role arrives another way before anyone confirms.
    auth_service.grant_role(db_session, target.id, "SECRETARY", actor_id=None, actor_kind="cli")
    db_session.flush()
    assert decide(api, president, change["id"], "confirm").status_code == 409
    assert holds(db_session, target, "SECRETARY")
    # Still pending, so it can be rejected or taken back.
    assert decide(api, president, change["id"], "reject", "already done").status_code == 200


# --- hand over ----------------------------------------------------------------------------------


def test_a_hand_over_moves_the_office_in_one_step(
    api: TestClient, db_session: Session, account, tech: Account, president: Account
) -> None:
    old = account("TREASURER", name="Old")
    new = account("MEMBER", name="New")
    created = ask(api, tech, "handover", "TREASURER", new, from_user_id=str(old.id))
    assert created.status_code == 201
    body = created.json()
    assert body["kind"] == "handover"
    assert body["from_person"]["name"] == "Old Example"
    assert body["target"]["name"] == "New Example"
    assert holds(db_session, old, "TREASURER")
    assert not holds(db_session, new, "TREASURER")

    assert decide(api, president, body["id"], "confirm").status_code == 200
    assert not holds(db_session, old, "TREASURER")
    assert holds(db_session, new, "TREASURER")
    assert audit_actions(db_session).count("role_change.confirm") == 1
    assert audit_actions(db_session).count("role.revoke") == 1


def test_neither_side_of_a_hand_over_can_ask_or_confirm(
    api: TestClient, account, tech: Account
) -> None:
    old = account("TREASURER", "SUPER_ADMIN", name="Old")  # both can ask and confirm in general
    new = account("MEMBER", "ROLE_CONFIRMER", name="New")
    for party in (old, new):
        response = ask(api, party, "handover", "TREASURER", new, from_user_id=str(old.id))
        assert response.status_code == 403
    change = ask(api, tech, "handover", "TREASURER", new, from_user_id=str(old.id)).json()
    for party in (old, new):
        assert decide(api, party, change["id"], "confirm").status_code == 403
        assert decide(api, party, change["id"], "reject", "no").status_code == 403


def test_a_hand_over_needs_the_giver_to_hold_the_office(
    api: TestClient, account, tech: Account
) -> None:
    old = account("MEMBER", name="Old")
    new = account("MEMBER", name="New")
    assert ask(api, tech, "handover", "TREASURER", new, from_user_id=str(old.id)).status_code == 409


def test_a_hand_over_is_between_two_people(api: TestClient, account, tech: Account) -> None:
    old = account("TREASURER", name="Old")
    assert ask(api, tech, "handover", "TREASURER", old, from_user_id=str(old.id)).status_code == 422
    assert ask(api, tech, "handover", "TREASURER", old).status_code == 422
    other = account("MEMBER", name="Other")
    assert ask(api, tech, "grant", "TREASURER", other, from_user_id=str(old.id)).status_code == 422


def test_a_hand_over_is_all_or_nothing(
    api: TestClient, db_session: Session, account, tech: Account, president: Account
) -> None:
    old = account("TREASURER", name="Old")
    new = account("MEMBER", name="New")
    change = ask(api, tech, "handover", "TREASURER", new, from_user_id=str(old.id)).json()
    # The new person gets the office another way, so the hand over can no longer be done.
    auth_service.grant_role(db_session, new.id, "TREASURER", actor_id=None, actor_kind="cli")
    db_session.flush()
    assert decide(api, president, change["id"], "confirm").status_code == 409
    assert holds(db_session, old, "TREASURER")


# --- at least two who can confirm ---------------------------------------------------------------


def test_the_last_two_confirmers_stay(
    api: TestClient, db_session: Session, account, tech: Account, president: Account
) -> None:
    helper = account("SUPER_ADMIN", name="Helper")  # three can confirm now
    change = ask(api, tech, "revoke", "SUPER_ADMIN", helper)
    assert change.status_code == 201
    assert decide(api, president, change.json()["id"], "confirm").status_code == 200
    assert not holds(db_session, helper, "SUPER_ADMIN")
    # Tech and the President are left: neither office may be taken away.
    assert ask(api, tech, "revoke", "ROLE_CONFIRMER", president).status_code == 422
    assert holds(db_session, president, "ROLE_CONFIRMER")


def test_a_second_request_cannot_ride_on_a_first_that_took_the_asker_out(
    api: TestClient, db_session: Session, account, tech: Account, president: Account
) -> None:
    helper = account("SUPER_ADMIN", name="Helper")
    take_helper = ask(api, tech, "revoke", "SUPER_ADMIN", helper).json()
    take_president = ask(api, helper, "revoke", "ROLE_CONFIRMER", president).json()
    # Each was fine to ask for while three could confirm. Doing the first removes the asker of
    # the second, and with them the second request's standing.
    assert decide(api, president, take_helper["id"], "confirm").status_code == 200
    assert decide(api, tech, take_president["id"], "confirm").status_code == 409
    assert holds(db_session, president, "ROLE_CONFIRMER")


def test_a_hand_over_that_keeps_the_number_of_confirmers_is_allowed(
    api: TestClient, db_session: Session, account, tech: Account, president: Account
) -> None:
    successor = account("MEMBER", name="Successor")
    helper = account("SUPER_ADMIN", name="Helper")
    change = ask(api, helper, "handover", "SUPER_ADMIN", successor, from_user_id=str(tech.id))
    assert change.status_code == 201
    assert decide(api, president, change.json()["id"], "confirm").status_code == 200
    assert holds(db_session, successor, "SUPER_ADMIN")
    assert not holds(db_session, tech, "SUPER_ADMIN")


def test_a_hand_over_to_someone_who_already_confirms_can_leave_too_few(
    db_session: Session, tech: Account, president: Account
) -> None:
    # Tech and the President are the two. Handing Tech's office to the President leaves one.
    data = RoleChangeIn(
        kind="handover",
        role="SUPER_ADMIN",
        target_user_id=president.id,
        from_user_id=tech.id,
        reason="term",
    )
    with pytest.raises(service.NotAccepted):
        service._check(db_session, data)


# --- other endings ------------------------------------------------------------------------------


def test_rejecting_needs_a_note_and_changes_nothing(
    api: TestClient, db_session: Session, account, tech: Account, president: Account
) -> None:
    target = account("MEMBER", name="Chidi")
    change = ask(api, tech, "grant", "SECRETARY", target).json()
    assert decide(api, president, change["id"], "reject").status_code == 422
    assert decide(api, president, change["id"], "reject", "not this term").status_code == 200
    assert not holds(db_session, target, "SECRETARY")
    history = api.get(f"{URL}/changes?history=true", headers=tech.headers).json()["items"]
    assert history[0]["status"] == "rejected"
    assert history[0]["decision_note"] == "not this term"
    # It can be asked for again afterwards.
    assert ask(api, tech, "grant", "SECRETARY", target).status_code == 201


def test_only_the_one_who_asked_can_take_it_back(
    api: TestClient, db_session: Session, account, tech: Account, president: Account
) -> None:
    other_tech = account("SUPER_ADMIN", name="Other Tech")
    target = account("MEMBER", name="Chidi")
    change = ask(api, tech, "grant", "SECRETARY", target).json()
    assert decide(api, other_tech, change["id"], "cancel").status_code == 403
    assert decide(api, president, change["id"], "cancel").status_code == 403
    assert decide(api, tech, change["id"], "cancel").status_code == 200
    assert decide(api, president, change["id"], "confirm").status_code == 409
    assert not holds(db_session, target, "SECRETARY")


def test_an_unknown_request(api: TestClient, president: Account) -> None:
    assert decide(api, president, str(uuid.uuid4()), "confirm").status_code == 404
    response = api.post(f"{URL}/changes/not-a-uuid/confirm", json={}, headers=president.headers)
    assert response.status_code == 422


def expire(db_session: Session, change_id: str) -> None:
    # The table refuses edits, so a test that needs an old request switches the guard off briefly.
    db_session.execute(
        text("ALTER TABLE app.role_changes DISABLE TRIGGER role_changes_keep_history")
    )
    db_session.execute(
        text("UPDATE app.role_changes SET expires_at = :t WHERE id = :id"),
        {"t": datetime.now(UTC) - timedelta(minutes=1), "id": change_id},
    )
    db_session.execute(
        text("ALTER TABLE app.role_changes ENABLE TRIGGER role_changes_keep_history")
    )
    db_session.flush()


def test_an_old_request_expires(
    api: TestClient, db_session: Session, account, tech: Account, president: Account
) -> None:
    target = account("MEMBER", name="Chidi")
    change = ask(api, tech, "grant", "SECRETARY", target).json()
    assert (datetime.fromisoformat(change["expires_at"]) - datetime.now(UTC)).days == 6
    expire(db_session, change["id"])
    # It shows as expired at once and no longer waits.
    assert api.get(f"{URL}/changes", headers=president.headers).json()["items"] == []
    history = api.get(f"{URL}/changes?history=true", headers=president.headers).json()["items"]
    assert history[0]["status"] == "expired"
    assert history[0]["can_decide"] is False
    # Confirming it is refused and marks it expired with an audit entry.
    assert decide(api, president, change["id"], "confirm").status_code == 409
    assert not holds(db_session, target, "SECRETARY")
    assert audit_actions(db_session).count("role_change.expire") == 1
    # Asking again is allowed.
    assert ask(api, tech, "grant", "SECRETARY", target).status_code == 201


def test_asking_clears_out_expired_requests(
    api: TestClient, db_session: Session, account, tech: Account
) -> None:
    target = account("MEMBER", name="Chidi")
    change = ask(api, tech, "grant", "SECRETARY", target).json()
    expire(db_session, change["id"])
    assert ask(api, tech, "grant", "SECRETARY", target).status_code == 201
    stored = db_session.get(RoleChange, uuid.UUID(change["id"]))
    db_session.refresh(stored)
    assert stored.status == "expired"
    assert audit_actions(db_session).count("role_change.expire") == 1


# --- what is kept -------------------------------------------------------------------------------


def test_every_step_is_audited_without_free_text(
    api: TestClient, db_session: Session, account, tech: Account, president: Account
) -> None:
    target = account("MEMBER", name="Chidi")
    first = ask(api, tech, "grant", "SECRETARY", target, reason="a very private reason").json()
    decide(api, president, first["id"], "confirm", "private confirm note")
    second = ask(api, tech, "grant", "TREASURER", target).json()
    decide(api, president, second["id"], "reject", "private reject note")
    third = ask(api, tech, "grant", "CONTENT_MANAGER", target).json()
    decide(api, tech, third["id"], "cancel", "private cancel note")

    actions = audit_actions(db_session)
    for expected in (
        "role_change.request",
        "role_change.confirm",
        "role_change.reject",
        "role_change.cancel",
        "role.grant",
    ):
        assert expected in actions
    logged = " ".join(
        f"{row.action} {row.target_type} {row.target_id} {row.detail}"
        for row in db_session.scalars(select(AuditLog))
    )
    for secret in ("private", "Chidi", "example.org"):
        assert secret not in logged
    grants = [
        row
        for row in db_session.scalars(select(AuditLog).where(AuditLog.action == "role.grant"))
        if (row.detail or {}).get("change") == first["id"]
    ]
    assert len(grants) == 1
    assert grants[0].actor_id == president.id


def test_a_failed_request_leaves_no_trace(
    api: TestClient, db_session: Session, account, tech: Account
) -> None:
    target = account("MEMBER", name="Chidi")
    before = len(audit_actions(db_session))
    assert ask(api, tech, "grant", "ADMIN", target).status_code == 422
    assert ask(api, tech, "grant", "TREASURER", tech).status_code == 403
    assert len(audit_actions(db_session)) == before


@pytest.mark.parametrize(
    "mistake",
    [
        {"reason": ""},
        {"reason": "   "},
        {"reason": "x" * 501},
        {"reason": "bad\u202etext"},
        {"role": ""},
        {"role": "R" * 31},
        {"kind": "promote"},
        {"target_user_id": "not-a-uuid"},
        {"unexpected": "field"},
    ],
)
def test_bad_requests_are_refused(api: TestClient, account, tech: Account, mistake) -> None:
    target = account("MEMBER", name="Chidi")
    body = {
        "kind": "grant",
        "role": "SECRETARY",
        "target_user_id": str(target.id),
        "reason": "new term",
        **mistake,
    }
    assert api.post(f"{URL}/changes", json=body, headers=tech.headers).status_code == 422


def test_a_decision_body_is_checked(
    api: TestClient, account, tech: Account, president: Account
) -> None:
    target = account("MEMBER", name="Chidi")
    change = ask(api, tech, "grant", "SECRETARY", target).json()
    for body in ({"note": "x" * 501}, {"extra": 1}, {"note": "bad\u202etext"}):
        response = api.post(
            f"{URL}/changes/{change['id']}/confirm", json=body, headers=president.headers
        )
        assert response.status_code == 422
    empty = api.post(f"{URL}/changes/{change['id']}/confirm", json={}, headers=president.headers)
    assert empty.status_code == 200


def test_a_large_body_is_refused(api: TestClient, tech: Account) -> None:
    response = api.post(
        f"{URL}/changes",
        content=b"x" * 50_000,
        headers={**tech.headers, "content-type": "application/json"},
    )
    assert response.status_code == 413


# --- the database keeps the history -------------------------------------------------------------


def make_change(db_session: Session, **values) -> RoleChange:
    now = datetime.now(UTC)
    base = {
        "kind": "grant",
        "role": "SECRETARY",
        "target_user_id": uuid.uuid4(),
        "reason": "term",
        "requested_by": uuid.uuid4(),
        "requested_at": now,
        "expires_at": now + timedelta(days=7),
    }
    change = RoleChange(**{**base, **values})
    db_session.add(change)
    db_session.flush()
    return change


def test_the_database_refuses_edits_and_deletes(db_session: Session) -> None:
    change = make_change(db_session)
    for statement in (
        "UPDATE app.role_changes SET reason = 'changed' WHERE id = :id",
        "UPDATE app.role_changes SET role = 'TREASURER' WHERE id = :id",
        "UPDATE app.role_changes SET target_user_id = gen_random_uuid() WHERE id = :id",
        "UPDATE app.role_changes SET expires_at = now() + interval '90 days' WHERE id = :id",
        "DELETE FROM app.role_changes WHERE id = :id",
    ):
        with pytest.raises(DBAPIError), db_session.begin_nested():
            db_session.execute(text(statement), {"id": change.id})
    with pytest.raises(DBAPIError), db_session.begin_nested():
        db_session.execute(text("TRUNCATE app.role_changes"))


def test_a_request_moves_once(db_session: Session) -> None:
    change = make_change(db_session)
    moved = db_session.execute(
        text(
            "UPDATE app.role_changes SET status = 'confirmed', decided_by = :by,"
            " decided_at = now() WHERE id = :id"
        ),
        {"id": change.id, "by": uuid.uuid4()},
    )
    assert moved.rowcount == 1
    for status in ("rejected", "pending", "cancelled"):
        with pytest.raises(DBAPIError), db_session.begin_nested():
            db_session.execute(
                text("UPDATE app.role_changes SET status = :s WHERE id = :id"),
                {"id": change.id, "s": status},
            )


def test_the_database_refuses_a_decision_by_someone_involved(db_session: Session) -> None:
    change = make_change(db_session)
    for who in (change.requested_by, change.target_user_id):
        with pytest.raises(IntegrityError), db_session.begin_nested():
            db_session.execute(
                text(
                    "UPDATE app.role_changes SET status = 'confirmed', decided_by = :by,"
                    " decided_at = now() WHERE id = :id"
                ),
                {"id": change.id, "by": who},
            )


def test_the_database_refuses_a_request_that_makes_no_sense(db_session: Session) -> None:
    me = uuid.uuid4()
    for values in (
        {"requested_by": me, "target_user_id": me},  # about oneself
        {"kind": "handover", "from_user_id": me, "requested_by": me},  # giver asks
        {"kind": "handover"},  # a hand over names who gives the office up
        {"from_user_id": uuid.uuid4()},  # nothing else does
        {"role": "NO_SUCH_ROLE"},
    ):
        with pytest.raises(IntegrityError), db_session.begin_nested():
            make_change(db_session, **values)


def test_a_request_from_someone_who_lost_the_power_to_ask_is_not_applied(
    api: TestClient, db_session: Session, account, tech: Account, president: Account
) -> None:
    target = account("MEMBER", name="Chidi")
    change = ask(api, tech, "grant", "SECRETARY", target).json()
    auth_service.revoke_role(db_session, tech.id, "SUPER_ADMIN", actor_id=None, actor_kind="cli")
    db_session.flush()
    assert decide(api, president, change["id"], "confirm").status_code == 409
    assert not holds(db_session, target, "SECRETARY")
    # It can still be rejected.
    assert decide(api, president, change["id"], "reject", "no longer asked for").status_code == 200


def test_the_confirmers_power_is_read_again_after_waiting_for_the_lock(
    db_session: Session, account, tech: Account
) -> None:
    from app.modules.auth.dependencies import CurrentUser
    from app.modules.roles.schemas import RoleChangeIn, RoleDecisionIn

    target = account("MEMBER", name="Chidi")
    change = service.request(
        db_session,
        CurrentUser(tech.id, None, frozenset(), frozenset({"roles.manage"}), "aal2"),
        RoleChangeIn(kind="grant", role="SECRETARY", target_user_id=target.id, reason="term"),
    )
    # The confirmer's token-time permissions say they may confirm, but the database no longer does.
    stale = CurrentUser(uuid.uuid4(), None, frozenset(), frozenset({"roles.confirm"}), "aal2")
    with pytest.raises(service.OwnEntry):
        service.confirm(db_session, stale, change.id, RoleDecisionIn())
    assert not auth_repository.has_role(db_session, target.id, "SECRETARY")


def test_the_last_person_who_can_ask_stays(db_session: Session, account, tech: Account) -> None:
    other = account("MEMBER", name="Other")
    data = RoleChangeIn(kind="revoke", role="SUPER_ADMIN", target_user_id=tech.id, reason="term")
    with pytest.raises(service.NotAccepted):
        service._check(db_session, data)
    data = RoleChangeIn(
        kind="handover",
        role="SUPER_ADMIN",
        target_user_id=other.id,
        from_user_id=tech.id,
        reason="term",
    )
    service._check(db_session, data)  # one for one keeps the power in someone's hands
