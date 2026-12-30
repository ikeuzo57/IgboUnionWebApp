"""The Executive Dashboard: totals for every officer, never a member's balance."""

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
from app.modules.attendance.models import AttendanceRecord, Meeting
from app.modules.auth import service as auth_service
from app.modules.auth.models import AuditLog
from app.modules.auth.tokens import SigningKeys, TokenVerifier
from app.modules.dashboard import service as dashboard
from app.modules.events.models import Event
from app.modules.events.service import LOCAL_ZONE
from app.modules.members import repository as members
from app.modules.members.models import Member
from app.modules.new_membership.models import NewMembership

URL = "/api/v1/admin/dashboard"
DUES = "/api/v1/admin/dues"
APPLICATIONS = "/api/v1/admin/applications"
OFFICERS = (
    "TREASURER",
    "SECRETARY",
    "CONTENT_MANAGER",
    "EXECUTIVE",
    "SUPER_ADMIN",
    "ROLE_CONFIRMER",
)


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


def application(db_session: Session, **values) -> NewMembership:
    row = NewMembership(
        **{
            "first_name": "Ada",
            "last_name": "Obi",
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


def joined(api, db_session, headers, **values) -> Member:
    row = application(db_session, **values)
    today = datetime.now(LOCAL_ZONE).date().isoformat()
    body = {"received_on": today, "method": "cash", "registration_received": True}
    response = api.post(f"{APPLICATIONS}/{row.id}/approve", headers=headers, json=body)
    assert response.status_code == 200, response.text
    return db_session.scalar(select(Member).where(Member.application_id == row.id))


def bare_member(db_session: Session, **values) -> Member:
    row = application(db_session, status="approved", **values)
    member = members.create_from_application(db_session, row)
    db_session.flush()
    return member


def meeting(db_session: Session, title: str, days_ago: int, marks: list[tuple[Member, str]]):
    held = Meeting(
        title=title,
        starts_at=datetime.now(UTC) - timedelta(days=days_ago),
        place="Hall",
        created_by=uuid.uuid4(),
    )
    db_session.add(held)
    db_session.flush()
    for member, status in marks:
        db_session.add(
            AttendanceRecord(
                meeting_id=held.id, member_id=member.id, status=status, recorded_by=uuid.uuid4()
            )
        )
    db_session.flush()
    return held


def read(api: TestClient, headers: dict, **params):
    response = api.get(URL, headers=headers, params=params)
    assert response.status_code == 200, response.text
    return response.json()


def test_an_empty_union_reads_as_zeros_and_empty_lists(api, treasurer) -> None:
    body = read(api, treasurer)

    assert body["members"] == {"active": 0, "joined_this_month": 0}
    assert body["dues"]["collected_cents"] == 0 and body["dues"]["percent_collected"] is None
    assert body["attendance"]["rate_percent"] is None
    assert (body["events_held"], body["sponsors_showing"]) == (0, 0)
    assert body["best_meetings"] == [] and body["activities"] == []
    this_year = datetime.now(LOCAL_ZONE).year
    assert body["range"]["start"] == f"{this_year}-01-01"


@pytest.mark.parametrize("role", OFFICERS)
def test_every_officer_reads_it(api, officer, role) -> None:
    assert api.get(URL, headers=officer(role)).status_code == 200


def test_only_an_officer_with_the_second_step_reads_it(api, officer) -> None:
    assert api.get(URL).status_code == 401
    assert api.get(URL, headers=officer()).status_code == 403
    assert api.get(URL, headers=officer("MEMBER")).status_code == 403
    # The reserved role that holds no permission.
    assert api.get(URL, headers=officer("ADMIN")).status_code == 403
    assert api.get(URL, headers=officer("TREASURER", aal="aal1")).status_code == 403


def test_members_and_joined_this_month(api, db_session, treasurer) -> None:
    bare_member(db_session)
    bare_member(db_session)
    left = bare_member(db_session)
    left.status = "inactive"
    old = bare_member(db_session)
    old.joined_at = datetime.now(UTC) - timedelta(days=70)
    db_session.flush()

    card = read(api, treasurer)["members"]

    # Everyone who joined this month counts, even one who has since left; the old member does not.
    assert card == {"active": 3, "joined_this_month": 3}


def test_growth_counts_the_members_joined_by_each_months_end(api, db_session, treasurer) -> None:
    for months_ago in (3, 3, 1, 0):
        member = bare_member(db_session)
        when = datetime.now(LOCAL_ZONE) - timedelta(days=30 * months_ago)
        member.joined_at = when
    db_session.flush()
    today = datetime.now(LOCAL_ZONE).date()
    start = (today - timedelta(days=120)).replace(day=1)

    growth = read(api, treasurer, **{"from": start.isoformat(), "to": today.isoformat()})["growth"]

    counts = [point["members"] for point in growth]
    assert counts == sorted(counts) and counts[-1] == 4
    assert growth[-1]["month"] == f"{today:%Y-%m}"


def test_dues_totals_are_shown_only_for_a_group_of_five_or_more(
    api, db_session, treasurer, officer
) -> None:
    ada = joined(api, db_session, treasurer)
    # One member was charged in the range: a total would show what they owe, so it is left out.
    one = read(api, treasurer)["dues"]
    assert one["collected_cents"] == 5_000
    assert one["charged_cents"] is None and one["pending_cents"] is None
    assert one["percent_collected"] is None and one["hidden_small_group"] is True

    for _ in range(4):
        joined(api, db_session, treasurer)
    body = read(api, treasurer)["dues"]
    assert body["hidden_small_group"] is False
    assert body["collected_cents"] == 25_000
    assert body["charged_cents"] >= 5 * 15_000
    assert body["pending_cents"] == body["charged_cents"] - 25_000
    assert body["percent_collected"] == round(25_000 * 100 / body["charged_cents"])
    assert body["awaiting_approval_cents"] == 0

    # One payment waiting for a second officer would be one person's, so it is not shown either.
    today = datetime.now(LOCAL_ZONE).date().isoformat()
    saved = api.post(
        f"{DUES}/members/{ada.id}/payments",
        headers=treasurer,
        json={"received_on": today, "method": "check", "reference": "1", "superfund_cents": 4_000},
    )
    assert saved.status_code == 201, saved.text
    waiting = read(api, treasurer)["dues"]
    assert waiting["awaiting_approval_cents"] is None and waiting["collected_cents"] == 25_000

    approved = api.post(
        f"{DUES}/payments/{saved.json()['id']}/approve", headers=officer("TREASURER")
    )
    assert approved.status_code == 200
    assert read(api, treasurer)["dues"]["collected_cents"] == 29_000


def test_a_one_day_range_cannot_be_used_to_isolate_one_members_charges(
    api, db_session, treasurer
) -> None:
    joined(api, db_session, treasurer)
    today = datetime.now(LOCAL_ZONE).date().isoformat()

    day = read(api, treasurer, **{"from": today, "to": today})["dues"]

    assert day["charged_cents"] is None and day["pending_cents"] is None
    assert day["percent_collected"] is None and day["hidden_small_group"] is True


def test_a_reversed_payment_is_not_collected(api, db_session, treasurer, officer) -> None:
    ada = joined(api, db_session, treasurer)
    payment = api.get(f"{DUES}/members/{ada.id}", headers=treasurer).json()["payments"][-1]
    reversal = api.post(
        f"{DUES}/payments/{payment['id']}/reverse", headers=treasurer, json={"reason": "Twice"}
    )
    api.post(f"{DUES}/payments/{reversal.json()['id']}/approve", headers=officer("TREASURER"))

    body = read(api, treasurer)
    assert body["dues"]["collected_cents"] == 0
    # The reversed payment is no longer in the feed either.
    assert all(a["kind"] != "dues_payment" for a in body["activities"])


def test_the_dues_range_follows_the_received_date(api, db_session, treasurer) -> None:
    joined(api, db_session, treasurer)
    year = datetime.now(LOCAL_ZONE).year

    last_year = read(api, treasurer, **{"from": f"{year - 1}-01-01", "to": f"{year - 1}-12-31"})

    assert last_year["dues"]["collected_cents"] == 0 and last_year["dues"]["charged_cents"] == 0
    assert last_year["dues"]["hidden_small_group"] is False


def test_attendance_rate_best_meetings_and_events(api, db_session, treasurer) -> None:
    ada, bola, chi = bare_member(db_session), bare_member(db_session), bare_member(db_session)
    meeting(db_session, "March meeting", 20, [(ada, "present"), (bola, "present"), (chi, "absent")])
    meeting(db_session, "April meeting", 10, [(ada, "present"), (bola, "excused")])
    meeting(db_session, "Nobody marked", 5, [])
    db_session.add(
        Meeting(
            title="Called off",
            starts_at=datetime.now(UTC) - timedelta(days=3),
            place="Hall",
            status="cancelled",
            cancel_reason="Rain",
            created_by=uuid.uuid4(),
        )
    )
    db_session.add(
        Event(
            title="Held",
            description="d",
            location="l",
            starts_at=datetime.now(UTC) - timedelta(days=3, hours=2),
            ends_at=datetime.now(UTC) - timedelta(days=3),
            status="published",
        )
    )
    db_session.add(
        Event(
            title="Draft",
            description="d",
            location="l",
            starts_at=datetime.now(UTC) - timedelta(days=4, hours=2),
            ends_at=datetime.now(UTC) - timedelta(days=4),
            status="draft",
        )
    )
    db_session.flush()

    body = read(api, treasurer, **{"from": (date.today() - timedelta(days=60)).isoformat()})

    attendance = body["attendance"]
    assert (attendance["marked"], attendance["present"], attendance["rate_percent"]) == (5, 3, 60)
    assert attendance["meetings"] == 3
    assert [(m["title"], m["present"]) for m in body["best_meetings"]] == [
        ("March meeting", 2),
        ("April meeting", 1),
    ]
    assert body["events_held"] == 1


def test_recent_activities_name_the_member_and_the_amount_paid_but_never_what_is_owed(
    api, db_session, treasurer
) -> None:
    joined(api, db_session, treasurer, first_name="Chinedu", last_name="Okafor")
    ada = bare_member(db_session, first_name="Ada", last_name="Mbah")
    meeting(db_session, "July meeting", 2, [(ada, "present")])
    db_session.flush()

    response = api.get(URL, headers=treasurer)
    activities = response.json()["activities"]

    kinds = {a["kind"] for a in activities}
    assert kinds >= {"dues_payment", "new_member", "attendance"}
    paid = next(a for a in activities if a["kind"] == "dues_payment")
    assert paid["name"] == "Chinedu O." and paid["amount_cents"] == 5_000
    assert next(a for a in activities if a["kind"] == "new_member")["name"] in (
        "Chinedu O.",
        "Ada M.",
    )
    assert next(a for a in activities if a["kind"] == "attendance")["title"] == "July meeting"
    # No balance, no amount owed, no payment history, no full names or emails.
    text = response.text
    for hidden in ("balance", "owed", "email", "Okafor", "Mbah", "phone", "payments"):
        assert hidden not in text
    assert [a["occurred_at"] for a in activities] == sorted(
        (a["occurred_at"] for a in activities), reverse=True
    )


def test_publications_appear_from_the_audit_log_with_their_titles(
    api, db_session, treasurer
) -> None:
    event = Event(
        title="Yam Festival",
        description="d",
        location="l",
        starts_at=datetime.now(UTC) + timedelta(days=9),
        ends_at=datetime.now(UTC) + timedelta(days=9, hours=3),
        status="published",
    )
    db_session.add(event)
    db_session.flush()
    from app.modules.auth.service import record_audit

    record_audit(
        db_session,
        actor_id=None,
        actor_kind="user",
        action="event.publish",
        target_type="event",
        target_id=str(event.id),
        detail=None,
    )
    record_audit(
        db_session,
        actor_id=None,
        actor_kind="user",
        action="event.publish",
        target_type="event",
        target_id="not-an-id",
        detail=None,
    )
    db_session.flush()

    activities = read(api, treasurer)["activities"]

    assert [(a["kind"], a["title"]) for a in activities] == [("event", "Yam Festival")]


def test_there_are_at_most_ten_activities(api, db_session, treasurer) -> None:
    for _ in range(14):
        bare_member(db_session)

    assert len(read(api, treasurer)["activities"]) == 10


@pytest.mark.parametrize(
    "params",
    [
        {"from": "2026-06-01", "to": "2026-01-01"},
        {"from": "1999-01-01"},
        {"from": "2000-01-01", "to": "2012-01-01"},
        {"from": "not-a-date"},
    ],
)
def test_a_bad_range_is_refused(api, treasurer, params) -> None:
    assert api.get(URL, headers=treasurer, params=params).status_code == 422


def test_the_answer_is_never_cached(api, treasurer) -> None:
    response = api.get(URL, headers=treasurer)

    assert response.headers["cache-control"] == "private, no-store"
    assert "Authorization" in response.headers["vary"]


def test_reading_the_dashboard_is_not_audited(api, db_session, treasurer) -> None:
    before = len(db_session.scalars(select(AuditLog)).all())

    read(api, treasurer)

    assert len(db_session.scalars(select(AuditLog)).all()) == before


def test_sponsors_showing_counts_published_sponsors_inside_their_dates(
    api, db_session, treasurer
) -> None:
    from app.modules.sponsors.models import Sponsor

    today = datetime.now(LOCAL_ZONE).date()
    db_session.add_all(
        [
            Sponsor(name="Shown", is_published=True),
            Sponsor(name="Ended", is_published=True, ends_on=today - timedelta(days=3)),
            Sponsor(name="Hidden", is_published=False),
        ]
    )
    db_session.flush()

    assert read(api, treasurer)["sponsors_showing"] == 1


def test_the_service_uses_the_unions_days(db_session: Session) -> None:
    # 3 a.m. UTC on 1 January is still 31 December in St. Louis.
    now = datetime(2027, 1, 1, 3, 0, tzinfo=UTC)

    body = dashboard.build(db_session, None, None, now=now)

    assert body.range.start == date(2026, 1, 1) and body.range.end == date(2026, 12, 31)


def test_the_activity_feed_does_not_follow_the_range_so_it_cannot_become_a_history(
    api, db_session, treasurer
) -> None:
    joined(api, db_session, treasurer, first_name="Chinedu", last_name="Okafor")
    year = datetime.now(LOCAL_ZONE).year

    this_year = read(api, treasurer)["activities"]
    last_year = read(api, treasurer, **{"from": f"{year - 1}-01-01", "to": f"{year - 1}-12-31"})
    one_day = read(api, treasurer, **{"from": "2020-03-01", "to": "2020-03-01"})

    assert this_year == last_year["activities"] == one_day["activities"] and this_year


def test_growth_keeps_the_latest_sixty_months_from_one_count(api, db_session, treasurer) -> None:
    bare_member(db_session)
    today = datetime.now(LOCAL_ZONE).date()

    growth = read(api, treasurer, **{"from": "2018-01-01", "to": today.isoformat()})["growth"]

    assert len(growth) == 60
    assert growth[-1]["month"] == f"{today:%Y-%m}" and growth[-1]["members"] == 1
    assert growth[0]["members"] == 0


def test_a_publication_that_is_no_longer_public_is_left_out_and_each_is_listed_once(
    api, db_session, treasurer
) -> None:
    from app.modules.auth.service import record_audit
    from app.modules.sponsors.models import Sponsor

    live = Event(
        title="Live",
        description="d",
        location="l",
        status="published",
        starts_at=datetime.now(UTC) + timedelta(days=9),
        ends_at=datetime.now(UTC) + timedelta(days=9, hours=2),
    )
    called_off = Event(
        title="Called off",
        description="d",
        location="l",
        status="cancelled",
        starts_at=datetime.now(UTC) + timedelta(days=9),
        ends_at=datetime.now(UTC) + timedelta(days=9, hours=2),
    )
    hidden = Sponsor(name="Hidden now", is_published=False)
    db_session.add_all([live, called_off, hidden])
    db_session.flush()
    for action, kind, target in (
        ("event.publish", "event", live.id),
        ("event.publish", "event", live.id),
        ("event.publish", "event", called_off.id),
        ("sponsor.publish", "sponsor", hidden.id),
    ):
        record_audit(
            db_session,
            actor_id=None,
            actor_kind="user",
            action=action,
            target_type=kind,
            target_id=str(target),
            detail=None,
        )
    db_session.flush()

    activities = read(api, treasurer)["activities"]

    assert [(a["kind"], a["title"]) for a in activities] == [("event", "Live")]


def test_the_dashboard_carries_no_internal_ids(api, db_session, treasurer) -> None:
    ada = bare_member(db_session)
    meeting(db_session, "March meeting", 5, [(ada, "present")])

    body = read(api, treasurer)

    assert set(body["best_meetings"][0]) == {"title", "starts_at", "present"}
    assert str(ada.id) not in str(body)


def test_a_range_far_in_the_future_is_refused_not_an_error(api, treasurer) -> None:
    for params in (
        {"from": "9999-12-31", "to": "9999-12-31"},
        {"from": "2026-01-01", "to": "2100-01-01"},
    ):
        assert api.get(URL, headers=treasurer, params=params).status_code == 422
