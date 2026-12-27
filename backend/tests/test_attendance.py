import uuid
from datetime import UTC, datetime, timedelta

import pytest
from auth_support import ISSUER, Signer
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import get_session
from app.main import create_app
from app.modules.attendance.rates import MEETINGS_PER_YEAR
from app.modules.auth import service as auth_service
from app.modules.auth.models import AuditLog
from app.modules.auth.tokens import SigningKeys, TokenVerifier
from app.modules.events.service import LOCAL_ZONE
from app.modules.members import repository as members
from app.modules.members.models import Member
from app.modules.new_membership.models import NewMembership

URL = "/api/v1/admin/attendance"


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


def member(db_session: Session, first: str = "Ada", last: str = "Example", **values) -> Member:
    application = NewMembership(
        **{
            "first_name": first,
            "last_name": last,
            "email": f"{uuid.uuid4().hex}@example.org",
            "phone": "314-555-0100",
            "marital_status": "single",
            "birth_month": 5,
            "birth_day": 4,
            "heard_about": "event",
            "privacy_notice_accepted_at": "2026-12-01T00:00:00Z",
            "privacy_notice_version": "test",
            "status": "approved",
        }
    )
    db_session.add(application)
    db_session.flush()
    row = members.create_from_application(db_session, application)
    for name, value in values.items():
        setattr(row, name, value)
    db_session.flush()
    return row


def when(days: int) -> datetime:
    """A moment this many days from now (negative: already past)."""
    return datetime.now(UTC) + timedelta(days=days)


def meeting_body(days: int = -3, **changes) -> dict:
    return {
        "title": "Monthly general meeting",
        "starts_at": when(days).isoformat(),
        "place": "Community hall",
        **changes,
    }


def make_meeting(api: TestClient, headers: dict, days: int = -3, **changes) -> str:
    response = api.post(f"{URL}/meetings", headers=headers, json=meeting_body(days, **changes))
    assert response.status_code == 201, response.text
    return response.json()["id"]


def register(api: TestClient, headers: dict, meeting_id: str, *entries: tuple[Member, str]):
    body = {"entries": [{"member_id": str(m.id), "status": status} for m, status in entries]}
    return api.post(f"{URL}/meetings/{meeting_id}/register", headers=headers, json=body)


def correct(api, headers, meeting_id, member_id, seen, new, reason="Wrote the wrong box"):
    return api.post(
        f"{URL}/meetings/{meeting_id}/members/{member_id}/correct",
        headers=headers,
        json={"seen_status": seen, "new_status": new, "reason": reason},
    )


def year_of(days: int) -> int:
    return when(days).astimezone(LOCAL_ZONE).year


def actions(db_session: Session, prefix: str = "attendance.") -> list[str]:
    query = select(AuditLog.action).where(AuditLog.action.startswith(prefix))
    return sorted(db_session.scalars(query))


def test_a_meeting_is_made_listed_and_read(api: TestClient, db_session, secretary) -> None:
    meeting_id = make_meeting(api, secretary)
    ada = member(db_session)

    listing = api.get(f"{URL}/meetings", headers=secretary, params={"year": year_of(-3)})
    assert listing.status_code == 200
    assert [item["id"] for item in listing.json()["items"]] == [meeting_id]
    assert listing.json()["items"][0]["marked"] == 0

    detail = api.get(f"{URL}/meetings/{meeting_id}", headers=secretary).json()
    assert detail["title"] == "Monthly general meeting"
    assert detail["can_take_register"] is True
    assert detail["can_edit"] is True
    assert [row["member_id"] for row in detail["entries"]] == [str(ada.id)]
    assert detail["entries"][0]["status"] is None


