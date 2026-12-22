import logging
import uuid

import pytest
from auth_support import EMAIL, ISSUER, Signer
from fastapi import APIRouter, Depends
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app import bootstrap_roles
from app.config import Settings
from app.db import get_session
from app.main import create_app
from app.modules.auth import service
from app.modules.auth.dependencies import require_permission, require_roles
from app.modules.auth.models import AuditLog, Permission, Role
from app.modules.auth.tokens import SigningKeys, TokenVerifier

FIRST = "first Super Admin"

ALL_PERMISSIONS = {
    "view.all",
    "members.read",
    "members.approve",
    "dues.manage",
    "finance.records.manage",
    "approvals.backup",
    "attendance.manage",
    "documents.manage",
    "content.manage",
    "messages.manage",
    "roles.manage",
    "roles.confirm",
    "settings.manage",
    "audit.read",
}

# Written out here, apart from the migration that seeds them, so the test checks the seeded
# data against the owner's decisions and not against itself.
EXPECTED = {
    # President and Vice President: read everything, approve as a backup, never enter or change.
    "EXECUTIVE": {"view.all", "approvals.backup", "messages.manage"},
    # Treasurer and Financial Secretary.
    "TREASURER": {"members.read", "members.approve", "dues.manage", "finance.records.manage"},
    # Secretary and Assistant Secretary.
    "SECRETARY": {
        "members.read",
        "attendance.manage",
        "documents.manage",
        "content.manage",
        "messages.manage",
    },
    # Tech.
    "SUPER_ADMIN": {"roles.manage", "roles.confirm", "settings.manage", "audit.read"},
    # The President's limited Super Admin role.
    "ROLE_CONFIRMER": {"roles.confirm", "audit.read"},
    "CONTENT_MANAGER": {"content.manage"},
    "MEMBER": set(),
    "ADMIN": set(),
}

WRITE_PERMISSIONS = ALL_PERMISSIONS - {"view.all", "audit.read", "members.read"}


@pytest.fixture
def signer() -> Signer:
    return Signer()


@pytest.fixture
def api(db_session: Session, signer: Signer) -> TestClient:
    app = create_app(Settings(app_env="local"))
    app.state.token_verifier = TokenVerifier(ISSUER, SigningKeys(lambda: signer.jwks))
    app.dependency_overrides[get_session] = lambda: db_session

    # One probe route per permission, so the whole map can be exercised through real requests.
    probes = APIRouter()
    for permission in ALL_PERMISSIONS:
        probes.add_api_route(
            f"/probe/{permission}",
            lambda: {"ok": True},
            dependencies=[Depends(require_permission(permission))],
        )
    probes.add_api_route(
        "/probe-role/treasurer",
        lambda: {"ok": True},
        dependencies=[Depends(require_roles("TREASURER"))],
    )
    probes.add_api_route(
        "/probe-no-mfa/{permission}",
        lambda permission: {"ok": True},
        dependencies=[Depends(require_permission("members.read", mfa=False))],
    )
    app.include_router(probes)
    return TestClient(app)


def person_with(db_session: Session, *roles: str) -> uuid.UUID:
    user_id = uuid.uuid4()
    for role in roles:
        service.grant_role(db_session, user_id, role, actor_id=None, actor_kind="cli")
    db_session.flush()
    return user_id


def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def probe(api: TestClient, token: str, permission: str) -> int:
    return api.get(f"/probe/{permission}", headers=auth(token)).status_code


# --- the seeded roles and permissions -------------------------------------------------------


def test_the_seeded_roles_and_permissions_are_exactly_the_agreed_ones(db_session: Session) -> None:
    roles = set(db_session.scalars(select(Role.name)))
    permissions = set(db_session.scalars(select(Permission.name)))

    assert roles == set(EXPECTED)
    assert permissions == ALL_PERMISSIONS


@pytest.mark.parametrize("role", sorted(EXPECTED))
def test_each_role_may_use_exactly_its_permissions(
    api: TestClient, db_session: Session, signer: Signer, role: str
) -> None:
    user_id = person_with(db_session, role)
    token = signer.token(user_id, aal="aal2")

    allowed = {p for p in ALL_PERMISSIONS if probe(api, token, p) == 200}

    assert allowed == EXPECTED[role]


