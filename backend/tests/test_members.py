import json
import uuid

import pytest
from auth_support import EMAIL, ISSUER, Signer
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import get_session
from app.main import create_app
from app.modules.auth import service as auth_service
from app.modules.auth.models import AuditLog
from app.modules.auth.tokens import SigningKeys, TokenVerifier
from app.modules.members import repository as members
from app.modules.members.models import Member
from app.modules.new_membership.models import NewMembership

URL = "/api/v1/admin/members"
APPLICATIONS = "/api/v1/admin/applications"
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


@pytest.fixture
def treasurer(officer) -> dict[str, str]:
    return officer("TREASURER")


def application(db_session: Session, **values) -> NewMembership:
    row = NewMembership(
        **{
            "first_name": "Ada",
            "last_name": "Example",
            "email": f"{uuid.uuid4().hex}@example.org",
            "phone": "314-555-0100",
            "marital_status": "married",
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


def approved(api: TestClient, db_session: Session, headers: dict, **values) -> tuple[str, str]:
    """An application approved through the API: returns the application's and member's ids."""
    row = application(db_session, **values)
    assert (
        api.post(f"{APPLICATIONS}/{row.id}/approve", headers=headers, json=PAY).status_code == 200
    )
    member = db_session.scalar(select(Member).where(Member.application_id == row.id))
    return str(row.id), str(member.id)


def actions(db_session: Session, prefix: str = "member.") -> list[str]:
    query = select(AuditLog.action).where(AuditLog.action.startswith(prefix))
    return sorted(db_session.scalars(query))


def status_body(seen: str, new: str, note: str = "Left the area") -> dict:
    return {"seen_status": seen, "status": new, "note": note}


def test_approving_makes_one_member_copying_the_application(
    api: TestClient, db_session: Session, treasurer
) -> None:
    app_id, member_id = approved(
        api,
        db_session,
        treasurer,
        first_name="Chinwe",
        marital_status="single",
        birth_month=2,
        birth_day=29,
    )

    member = db_session.get(Member, uuid.UUID(member_id))
    assert (member.first_name, member.marital_status, member.status) == (
        "Chinwe",
        "single",
        "active",
    )
    assert (member.birth_month, member.birth_day) == (2, 29)
    assert str(member.application_id) == app_id
    assert member.auth_user_id is None
    assert member.member_no.startswith("IU-") and len(member.member_no) == len("IU-2026-0001")

    # A second approval is refused and makes no second member.
    assert (
        api.post(f"{APPLICATIONS}/{app_id}/approve", headers=treasurer, json=PAY).status_code == 409
    )
    count = db_session.scalars(
        select(Member).where(Member.application_id == uuid.UUID(app_id))
    ).all()
    assert len(count) == 1


def test_member_numbers_count_up_and_are_never_reused(
    api: TestClient, db_session: Session, treasurer
) -> None:
    first = approved(api, db_session, treasurer)[1]
    second = approved(api, db_session, treasurer)[1]

    numbers = [db_session.get(Member, uuid.UUID(m)).member_no for m in (first, second)]
    counters = [int(number.rsplit("-", 1)[1]) for number in numbers]
    assert counters[1] == counters[0] + 1 and numbers[0] != numbers[1]


def test_a_rejected_application_makes_no_member(
    api: TestClient, db_session: Session, treasurer
) -> None:
    row = application(db_session)
    body = {"reason": "Duplicate", "seen_status": "submitted"}

    assert (
        api.post(f"{APPLICATIONS}/{row.id}/reject", headers=treasurer, json=body).status_code == 200
    )

    assert db_session.scalar(select(Member).where(Member.application_id == row.id)) is None


def test_rejecting_an_approval_makes_the_member_inactive_and_keeps_the_record(
    api: TestClient, db_session: Session, treasurer
) -> None:
    app_id, member_id = approved(api, db_session, treasurer)
    body = {"reason": "Approved in error", "seen_status": "approved"}

    assert (
        api.post(f"{APPLICATIONS}/{app_id}/reject", headers=treasurer, json=body).status_code == 200
    )

    db_session.expire_all()
    assert db_session.get(Member, uuid.UUID(member_id)).status == "inactive"
    entry = db_session.scalar(
        select(AuditLog).where(
            AuditLog.action == "application.reject", AuditLog.target_id == app_id
        )
    )
    assert entry.detail["member_made_inactive"] == member_id


def test_the_database_allows_one_member_for_each_application(
    db_session: Session, api: TestClient, treasurer
) -> None:
    app_id, _ = approved(api, db_session, treasurer)
    row = db_session.get(NewMembership, uuid.UUID(app_id))

    with pytest.raises(IntegrityError), db_session.begin_nested():
        members.create_from_application(db_session, row)


def test_the_list_filters_searches_and_pages(
    api: TestClient, db_session: Session, treasurer
) -> None:
    _, ada = approved(api, db_session, treasurer, first_name="Zuzu", last_name="Uniqueson")
    _, obi = approved(
        api, db_session, treasurer, first_name="Obi", last_name="Other", email="obi.q@example.org"
    )
    api.post(f"{URL}/{obi}/status", headers=treasurer, json=status_body("active", "inactive"))

    def ids(**params) -> list[str]:
        body = api.get(URL, headers=treasurer, params=params).json()
        return [item["id"] for item in body["items"]]

    assert ada in ids(view="active") and obi not in ids(view="active")
    assert obi in ids(view="inactive") and ada not in ids(view="inactive")
    assert {ada, obi} <= set(ids(view="all"))
    assert ids(q="uniqueson", view="all") == [ada]
    assert ids(q="OBI.Q@", view="all") == [obi]
    assert ids(q="%", view="all") == []  # a percent sign is text, not a wildcard
    assert ids(q="_" * 3, view="all") == []
    assert api.get(URL, headers=treasurer, params={"q": "x" * 101}).status_code == 422
    assert api.get(URL, headers=treasurer, params={"view": "bogus"}).status_code == 422
    page = api.get(URL, headers=treasurer, params={"view": "all", "limit": 1}).json()
    assert len(page["items"]) == 1 and page["total"] >= 2
    for params in ({"limit": 51}, {"limit": 0}, {"offset": -1}, {"offset": 10_001}):
        assert api.get(URL, headers=treasurer, params=params).status_code == 422


def test_the_detail_and_list_never_carry_a_year_or_how_they_heard(
    api: TestClient, db_session: Session, treasurer
) -> None:
    _, member_id = approved(api, db_session, treasurer, birth_month=11, birth_day=23)

    detail = api.get(f"{URL}/{member_id}", headers=treasurer)
    listing = api.get(URL, headers=treasurer)

    body = detail.json()
    assert (body["birth_month"], body["birth_day"], body["marital_status"]) == (11, 23, "married")
    assert body["has_account"] is False
    for response in (detail, listing):
        for word in ("heard_about", "date_of_birth", "birth_year", "age", "auth_user_id"):
            assert f'"{word}"' not in response.text
        assert response.headers["cache-control"] == "private, no-store"
    assert "birth_month" not in listing.text and "phone" not in listing.text


def test_changing_the_status_needs_a_note_and_a_fresh_screen(
    api: TestClient, db_session: Session, treasurer
) -> None:
    _, member_id = approved(api, db_session, treasurer)
    one = f"{URL}/{member_id}/status"

    assert (
        api.post(one, headers=treasurer, json=status_body("active", "inactive", " ")).status_code
        == 422
    )
    assert (
        api.post(one, headers=treasurer, json=status_body("inactive", "active")).status_code == 409
    )
    assert api.post(one, headers=treasurer, json=status_body("active", "active")).status_code == 409
    assert api.post(one, headers=treasurer, json=status_body("active", "inactive")).json() == {
        "status": "inactive"
    }
    assert (
        api.post(one, headers=treasurer, json=status_body("inactive", "active")).status_code == 200
    )
    assert (
        api.post(
            one, headers=treasurer, json={"status": "inactive", "seen_status": "active"}
        ).status_code
        == 422
    )
    assert (
        api.post(
            one, headers=treasurer, json={**status_body("active", "inactive"), "extra": 1}
        ).status_code
        == 422
    )


def test_marital_status_can_be_set_and_corrected(
    api: TestClient, db_session: Session, treasurer
) -> None:
    _, member_id = approved(api, db_session, treasurer, marital_status=None)
    one = f"{URL}/{member_id}/marital-status"

    def change(seen, new, note="Told us at the meeting"):
        return api.post(
            one,
            headers=treasurer,
            json={"seen_marital_status": seen, "marital_status": new, "note": note},
        )

    assert api.get(f"{URL}/{member_id}", headers=treasurer).json()["marital_status"] is None
    assert change(None, "single").json() == {"marital_status": "single"}
    assert change(None, "married").status_code == 409  # the screen was out of date
    assert change("single", "married").status_code == 200
    assert change("married", "divorced").status_code == 422
    assert change("married", "married").status_code == 409
    assert change("married", "single", note="").status_code == 422
    db_session.expire_all()
    assert db_session.get(Member, uuid.UUID(member_id)).marital_status == "married"


def test_nobody_changes_their_own_record(api: TestClient, db_session: Session, officer) -> None:
    # The test tokens carry this address, so an application from it is the officer's own.
    headers = officer("TREASURER")
    # Nobody can approve their own application, so the record is made directly.
    own = application(db_session, email=EMAIL.lower(), status="approved")
    member_id = str(members.create_from_application(db_session, own).id)

    body = api.get(f"{URL}/{member_id}", headers=headers).json()
    assert (body["is_own"], body["can_change"]) == (True, False)
    status = api.post(
        f"{URL}/{member_id}/status", headers=headers, json=status_body("active", "inactive")
    )
    marital = api.post(
        f"{URL}/{member_id}/marital-status",
        headers=headers,
        json={"seen_marital_status": "married", "marital_status": "single", "note": "x"},
    )
    assert (status.status_code, marital.status_code) == (403, 403)
    assert db_session.get(Member, uuid.UUID(member_id)).status == "active"


@pytest.mark.parametrize(
    ("role", "reads", "changes", "backup"),
    [
        ("TREASURER", True, True, False),
        ("EXECUTIVE", True, True, True),
        ("SECRETARY", True, False, False),
    ],
)
def test_who_may_read_and_who_may_change(
    api: TestClient, db_session: Session, treasurer, officer, role, reads, changes, backup
) -> None:
    _, member_id = approved(api, db_session, treasurer)
    headers = officer(role)

    assert (api.get(URL, headers=headers).status_code == 200) is reads
    assert (api.get(f"{URL}/{member_id}", headers=headers).json()["can_change"]) is changes
    response = api.post(
        f"{URL}/{member_id}/status", headers=headers, json=status_body("active", "inactive")
    )
    assert response.status_code == (200 if changes else 403)
    if changes:
        entry = db_session.scalar(select(AuditLog).where(AuditLog.action == "member.status"))
        assert entry.detail == {
            "from": "active",
            "to": "inactive",
            **({"backup": True} if backup else {}),
        }


@pytest.mark.parametrize("roles", [(), ("MEMBER",), ("CONTENT_MANAGER",), ("SUPER_ADMIN",)])
def test_nobody_else_can_see_or_change_members(
    api: TestClient, db_session: Session, treasurer, officer, roles
) -> None:
    _, member_id = approved(api, db_session, treasurer)
    one = f"{URL}/{member_id}"
    marital = {"seen_marital_status": "married", "marital_status": "single", "note": "x"}

    for headers, code in ((officer(*roles), 403), ({}, 401)):
        assert api.get(URL, headers=headers).status_code == code
        assert api.get(one, headers=headers).status_code == code
        assert (
            api.post(
                f"{one}/status", headers=headers, json=status_body("active", "inactive")
            ).status_code
            == code
        )
        assert api.post(f"{one}/marital-status", headers=headers, json=marital).status_code == code
    assert db_session.get(Member, uuid.UUID(member_id)).status == "active"


def test_officers_need_the_second_factor(
    api: TestClient, db_session: Session, treasurer, officer
) -> None:
    _, member_id = approved(api, db_session, treasurer)
    weak = officer("TREASURER", aal="aal1")

    assert api.get(URL, headers=weak).status_code == 403
    assert api.get(f"{URL}/{member_id}", headers=weak).status_code == 403
    assert (
        api.post(
            f"{URL}/{member_id}/status", headers=weak, json=status_body("active", "inactive")
        ).status_code
        == 403
    )


def test_an_unknown_member_is_not_found(api: TestClient, treasurer) -> None:
    missing = uuid.uuid4()

    assert api.get(f"{URL}/{missing}", headers=treasurer).status_code == 404
    assert (
        api.post(
            f"{URL}/{missing}/status", headers=treasurer, json=status_body("active", "inactive")
        ).status_code
        == 404
    )


def test_audit_entries_hold_no_personal_data(
    api: TestClient, db_session: Session, treasurer
) -> None:
    _, member_id = approved(
        api,
        db_session,
        treasurer,
        first_name="Zed Unique",
        email="zed.unique@example.org",
        phone="314-555-0188",
        marital_status=None,
        birth_month=11,
        birth_day=23,
    )
    api.get(URL, headers=treasurer, params={"q": "Zed Unique"})
    api.get(f"{URL}/{member_id}", headers=treasurer)
    api.post(
        f"{URL}/{member_id}/status",
        headers=treasurer,
        json=status_body("active", "inactive", "Note-Secret-Word"),
    )
    api.post(
        f"{URL}/{member_id}/marital-status",
        headers=treasurer,
        json={"seen_marital_status": None, "marital_status": "married", "note": "Note-Secret-Word"},
    )

    entries = db_session.scalars(select(AuditLog).where(AuditLog.action.startswith("member.")))
    written = json.dumps([[e.action, e.target_type, e.target_id, e.detail] for e in entries])
    for word in ("Zed", "unique", "0188", "Note-Secret-Word", "married", "single", "november"):
        assert word not in written
    assert {"member.list", "member.read", "member.status", "member.marital_status"} <= set(
        actions(db_session)
    )


def test_members_are_counted_for_the_home_page(
    api: TestClient, db_session: Session, treasurer
) -> None:
    before = api.get("/api/v1/stats").json()["members"]
    _, member_id = approved(api, db_session, treasurer)

    assert api.get("/api/v1/stats").json()["members"] == 1
    api.post(f"{URL}/{member_id}/status", headers=treasurer, json=status_body("active", "inactive"))
    # With none active, the recorded placeholder (if any) stands in again.
    assert api.get("/api/v1/stats").json()["members"] == before


def test_the_reason_is_kept_for_officers_and_shown_newest_first(
    api: TestClient, db_session: Session, treasurer
) -> None:
    _, member_id = approved(api, db_session, treasurer, marital_status=None)
    api.post(
        f"{URL}/{member_id}/marital-status",
        headers=treasurer,
        json={
            "seen_marital_status": None,
            "marital_status": "single",
            "note": "Told us at the AGM",
        },
    )
    api.post(
        f"{URL}/{member_id}/status",
        headers=treasurer,
        json=status_body("active", "inactive", "Moved to Texas"),
    )

    history = api.get(f"{URL}/{member_id}", headers=treasurer).json()["history"]

    assert [(item["kind"], item["note"]) for item in history] == [
        ("status", "Moved to Texas"),
        ("marital_status", "Told us at the AGM"),
    ]
    assert set(history[0]) == {"kind", "note", "created_at"}
    # A refused change leaves no note behind.
    api.post(
        f"{URL}/{member_id}/status",
        headers=treasurer,
        json=status_body("active", "inactive", "Stale"),
    )
    assert len(api.get(f"{URL}/{member_id}", headers=treasurer).json()["history"]) == 2


def test_a_member_whose_application_was_rejected_cannot_be_brought_back(
    api: TestClient, db_session: Session, treasurer, officer
) -> None:
    app_id, member_id = approved(api, db_session, treasurer)
    rejected = {"reason": "Approved in error", "seen_status": "approved"}
    api.post(f"{APPLICATIONS}/{app_id}/reject", headers=treasurer, json=rejected)

    response = api.post(
        f"{URL}/{member_id}/status", headers=treasurer, json=status_body("inactive", "active")
    )

    assert response.status_code == 409
    db_session.expire_all()
    assert db_session.get(Member, uuid.UUID(member_id)).status == "inactive"


def test_the_list_audit_says_a_search_was_used_without_the_words(
    api: TestClient, db_session: Session, treasurer
) -> None:
    api.get(URL, headers=treasurer, params={"q": "Searched-Name"})
    api.get(URL, headers=treasurer)

    details = [
        e.detail
        for e in db_session.scalars(select(AuditLog).where(AuditLog.action == "member.list"))
    ]
    assert sum(1 for d in details if d.get("searched")) == 1
    assert "Searched-Name" not in json.dumps(details)


def test_member_numbers_are_padded_to_four_digits_but_never_cut(db_session: Session) -> None:
    def number(counter: int) -> str:
        return db_session.scalar(
            text("select app.format_member_no(:n, '2026-06-01T12:00:00Z'::timestamptz)"),
            {"n": counter},
        )

    assert [number(n) for n in (1, 42, 9999, 10000, 123456)] == [
        "IU-2026-0001",
        "IU-2026-0042",
        "IU-2026-9999",
        "IU-2026-10000",
        "IU-2026-123456",
    ]


def test_the_year_is_the_st_louis_year(db_session: Session) -> None:
    # 03:00 UTC on 1 January is still 31 December in St. Louis.
    number = db_session.scalar(
        text("select app.format_member_no(1, '2027-01-01T03:00:00Z'::timestamptz)")
    )

    assert number == "IU-2026-0001"