def test_a_register_saves_every_status_with_who_and_when(
    api: TestClient, db_session, secretary
) -> None:
    meeting_id = make_meeting(api, secretary)
    ada, bayo, chi = (member(db_session, first, "Example") for first in ("Ada", "Bayo", "Chi"))

    response = register(api, secretary, meeting_id, (ada, "present"), (bayo, "excused"))
    assert response.status_code == 200
    assert response.json() == {"saved": 2, "unchanged": 0}

    detail = api.get(f"{URL}/meetings/{meeting_id}", headers=secretary).json()
    by_member = {row["member_id"]: row["status"] for row in detail["entries"]}
    assert by_member == {str(ada.id): "present", str(bayo.id): "excused", str(chi.id): None}
    assert detail["counts"] == {"present": 1, "excused": 1, "absent": 0}
    assert detail["can_edit"] is False
    # The rest of the register can be finished later.
    later = register(api, secretary, meeting_id, (chi, "absent"))
    assert later.json() == {"saved": 1, "unchanged": 0}
    row = db_session.execute(
        text("select recorded_by, recorded_at from app.attendance_records limit 1")
    ).one()
    assert row.recorded_by is not None and row.recorded_at is not None


def test_saving_the_same_status_again_changes_nothing(
    api: TestClient, db_session, secretary
) -> None:
    meeting_id = make_meeting(api, secretary)
    ada = member(db_session)
    register(api, secretary, meeting_id, (ada, "present"))

    again = register(api, secretary, meeting_id, (ada, "present"))

    assert again.status_code == 200
    assert again.json() == {"saved": 0, "unchanged": 1}


def test_a_saved_status_cannot_be_changed_by_saving_the_register(
    api: TestClient, db_session, secretary
) -> None:
    meeting_id = make_meeting(api, secretary)
    ada = member(db_session)
    bayo = member(db_session, "Bayo")
    register(api, secretary, meeting_id, (ada, "present"))

    response = register(api, secretary, meeting_id, (bayo, "present"), (ada, "absent"))

    assert response.status_code == 409
    detail = api.get(f"{URL}/meetings/{meeting_id}", headers=secretary).json()
    assert {row["member_id"]: row["status"] for row in detail["entries"]} == {
        str(ada.id): "present",
        str(bayo.id): None,
    }


def test_a_future_meeting_has_no_register_yet(api: TestClient, db_session, secretary) -> None:
    meeting_id = make_meeting(api, secretary, days=5)
    ada = member(db_session)

    response = register(api, secretary, meeting_id, (ada, "present"))

    assert response.status_code == 409
    detail = api.get(f"{URL}/meetings/{meeting_id}", headers=secretary).json()
    assert detail["can_take_register"] is False


def test_a_past_meeting_can_be_added_and_marked_afterwards(
    api: TestClient, db_session, secretary
) -> None:
    meeting_id = make_meeting(api, secretary, days=-400)
    ada = member(db_session)

    assert register(api, secretary, meeting_id, (ada, "present")).status_code == 200


def test_inactive_members_are_not_on_a_new_register_but_keep_their_records(
    api: TestClient, db_session, secretary
) -> None:
    meeting_id = make_meeting(api, secretary)
    ada = member(db_session)
    bayo = member(db_session, "Bayo")
    register(api, secretary, meeting_id, (ada, "present"))
    ada.status = "inactive"
    bayo.status = "inactive"
    db_session.flush()

    detail = api.get(f"{URL}/meetings/{meeting_id}", headers=secretary).json()
    assert [row["member_id"] for row in detail["entries"]] == [str(ada.id)]
    assert detail["entries"][0]["member_status"] == "inactive"
    assert register(api, secretary, meeting_id, (bayo, "present")).status_code == 409


def test_a_member_who_does_not_exist_is_not_found(api: TestClient, db_session, secretary) -> None:
    meeting_id = make_meeting(api, secretary)
    ghost = {"entries": [{"member_id": str(uuid.uuid4()), "status": "present"}]}

    response = api.post(f"{URL}/meetings/{meeting_id}/register", headers=secretary, json=ghost)

    assert response.status_code == 404
    assert api.get(f"{URL}/meetings/{uuid.uuid4()}", headers=secretary).status_code == 404