def test_the_president_and_vice_president_can_change_nothing(
    api: TestClient, db_session: Session, signer: Signer
) -> None:
    token = signer.token(person_with(db_session, "EXECUTIVE"), aal="aal2")

    # Besides backup approval, they may read and archive the Contact messages.
    for permission in WRITE_PERMISSIONS - {"approvals.backup", "messages.manage"}:
        assert probe(api, token, permission) == 403
    # Approving as a backup is the one thing they may do besides read.
    assert probe(api, token, "approvals.backup") == 200
    assert probe(api, token, "messages.manage") == 200


def test_tech_cannot_touch_finance_membership_or_content(
    api: TestClient, db_session: Session, signer: Signer
) -> None:
    token = signer.token(person_with(db_session, "SUPER_ADMIN"), aal="aal2")

    for permission in (
        "dues.manage",
        "finance.records.manage",
        "members.approve",
        "members.read",
        "content.manage",
        "messages.manage",
        "attendance.manage",
        "documents.manage",
        "approvals.backup",
        "view.all",
    ):
        assert probe(api, token, permission) == 403


def test_the_second_super_admin_can_confirm_and_read_the_audit_log_but_not_change_settings(
    api: TestClient, db_session: Session, signer: Signer
) -> None:
    token = signer.token(person_with(db_session, "EXECUTIVE", "ROLE_CONFIRMER"), aal="aal2")

    assert probe(api, token, "roles.confirm") == 200
    assert probe(api, token, "audit.read") == 200
    assert probe(api, token, "settings.manage") == 403
    assert probe(api, token, "roles.manage") == 403


def test_roles_add_up(api: TestClient, db_session: Session, signer: Signer) -> None:
    token = signer.token(person_with(db_session, "TREASURER", "SECRETARY"), aal="aal2")

    assert probe(api, token, "dues.manage") == 200
    assert probe(api, token, "content.manage") == 200
    assert probe(api, token, "roles.manage") == 403


def test_a_person_with_no_role_may_do_nothing(
    api: TestClient, db_session: Session, signer: Signer
) -> None:
    token = signer.token(uuid.uuid4(), aal="aal2")

    assert all(probe(api, token, p) == 403 for p in ALL_PERMISSIONS)


# --- second factor ---------------------------------------------------------------------------


def test_an_officer_without_a_second_factor_is_refused_everywhere(
    api: TestClient, db_session: Session, signer: Signer
) -> None:
    token = signer.token(person_with(db_session, "TREASURER"), aal="aal1")

    assert all(probe(api, token, p) == 403 for p in ALL_PERMISSIONS)
    assert api.get("/probe-role/treasurer", headers=auth(token)).status_code == 403


def test_with_a_second_factor_the_same_officer_is_let_in(
    api: TestClient, db_session: Session, signer: Signer
) -> None:
    user_id = person_with(db_session, "TREASURER")

    assert probe(api, signer.token(user_id, aal="aal2"), "dues.manage") == 200
    assert (
        api.get(
            "/probe-role/treasurer", headers=auth(signer.token(user_id, aal="aal2"))
        ).status_code
        == 200
    )


def test_the_second_factor_requirement_can_be_switched_off_for_one_route(
    api: TestClient, db_session: Session, signer: Signer
) -> None:
    token = signer.token(person_with(db_session, "TREASURER"), aal="aal1")

    assert api.get("/probe-no-mfa/x", headers=auth(token)).status_code == 200


# --- removing a role takes effect at once ----------------------------------------------------


def test_a_revoked_role_stops_working_on_the_very_next_request(
    api: TestClient, db_session: Session, signer: Signer
) -> None:
    user_id = person_with(db_session, "TREASURER")
    token = signer.token(user_id, aal="aal2")  # the same token throughout
    assert probe(api, token, "dues.manage") == 200

    service.revoke_role(db_session, user_id, "TREASURER", actor_id=None, actor_kind="cli")
    db_session.flush()

    assert probe(api, token, "dues.manage") == 403
    assert api.get("/api/v1/me", headers=auth(token)).json()["roles"] == []


# --- GET /api/v1/me --------------------------------------------------------------------------


def test_me_returns_who_you_are_and_what_you_may_do_and_nothing_else(
    api: TestClient, db_session: Session, signer: Signer
) -> None:
    user_id = person_with(db_session, "EXECUTIVE")

    response = api.get("/api/v1/me", headers=auth(signer.token(user_id, aal="aal2")))

    assert response.status_code == 200
    assert response.json() == {
        "id": str(user_id),
        "email": EMAIL,
        "roles": ["EXECUTIVE"],
        "permissions": ["approvals.backup", "messages.manage", "view.all"],
        "mfa_required": True,
        "mfa_verified": True,
    }
    assert response.headers["cache-control"] == "private, no-store"
    assert response.headers["vary"] == "Authorization"