def test_a_correction_keeps_the_old_status_and_the_reason(
    api: TestClient, db_session, secretary
) -> None:
    meeting_id = make_meeting(api, secretary)
    ada = member(db_session)
    register(api, secretary, meeting_id, (ada, "absent"))

    response = correct(api, secretary, meeting_id, ada.id, "absent", "present")

    assert response.status_code == 200
    assert response.json() == {"status": "present"}
    rows = db_session.execute(
        text("select old_status, new_status, reason from app.attendance_adjustments")
    ).all()
    assert [tuple(row) for row in rows] == [("absent", "present", "Wrote the wrong box")]
    history = api.get(
        f"{URL}/members/{ada.id}", headers=secretary, params={"year": year_of(-3)}
    ).json()
    assert history["adjustments"][0]["old_status"] == "absent"
    assert history["adjustments"][0]["reason"] == "Wrote the wrong box"
    assert history["present"] == 1


def test_a_correction_made_from_an_old_view_is_refused(
    api: TestClient, db_session, secretary
) -> None:
    meeting_id = make_meeting(api, secretary)
    ada = member(db_session)
    register(api, secretary, meeting_id, (ada, "absent"))
    assert correct(api, secretary, meeting_id, ada.id, "absent", "present").status_code == 200

    stale = correct(api, secretary, meeting_id, ada.id, "absent", "excused")

    assert stale.status_code == 409
    count = db_session.execute(text("select count(*) from app.attendance_adjustments")).scalar()
    assert count == 1


def test_a_correction_needs_a_different_status_and_a_reason(
    api: TestClient, db_session, secretary
) -> None:
    meeting_id = make_meeting(api, secretary)
    ada = member(db_session)
    register(api, secretary, meeting_id, (ada, "absent"))

    assert correct(api, secretary, meeting_id, ada.id, "absent", "absent").status_code == 422
    assert correct(api, secretary, meeting_id, ada.id, "absent", "present", " ").status_code == 422
    unmarked = member(db_session, "Bayo")
    assert correct(api, secretary, meeting_id, unmarked.id, "absent", "present").status_code == 404


def test_the_yearly_count_is_attended_excused_and_absent(
    api: TestClient, db_session, secretary
) -> None:
    ada = member(db_session)
    for days, status in ((-5, "present"), (-6, "present"), (-7, "excused"), (-8, "absent")):
        register(api, secretary, make_meeting(api, secretary, days), (ada, status))
    make_meeting(api, secretary, -9)  # held, but nobody marked yet: not an absence
    year = year_of(-5)

    page = api.get(f"{URL}/members", headers=secretary, params={"year": year}).json()

    assert page["per_year"] == MEETINGS_PER_YEAR == 10
    row = next(item for item in page["items"] if item["id"] == str(ada.id))
    assert (row["present"], row["excused"], row["absent"]) == (2, 1, 1)
    detail = api.get(f"{URL}/members/{ada.id}", headers=secretary, params={"year": year}).json()
    assert (detail["present"], detail["excused"], detail["absent"]) == (2, 1, 1)
    assert detail["per_year"] == 10
    assert len(detail["meetings"]) == 5
    assert [m["status"] for m in detail["meetings"]].count(None) == 1