def test_me_tells_an_officer_without_a_second_factor_that_one_is_needed(
    api: TestClient, db_session: Session, signer: Signer
) -> None:
    user_id = person_with(db_session, "SECRETARY")

    body = api.get("/api/v1/me", headers=auth(signer.token(user_id, aal="aal1"))).json()

    assert (body["mfa_required"], body["mfa_verified"]) == (True, False)


def test_a_member_is_not_asked_for_a_second_factor(
    api: TestClient, db_session: Session, signer: Signer
) -> None:
    user_id = person_with(db_session, "MEMBER")

    body = api.get("/api/v1/me", headers=auth(signer.token(user_id))).json()

    assert body["roles"] == ["MEMBER"]
    assert body["permissions"] == []
    assert body["mfa_required"] is False


def test_someone_signed_in_with_no_role_gets_an_empty_answer(
    api: TestClient, signer: Signer
) -> None:
    body = api.get("/api/v1/me", headers=auth(signer.token())).json()

    assert (body["roles"], body["permissions"]) == ([], [])


# --- refusals --------------------------------------------------------------------------------


def test_every_kind_of_bad_token_gets_the_same_answer(api: TestClient, signer: Signer) -> None:
    import time

    bad = [
        None,
        "",
        "Basic abc",
        "Bearer",
        "Bearer not.a.token",
        "Bearer " + signer.token(claims={"exp": int(time.time()) - 3600}),
        "Bearer " + Signer().token(),  # wrong key
        "Bearer " + signer.token(headers={"kid": "unknown"}),
        "Bearer " + signer.token(claims={"aud": "elsewhere"}),
    ]

    answers = set()
    for header in bad:
        headers = {} if header is None else {"Authorization": header}
        response = api.get("/api/v1/me", headers=headers)
        assert response.status_code == 401
        assert response.headers["www-authenticate"] == "Bearer"
        answers.add(response.text)

    assert answers == {'{"detail":"Not authenticated"}'}


def test_a_refused_permission_does_not_say_why(
    api: TestClient, db_session: Session, signer: Signer
) -> None:
    no_role = api.get("/probe/dues.manage", headers=auth(signer.token(uuid.uuid4(), aal="aal2")))
    no_mfa = api.get(
        "/probe/dues.manage",
        headers=auth(signer.token(person_with(db_session, "TREASURER"), aal="aal1")),
    )

    assert no_role.status_code == no_mfa.status_code == 403
    assert no_role.text == no_mfa.text == '{"detail":"Forbidden"}'


def test_without_a_configured_project_signed_in_requests_are_unavailable(
    db_session: Session,
) -> None:
    app = create_app(Settings(app_env="local"))
    app.dependency_overrides[get_session] = lambda: db_session

    response = TestClient(app).get("/api/v1/me", headers={"Authorization": "Bearer x.y.z"})

    assert response.status_code == 503


def test_when_the_signing_keys_cannot_be_loaded_the_answer_is_unavailable_not_unauthorized(
    db_session: Session, signer: Signer
) -> None:
    def unreachable() -> dict:
        raise OSError("down")

    app = create_app(Settings(app_env="local"))
    app.state.token_verifier = TokenVerifier(ISSUER, SigningKeys(unreachable))
    app.dependency_overrides[get_session] = lambda: db_session

    response = TestClient(app).get("/api/v1/me", headers=auth(signer.token()))

    assert response.status_code == 503