def test_a_cancelled_meeting_counts_for_nobody(api: TestClient, db_session, secretary) -> None:
    ada = member(db_session)
    meeting_id = make_meeting(api, secretary)
    cancelled = api.post(
        f"{URL}/meetings/{meeting_id}/cancel", headers=secretary, json={"reason": "Hall closed"}
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"
    assert cancelled.json()["cancel_reason"] == "Hall closed"

    assert register(api, secretary, meeting_id, (ada, "present")).status_code == 409
    detail = api.get(
        f"{URL}/members/{ada.id}", headers=secretary, params={"year": year_of(-3)}
    ).json()
    assert detail["meetings"] == []


def test_a_meeting_is_edited_or_cancelled_only_before_anyone_is_marked(
    api: TestClient, db_session, secretary
) -> None:
    meeting_id = make_meeting(api, secretary)
    edit = api.post(
        f"{URL}/meetings/{meeting_id}", headers=secretary, json=meeting_body(-3, place="Hall B")
    )
    assert edit.status_code == 200
    assert edit.json()["place"] == "Hall B"

    register(api, secretary, meeting_id, (member(db_session), "present"))

    assert (
        api.post(
            f"{URL}/meetings/{meeting_id}", headers=secretary, json=meeting_body(-3)
        ).status_code
        == 409
    )
    assert (
        api.post(
            f"{URL}/meetings/{meeting_id}/cancel", headers=secretary, json={"reason": "Oops"}
        ).status_code
        == 409
    )


def test_a_cancelled_meeting_cannot_be_edited_or_cancelled_again(
    api: TestClient, secretary
) -> None:
    meeting_id = make_meeting(api, secretary)
    api.post(f"{URL}/meetings/{meeting_id}/cancel", headers=secretary, json={"reason": "Storm"})

    assert (
        api.post(
            f"{URL}/meetings/{meeting_id}", headers=secretary, json=meeting_body(-3)
        ).status_code
        == 409
    )
    assert (
        api.post(
            f"{URL}/meetings/{meeting_id}/cancel", headers=secretary, json={"reason": "Again"}
        ).status_code
        == 409
    )


def test_the_list_can_be_searched_and_narrowed_to_low_attendance(
    api: TestClient, db_session, secretary
) -> None:
    ada = member(db_session, "Ada", "Okafor")
    bayo = member(db_session, "Bayo", "Adeyemi")
    for days in (-5, -6):
        register(
            api, secretary, make_meeting(api, secretary, days), (ada, "present"), (bayo, "absent")
        )
    year = year_of(-5)

    low = api.get(f"{URL}/members", headers=secretary, params={"year": year, "below": 1}).json()
    assert [item["id"] for item in low["items"]] == [str(bayo.id)]
    assert low["total"] == 1

    found = api.get(f"{URL}/members", headers=secretary, params={"year": year, "q": "okaf"}).json()
    assert [item["id"] for item in found["items"]] == [str(ada.id)]
    by_number = api.get(
        f"{URL}/members", headers=secretary, params={"year": year, "q": ada.member_no}
    ).json()
    assert [item["id"] for item in by_number["items"]] == [str(ada.id)]


def test_a_search_with_wildcards_is_taken_literally(api: TestClient, db_session, secretary) -> None:
    member(db_session, "Ada", "Okafor")

    page = api.get(f"{URL}/members", headers=secretary, params={"q": "%"}).json()

    assert page["items"] == []


@pytest.mark.parametrize(
    "roles,reads,writes",
    [
        (("SECRETARY",), 200, True),
        (("EXECUTIVE",), 200, False),
        (("TREASURER",), 403, False),
        (("CONTENT_MANAGER",), 403, False),
        ((), 403, False),
    ],
)
def test_who_can_read_and_who_can_write(
    api: TestClient, db_session, officer, secretary, roles, reads, writes
) -> None:
    meeting_id = make_meeting(api, secretary)
    ada = member(db_session)
    headers = officer(*roles)

    for path in (
        "/meetings",
        f"/meetings/{meeting_id}",
        "/members",
        f"/members/{ada.id}",
    ):
        assert api.get(f"{URL}{path}", headers=headers).status_code == reads, path
    attempts = [
        api.post(f"{URL}/meetings", headers=headers, json=meeting_body()),
        api.post(f"{URL}/meetings/{meeting_id}", headers=headers, json=meeting_body()),
        api.post(f"{URL}/meetings/{meeting_id}/cancel", headers=headers, json={"reason": "x"}),
        api.post(
            f"{URL}/meetings/{meeting_id}/register",
            headers=headers,
            json={"entries": [{"member_id": str(ada.id), "status": "present"}]},
        ),
        correct(api, headers, meeting_id, ada.id, "absent", "present"),
    ]
    if writes:
        assert all(attempt.status_code != 403 for attempt in attempts)
    else:
        assert [attempt.status_code for attempt in attempts] == [403] * 5


def test_nobody_gets_in_without_signing_in_or_without_the_second_factor(
    api: TestClient, officer
) -> None:
    weak = officer("SECRETARY", aal="aal1")

    for headers in (weak, {}):
        for path in ("/meetings", "/members"):
            assert api.get(f"{URL}{path}", headers=headers).status_code in (401, 403)
        assert api.post(f"{URL}/meetings", headers=headers, json=meeting_body()).status_code in (
            401,
            403,
        )
    assert api.get(f"{URL}/meetings", headers={}).status_code == 401
    assert api.get(f"{URL}/meetings", headers=weak).status_code == 403


def test_attendance_is_never_cached(api: TestClient, db_session, secretary) -> None:
    meeting_id = make_meeting(api, secretary)
    ada = member(db_session)

    for path in ("/meetings", f"/meetings/{meeting_id}", "/members", f"/members/{ada.id}"):
        response = api.get(f"{URL}{path}", headers=secretary)
        assert response.headers["cache-control"] == "private, no-store"
        assert "Authorization" in response.headers["vary"]


@pytest.mark.parametrize(
    "changes",
    [
        {"title": ""},
        {"title": "   "},
        {"place": ""},
        {"title": "x" * 121},
        {"title": "Two\nlines"},
        {"title": "Hidden\u202etext"},
        {"starts_at": "2026-02-10T19:00:00"},
        {"starts_at": "1999-02-10T19:00:00Z"},
        {"starts_at": "not a date"},
        {"unknown": "field"},
    ],
)
def test_a_meeting_must_be_sensible(api: TestClient, secretary, changes: dict) -> None:
    body = {**meeting_body(), **changes}

    response = api.post(f"{URL}/meetings", headers=secretary, json=body)

    assert response.status_code == 422


def test_a_register_must_be_sensible(api: TestClient, db_session, secretary) -> None:
    meeting_id = make_meeting(api, secretary)
    ada = member(db_session)
    path = f"{URL}/meetings/{meeting_id}/register"
    entry = {"member_id": str(ada.id), "status": "present"}

    for body in (
        {"entries": []},
        {"entries": [entry, entry]},
        {"entries": [{**entry, "status": "late"}]},
        {"entries": [{**entry, "extra": 1}]},
        {"entries": [{"member_id": "nope", "status": "present"}]},
        {"entries": [entry] * 501},
    ):
        assert api.post(path, headers=secretary, json=body).status_code == 422


def test_a_year_out_of_range_is_refused(api: TestClient, secretary) -> None:
    for year in (1999, 2101):
        assert (
            api.get(f"{URL}/meetings", headers=secretary, params={"year": year}).status_code == 422
        )
        assert (
            api.get(f"{URL}/members", headers=secretary, params={"year": year}).status_code == 422
        )


def test_the_audit_log_holds_ids_and_fixed_words_only(
    api: TestClient, db_session, secretary
) -> None:
    ada = member(db_session, "Ada", "Secretname")
    meeting_id = make_meeting(api, secretary, title="Secret title", place="Secret place")
    register(api, secretary, meeting_id, (ada, "absent"))
    correct(api, secretary, meeting_id, ada.id, "absent", "present", "Secret reason")
    api.get(f"{URL}/members", headers=secretary, params={"q": "Secretname", "below": 3})
    api.get(f"{URL}/meetings/{meeting_id}", headers=secretary)
    api.get(f"{URL}/members/{ada.id}", headers=secretary)
    api.post(f"{URL}/meetings", headers=secretary, json=meeting_body())
    other = make_meeting(api, secretary)
    api.post(f"{URL}/meetings/{other}/cancel", headers=secretary, json={"reason": "Secret why"})

    assert {
        "attendance.meeting.create",
        "attendance.meeting.cancel",
        "attendance.register",
        "attendance.correct",
        "attendance.list",
        "attendance.meeting.read",
        "attendance.read",
    } <= set(actions(db_session))
    text_of_audit = " ".join(
        f"{row.detail} {row.target_id}"
        for row in db_session.scalars(
            select(AuditLog).where(AuditLog.action.startswith("attendance."))
        )
    )
    for secret in ("Secret", "Secretname", "Ada", "Community hall"):
        assert secret not in text_of_audit


@pytest.mark.parametrize(
    "table,statement",
    [
        ("meetings", "delete from app.meetings"),
        ("attendance_records", "delete from app.attendance_records"),
        ("attendance_adjustments", "delete from app.attendance_adjustments"),
        ("attendance_adjustments", "update app.attendance_adjustments set reason = 'x'"),
        ("attendance_records", "update app.attendance_records set recorded_by = gen_random_uuid()"),
        ("attendance_records", "update app.attendance_records set member_id = gen_random_uuid()"),
        ("attendance_records", "truncate app.attendance_records cascade"),
        # A status changes only through an adjustment, never by itself.
        ("attendance_records", "update app.attendance_records set status = 'excused'"),
        # A meeting someone is marked at cannot be moved, cancelled or changed in any way.
        ("meetings", "update app.meetings set starts_at = now() + interval '30 days'"),
        ("meetings", "update app.meetings set status = 'cancelled', cancel_reason = 'x'"),
        ("meetings", "update app.meetings set created_by = gen_random_uuid()"),
    ],
)
def test_the_database_refuses_to_change_or_delete_attendance_history(
    api: TestClient, db_session: Session, secretary, table: str, statement: str
) -> None:
    ada = member(db_session)
    meeting_id = make_meeting(api, secretary)
    register(api, secretary, meeting_id, (ada, "absent"))
    correct(api, secretary, meeting_id, ada.id, "absent", "present")

    with pytest.raises(DBAPIError, match="never changed or deleted"), db_session.begin_nested():
        db_session.execute(text(statement))


def test_two_marks_for_one_member_at_one_meeting_cannot_exist(
    api: TestClient, db_session: Session, secretary
) -> None:
    ada = member(db_session)
    meeting_id = make_meeting(api, secretary)
    register(api, secretary, meeting_id, (ada, "present"))

    with pytest.raises(DBAPIError, match="uq_attendance_records_meeting_id_member_id"):
        with db_session.begin_nested():
            db_session.execute(
                text(
                    "insert into app.attendance_records (id, meeting_id, member_id, status,"
                    " recorded_by) values (gen_random_uuid(), :meeting, :member, 'absent',"
                    " gen_random_uuid())"
                ),
                {"meeting": meeting_id, "member": str(ada.id)},
            )


def test_a_cancelled_meeting_cannot_be_brought_back_by_the_database(
    api: TestClient, db_session: Session, secretary
) -> None:
    meeting_id = make_meeting(api, secretary)
    api.post(f"{URL}/meetings/{meeting_id}/cancel", headers=secretary, json={"reason": "Storm"})

    with pytest.raises(DBAPIError, match="never changed or deleted"), db_session.begin_nested():
        db_session.execute(
            text("update app.meetings set status = 'scheduled', cancel_reason = null")
        )


def test_an_adjustment_that_does_not_match_the_saved_status_is_refused(
    api: TestClient, db_session: Session, secretary
) -> None:
    ada = member(db_session)
    meeting_id = make_meeting(api, secretary)
    register(api, secretary, meeting_id, (ada, "present"))
    record_id = db_session.execute(text("select id from app.attendance_records")).scalar()

    with pytest.raises(DBAPIError, match="does not match"), db_session.begin_nested():
        db_session.execute(
            text(
                "insert into app.attendance_adjustments (id, record_id, old_status, new_status,"
                " reason, changed_by) values (gen_random_uuid(), :record, 'absent', 'excused',"
                " 'x', gen_random_uuid())"
            ),
            {"record": str(record_id)},
        )
    status = db_session.execute(text("select status from app.attendance_records")).scalar()
    assert status == "present"


def test_a_meeting_edit_is_audited_by_field_name_only(
    api: TestClient, db_session: Session, secretary
) -> None:
    meeting_id = make_meeting(api, secretary)
    kept = api.get(f"{URL}/meetings/{meeting_id}", headers=secretary).json()["starts_at"]
    api.post(
        f"{URL}/meetings/{meeting_id}",
        headers=secretary,
        json=meeting_body(-3, title="Secret new title", starts_at=kept),
    )

    entry = db_session.scalar(
        select(AuditLog).where(AuditLog.action == "attendance.meeting.update")
    )
    assert entry.detail == {"changed": ["title"]}