def test_tokens_and_emails_never_reach_the_logs(
    api: TestClient, db_session: Session, signer: Signer, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    good = signer.token(person_with(db_session, "TREASURER"), aal="aal1")
    bad = Signer().token()

    api.get("/api/v1/me", headers=auth(bad))
    api.get("/probe/dues.manage", headers=auth(good))  # refused: no second factor

    assert bad not in caplog.text
    assert good not in caplog.text
    assert EMAIL not in caplog.text


def test_the_route_is_in_the_documented_api(api: TestClient) -> None:
    assert set(api.get("/api/v1/openapi.json").json()["paths"]["/api/v1/me"]) == {"get"}


def test_a_project_address_must_be_https_and_blank_means_none() -> None:
    with pytest.raises(ValueError, match="https"):
        Settings(supabase_url="http://example-project.supabase.co")
    assert Settings(supabase_url="").supabase_url is None
    app = create_app(Settings(app_env="local", supabase_url="https://example-project.supabase.co/"))
    assert app.state.token_verifier.issuer == ISSUER


# --- granting, revoking and the audit log ----------------------------------------------------


def audit_entries(session: Session) -> list[AuditLog]:
    return list(session.scalars(select(AuditLog).order_by(AuditLog.occurred_at)))


def test_a_grant_is_recorded_with_its_audit_entry(db_session: Session) -> None:
    user_id = uuid.uuid4()
    before = len(audit_entries(db_session))

    change = bootstrap_roles.run(db_session, "grant", user_id, "SUPER_ADMIN", reason=FIRST)

    assert change is service.Change.GRANTED
    entries = audit_entries(db_session)
    assert len(entries) == before + 1
    entry = entries[-1]
    assert (entry.action, entry.actor_kind, entry.actor_id) == ("role.grant", "cli", None)
    assert (entry.target_type, entry.target_id) == ("user", str(user_id))
    assert entry.detail == {"role": "SUPER_ADMIN", "reason": FIRST}


def test_a_repeated_grant_changes_nothing_and_adds_no_entry(db_session: Session) -> None:
    user_id = uuid.uuid4()
    bootstrap_roles.run(db_session, "grant", user_id, "SUPER_ADMIN", reason=FIRST)
    before = len(audit_entries(db_session))

    repeat = bootstrap_roles.run(
        db_session, "grant", user_id, "SUPER_ADMIN", reason=FIRST, break_glass=True
    )

    assert repeat is service.Change.UNCHANGED
    assert len(audit_entries(db_session)) == before


def test_a_revoke_is_recorded_and_removes_the_role(db_session: Session) -> None:
    user_id = uuid.uuid4()
    bootstrap_roles.run(db_session, "grant", user_id, "SUPER_ADMIN", reason=FIRST)

    change = bootstrap_roles.run(
        db_session, "revoke", user_id, "SUPER_ADMIN", reason="left office", break_glass=True
    )

    assert change is service.Change.REVOKED
    last = audit_entries(db_session)[-1]
    assert last.action == "role.revoke"
    assert last.detail == {"role": "SUPER_ADMIN", "reason": "left office", "break_glass": True}
    held = db_session.execute(
        text("select count(*) from app.user_roles where auth_user_id = :u"), {"u": user_id}
    ).scalar()
    assert held == 0


def test_revoking_a_role_nobody_holds_is_reported(db_session: Session) -> None:
    change = bootstrap_roles.run(
        db_session, "revoke", uuid.uuid4(), "SUPER_ADMIN", reason="check", break_glass=True
    )

    assert change is service.Change.UNCHANGED


def test_an_unknown_role_is_refused_and_recorded_nowhere(db_session: Session) -> None:
    before = len(audit_entries(db_session))

    with pytest.raises(service.UnknownRole):
        bootstrap_roles.run(db_session, "grant", uuid.uuid4(), "PRESIDENT_FOR_LIFE", reason=FIRST)

    assert len(audit_entries(db_session)) == before


def test_the_command_does_nothing_without_confirmation(
    capsys: pytest.CaptureFixture[str],
) -> None:
    code = bootstrap_roles.main(
        ["grant", "--auth-user-id", str(uuid.uuid4()), "--role", "SUPER_ADMIN", "--reason", "x"]
    )

    assert code == 2
    assert "--confirm" in capsys.readouterr().err


def test_the_command_refuses_an_invalid_user_id() -> None:
    with pytest.raises(SystemExit) as exit_:
        bootstrap_roles.main(
            ["grant", "--auth-user-id", "nope", "--role", "X", "--reason", "x", "--confirm"]
        )

    assert exit_.value.code == 2


# --- who may run the command -----------------------------------------------------------------


def test_after_the_first_super_admin_the_command_needs_an_operator(db_session: Session) -> None:
    bootstrap_roles.run(db_session, "grant", uuid.uuid4(), "SUPER_ADMIN", reason=FIRST)
    before = len(audit_entries(db_session))

    with pytest.raises(bootstrap_roles.NotAllowed):
        bootstrap_roles.run(db_session, "grant", uuid.uuid4(), "SUPER_ADMIN", reason="sneaky")

    assert len(audit_entries(db_session)) == before


def test_an_operator_is_named_in_the_audit_entry(db_session: Session) -> None:
    operator = uuid.uuid4()
    target = uuid.uuid4()
    bootstrap_roles.run(db_session, "grant", operator, "SUPER_ADMIN", reason=FIRST)

    bootstrap_roles.run(
        db_session, "grant", target, "TREASURER", reason="elected", operator=operator
    )

    entry = audit_entries(db_session)[-1]
    assert (entry.actor_id, entry.actor_kind) == (operator, "cli")
    assert entry.detail == {"role": "TREASURER", "reason": "elected"}
    assigned_by = db_session.execute(
        text("select assigned_by from app.user_roles where auth_user_id = :u"), {"u": target}
    ).scalar()
    assert assigned_by == operator


def test_nobody_can_change_their_own_roles(db_session: Session) -> None:
    me = uuid.uuid4()
    bootstrap_roles.run(db_session, "grant", me, "SUPER_ADMIN", reason=FIRST)

    with pytest.raises(bootstrap_roles.NotAllowed):
        bootstrap_roles.run(db_session, "grant", me, "TREASURER", reason="mine", operator=me)
    with pytest.raises(bootstrap_roles.NotAllowed):
        bootstrap_roles.run(db_session, "revoke", me, "SUPER_ADMIN", reason="mine", operator=me)


def test_an_operator_who_is_not_a_super_admin_is_refused(db_session: Session) -> None:
    bootstrap_roles.run(db_session, "grant", uuid.uuid4(), "SUPER_ADMIN", reason=FIRST)
    treasurer = uuid.uuid4()
    bootstrap_roles.run(
        db_session, "grant", treasurer, "TREASURER", reason="elected", break_glass=True
    )

    with pytest.raises(bootstrap_roles.NotAllowed):
        bootstrap_roles.run(
            db_session, "grant", uuid.uuid4(), "TREASURER", reason="x", operator=treasurer
        )


def test_break_glass_works_without_an_operator_and_is_flagged(db_session: Session) -> None:
    bootstrap_roles.run(db_session, "grant", uuid.uuid4(), "SUPER_ADMIN", reason=FIRST)

    bootstrap_roles.run(
        db_session, "grant", uuid.uuid4(), "SUPER_ADMIN", reason="unreachable", break_glass=True
    )

    assert audit_entries(db_session)[-1].detail["break_glass"] is True


@pytest.mark.parametrize("reason", ["", "   ", "x" * 201])
def test_the_command_needs_a_short_reason(reason: str) -> None:
    with pytest.raises(SystemExit) as exit_:
        bootstrap_roles.main(
            ["grant", "--auth-user-id", str(uuid.uuid4()), "--role", "X", "--reason", reason]
        )

    assert exit_.value.code == 2


def test_operator_and_break_glass_cannot_be_combined() -> None:
    code = bootstrap_roles.main(
        [
            "grant",
            "--auth-user-id",
            str(uuid.uuid4()),
            "--role",
            "X",
            "--reason",
            "x",
            "--operator",
            str(uuid.uuid4()),
            "--break-glass",
            "--confirm",
        ]
    )

    assert code == 2


# --- smaller guards --------------------------------------------------------------------------


def test_a_route_must_name_at_least_one_permission_or_role() -> None:
    with pytest.raises(ValueError, match="at least one"):
        require_permission()
    with pytest.raises(ValueError, match="at least one"):
        require_roles()


def test_the_database_sets_the_audit_time_whatever_the_caller_sends(db_session: Session) -> None:
    db_session.execute(
        text(
            "insert into app.audit_logs (id, occurred_at, actor_kind, action, target_type, "
            "target_id) values (gen_random_uuid(), '2001-01-01', 'system', 'test.backdated', "
            "'test', '1')"
        )
    )

    stamped = db_session.execute(
        text(
            "select occurred_at > now() - interval '1 minute' from app.audit_logs "
            "where action = 'test.backdated'"
        )
    ).scalar()

    assert stamped is True


def test_audit_entries_can_be_added_but_never_changed_or_removed(db_session: Session) -> None:
    service.record_audit(
        db_session,
        actor_id=None,
        actor_kind="system",
        action="test.entry",
        target_type="test",
        target_id="1",
    )
    db_session.flush()

    for statement in (
        "update app.audit_logs set action = 'changed'",
        "delete from app.audit_logs",
        "truncate app.audit_logs",
    ):
        with pytest.raises(DBAPIError, match="append-only"), db_session.begin_nested():
            db_session.execute(text(statement))
    assert audit_entries(db_session)[-1].action == "test.entry"
