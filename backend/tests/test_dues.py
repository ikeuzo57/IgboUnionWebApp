import json
import uuid

import pytest
from auth_support import ISSUER, Signer
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import get_session
from app.main import create_app
from app.modules.auth import service as auth_service
from app.modules.auth.models import AuditLog
from app.modules.auth.tokens import SigningKeys, TokenVerifier
from app.modules.dues import rates, service
from app.modules.dues.models import Obligation, Payment
from app.modules.members.models import Member
from app.modules.new_membership.models import NewMembership

URL = "/api/v1/admin/dues"
APPLICATIONS = "/api/v1/admin/applications"
RECEIVED = "2026-01-02"


def pay(**changes) -> dict:
    return {"received_on": RECEIVED, "method": "cash", "registration_received": True, **changes}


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
def financial_secretary(officer) -> dict[str, str]:
    return officer("TREASURER")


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


def join(api: TestClient, db_session: Session, headers: dict, body=None, **values) -> str:
    """An application approved through the API with the given approval payment: the member's id."""
    row = application(db_session, **values)
    response = api.post(f"{APPLICATIONS}/{row.id}/approve", headers=headers, json=body or pay())
    assert response.status_code == 200, response.text
    return str(db_session.scalar(select(Member.id).where(Member.application_id == row.id)))


def view(api: TestClient, headers: dict, member_id: str) -> dict:
    response = api.get(f"{URL}/members/{member_id}", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


def record(api: TestClient, headers: dict, member_id: str, **changes):
    body = {"received_on": RECEIVED, "method": "check", "reference": "1001", **changes}
    return api.post(f"{URL}/members/{member_id}/payments", headers=headers, json=body)


def approve(api: TestClient, headers: dict, payment_id: str):
    return api.post(f"{URL}/payments/{payment_id}/approve", headers=headers)


def actions(db_session: Session) -> list[str]:
    query = select(AuditLog.action).where(AuditLog.action.startswith("dues."))
    return sorted(db_session.scalars(query))


# --- the rules for money ----------------------------------------------------------------------


def test_a_full_year_adds_up_exactly() -> None:
    assert rates.annual_cents("single") == 10_000
    assert rates.annual_cents("married") == 15_000
    assert rates.dues_for_year("single", 1) == 10_000
    assert rates.dues_for_year("married", 1) == 15_000


def test_a_part_year_is_the_months_from_joining_to_december() -> None:
    assert rates.dues_for_year("single", 9) == 833 * 3 + 837 == 3_336
    assert rates.dues_for_year("married", 9) == 5_000
    assert rates.dues_for_year("single", 12) == 837
    assert rates.dues_for_year("married", 12) == 1_250
    for bad in (0, 13):
        with pytest.raises(ValueError, match="first_month"):
            rates.dues_for_year("single", bad)


# --- approving an application -----------------------------------------------------------------


def test_approval_makes_the_charges_and_takes_the_fifty_at_once(
    api: TestClient, db_session: Session, treasurer
) -> None:
    member_id = join(api, db_session, treasurer, marital_status="married")

    body = view(api, treasurer, member_id)

    assert body["registration"] == {
        "owed_cents": 5000,
        "paid_cents": 5000,
        "pending_cents": 0,
        "balance_cents": 0,
    }
    # Nothing was paid toward the Superfund or dues, so they appear as balances owed.
    assert (body["superfund"]["owed_cents"], body["superfund"]["balance_cents"]) == (10_000, 10_000)
    year = body["dues"]["years"][0]
    assert body["dues"]["balance_cents"] == year["balance_cents"] > 0
    assert body["total_balance_cents"] == 10_000 + year["balance_cents"]
    [payment] = body["payments"]
    assert (payment["status"], payment["at_approval"], payment["total_cents"]) == (
        "approved",
        True,
        5000,
    )


def test_approval_can_also_take_some_superfund_and_dues(
    api: TestClient, db_session: Session, treasurer
) -> None:
    member_id = join(
        api,
        db_session,
        treasurer,
        pay(superfund_cents=4_000, dues_cents=500),
        marital_status="single",
    )

    body = view(api, treasurer, member_id)

    assert (body["superfund"]["paid_cents"], body["superfund"]["balance_cents"]) == (4_000, 6_000)
    assert body["dues"]["paid_cents"] == 500
    [payment] = body["payments"]
    assert payment["total_cents"] == 5000 + 4_000 + 500
    assert {line["charge"]: line["amount_cents"] for line in payment["lines"]} == {
        "registration": 5000,
        "superfund": 4_000,
        "dues": 500,
    }


def test_the_first_year_runs_from_the_month_they_join(
    api: TestClient, db_session: Session, treasurer
) -> None:
    member_id = join(api, db_session, treasurer, marital_status="single")

    member = db_session.get(Member, uuid.UUID(member_id))
    joined = member.joined_at.astimezone(service.LOCAL_ZONE)
    owed = db_session.scalar(
        select(Obligation.amount_cents).where(
            Obligation.member_id == member.id, Obligation.charge == "dues"
        )
    )
    assert owed == rates.dues_for_year("single", joined.month)


def test_a_member_with_no_marital_status_has_no_dues_until_one_is_set(
    api: TestClient, db_session: Session, treasurer
) -> None:
    member_id = join(api, db_session, treasurer, marital_status=None)

    body = view(api, treasurer, member_id)

    assert body["dues"]["years"] == [] and body["dues"]["owed_cents"] == 0


@pytest.mark.parametrize(
    "body",
    [
        {"received_on": RECEIVED, "method": "cash"},
        pay(registration_received=False),
        pay(registration_received="yes"),
        pay(method="gold"),
        pay(superfund_cents=10_001),
        pay(superfund_cents=-1),
        pay(dues_cents=1_000_001),
        pay(reference="line one\nline two"),
        pay(dues_cents="12"),
        pay(received_on="1999-12-31"),
        pay(received_on="2999-01-01"),
        pay(reference="x" * 61),
        pay(extra=1),
    ],
)
def test_a_bad_approval_changes_nothing(
    api: TestClient, db_session: Session, treasurer, body
) -> None:
    row = application(db_session)

    response = api.post(f"{APPLICATIONS}/{row.id}/approve", headers=treasurer, json=body)

    assert response.status_code == 422
    db_session.refresh(row)
    assert row.status == "submitted"
    assert db_session.scalar(select(Member).where(Member.application_id == row.id)) is None


# --- recording and approving payments ---------------------------------------------------------


def test_a_recorded_payment_is_pending_until_another_officer_approves_it(
    api: TestClient, db_session: Session, treasurer, financial_secretary
) -> None:
    member_id = join(api, db_session, treasurer, marital_status="married")
    before = view(api, treasurer, member_id)["dues"]["balance_cents"]

    saved = record(api, treasurer, member_id, superfund_cents=2_000, dues_cents=3_500)
    assert saved.status_code == 201 and saved.json()["status"] == "pending"
    payment_id = saved.json()["id"]

    waiting = view(api, treasurer, member_id)
    assert waiting["superfund"]["pending_cents"] == 2_000
    assert waiting["superfund"]["paid_cents"] == 0
    assert waiting["dues"]["pending_cents"] == 3_500 and waiting["dues"]["balance_cents"] == before

    # The person who entered it cannot approve it.
    assert approve(api, treasurer, payment_id).status_code == 403
    assert view(api, treasurer, member_id)["superfund"]["paid_cents"] == 0

    assert approve(api, financial_secretary, payment_id).status_code == 200
    done = view(api, treasurer, member_id)
    assert (done["superfund"]["paid_cents"], done["superfund"]["balance_cents"]) == (2_000, 8_000)
    assert done["dues"]["paid_cents"] == 3_500
    assert done["dues"]["balance_cents"] == max(before - 3_500, 0)
    # Decided once only.
    assert approve(api, financial_secretary, payment_id).status_code == 409


def test_the_president_approves_only_as_a_flagged_backup(
    api: TestClient, db_session: Session, treasurer, officer
) -> None:
    member_id = join(api, db_session, treasurer)
    payment_id = record(api, treasurer, member_id, superfund_cents=1_000).json()["id"]

    assert approve(api, officer("EXECUTIVE"), payment_id).status_code == 200

    entry = db_session.scalar(select(AuditLog).where(AuditLog.action == "dues.payment.approve"))
    assert entry.detail["backup"] is True


def test_rejecting_keeps_the_record_and_counts_nothing(
    api: TestClient, db_session: Session, treasurer, financial_secretary
) -> None:
    member_id = join(api, db_session, treasurer)
    payment_id = record(api, treasurer, member_id, superfund_cents=1_000).json()["id"]
    reject = f"{URL}/payments/{payment_id}/reject"

    response = api.post(reject, headers=financial_secretary, json={"reason": "Wrong member"})

    assert response.status_code == 200
    body = view(api, treasurer, member_id)
    assert (body["superfund"]["paid_cents"], body["superfund"]["pending_cents"]) == (0, 0)
    rejected = next(p for p in body["payments"] if p["id"] == payment_id)
    assert (rejected["status"], rejected["decision_reason"]) == ("rejected", "Wrong member")
    assert api.post(reject, headers=financial_secretary, json={"reason": "x"}).status_code == 409


def test_registration_and_superfund_cannot_be_paid_beyond_what_is_owed(
    api: TestClient, db_session: Session, treasurer
) -> None:
    member_id = join(api, db_session, treasurer)

    assert record(api, treasurer, member_id, registration_cents=1).status_code == 422
    assert record(api, treasurer, member_id, superfund_cents=10_000).status_code == 201
    # A second payment waiting for approval counts against the cap too.
    assert record(api, treasurer, member_id, superfund_cents=1, reference="2").status_code == 422


def test_dues_beyond_what_is_owed_become_credit_for_later_years(
    api: TestClient, db_session: Session, treasurer, financial_secretary
) -> None:
    member_id = join(api, db_session, treasurer, marital_status="married")
    owed = view(api, treasurer, member_id)["dues"]["owed_cents"]
    payment_id = record(api, treasurer, member_id, dues_cents=owed + 700).json()["id"]
    approve(api, financial_secretary, payment_id)

    body = view(api, treasurer, member_id)

    assert (body["dues"]["balance_cents"], body["dues"]["credit_cents"]) == (0, 700)
    # Dues paid ahead are credit; they do not reduce what is owed on the Superfund.
    assert body["total_balance_cents"] == 10_000


def test_dues_paid_go_to_the_oldest_year_first_and_unpaid_years_carry_forward(
    api: TestClient, db_session: Session, treasurer, financial_secretary
) -> None:
    member_id = join(api, db_session, treasurer, marital_status="single")
    db_session.add(
        Obligation(
            member_id=uuid.UUID(member_id),
            charge="dues",
            year=2025,
            amount_cents=10_000,
            created_by=uuid.uuid4(),
        )
    )
    db_session.flush()
    current = view(api, treasurer, member_id)["dues"]["years"][-1]
    # More than the old year, so the rest goes to the current one.
    extra = min(500, current["owed_cents"])
    payment_id = record(api, treasurer, member_id, dues_cents=10_000 + extra).json()["id"]
    approve(api, financial_secretary, payment_id)

    dues = view(api, treasurer, member_id)["dues"]

    old, new = dues["years"]
    assert (old["year"], old["paid_cents"], old["balance_cents"]) == (2025, 10_000, 0)
    assert (new["paid_cents"], new["balance_cents"]) == (extra, current["owed_cents"] - extra)
    assert dues["carried_forward_cents"] == 0


def test_an_unpaid_earlier_year_is_carried_forward(
    api: TestClient, db_session: Session, treasurer
) -> None:
    member_id = join(api, db_session, treasurer, marital_status="single")
    db_session.add(
        Obligation(
            member_id=uuid.UUID(member_id),
            charge="dues",
            year=2025,
            amount_cents=10_000,
            created_by=uuid.uuid4(),
        )
    )
    db_session.flush()

    dues = view(api, treasurer, member_id)["dues"]

    assert dues["carried_forward_cents"] == 10_000
    assert dues["balance_cents"] == 10_000 + dues["years"][-1]["balance_cents"]


def test_a_possible_duplicate_is_warned_about_and_can_be_confirmed(
    api: TestClient, db_session: Session, treasurer
) -> None:
    member_id = join(api, db_session, treasurer)
    assert record(api, treasurer, member_id, superfund_cents=1_000).status_code == 201

    assert record(api, treasurer, member_id, superfund_cents=1_000).status_code == 409
    again = record(api, treasurer, member_id, superfund_cents=1_000, allow_duplicate=True)
    assert again.status_code == 201
    # A different amount is not a duplicate.
    other = record(
        api, treasurer, member_id, superfund_cents=500, reference="other", received_on="2026-01-03"
    )
    assert other.status_code == 201


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"received_on": RECEIVED, "method": "check"},
        {"received_on": RECEIVED, "method": "check", "dues_cents": 0},
        {"received_on": RECEIVED, "method": "check", "dues_cents": -5},
        {"received_on": RECEIVED, "method": "check", "dues_cents": "5"},
        {"received_on": RECEIVED, "method": "check", "dues_cents": 1.5},
        {"received_on": "2999-01-01", "method": "check", "dues_cents": 100},
        {"received_on": RECEIVED, "method": "btc", "dues_cents": 100},
        {"received_on": RECEIVED, "method": "check", "dues_cents": 100, "extra": 1},
        {"received_on": RECEIVED, "method": "check", "dues_cents": 100, "reference": "a\nb"},
    ],
)
def test_a_bad_payment_is_refused_and_records_nothing(
    api: TestClient, db_session: Session, treasurer, body
) -> None:
    member_id = join(api, db_session, treasurer)
    before = len(view(api, treasurer, member_id)["payments"])

    response = api.post(f"{URL}/members/{member_id}/payments", headers=treasurer, json=body)

    assert response.status_code == 422
    assert len(view(api, treasurer, member_id)["payments"]) == before


# --- corrections ------------------------------------------------------------------------------


def test_a_mistake_is_reversed_with_a_reason_after_a_second_officer_agrees(
    api: TestClient, db_session: Session, treasurer, financial_secretary
) -> None:
    member_id = join(api, db_session, treasurer)
    payment_id = record(api, treasurer, member_id, superfund_cents=3_000).json()["id"]
    approve(api, financial_secretary, payment_id)
    reverse = f"{URL}/payments/{payment_id}/reverse"

    assert api.post(reverse, headers=treasurer, json={"reason": ""}).status_code == 422
    asked = api.post(reverse, headers=treasurer, json={"reason": "Entered for the wrong member"})
    assert asked.status_code == 201
    # Until a second officer agrees, the payment still counts.
    assert view(api, treasurer, member_id)["superfund"]["paid_cents"] == 3_000
    assert api.post(reverse, headers=treasurer, json={"reason": "Again"}).status_code == 409

    reversal_id = asked.json()["id"]
    assert approve(api, treasurer, reversal_id).status_code == 403
    assert approve(api, financial_secretary, reversal_id).status_code == 200

    body = view(api, treasurer, member_id)
    assert (body["superfund"]["paid_cents"], body["superfund"]["balance_cents"]) == (0, 10_000)
    original = next(p for p in body["payments"] if p["id"] == payment_id)
    assert original["reversed"] is True and original["can_reverse"] is False
    # Nothing is deleted: the payment and the reversal are both still there.
    assert {p["kind"] for p in body["payments"]} >= {"payment", "reversal"}
    # And it can be entered again.
    assert (
        record(api, treasurer, member_id, superfund_cents=3_000, reference="redo").status_code
        == 201
    )


def test_a_rejected_reversal_leaves_the_payment_standing_and_can_be_asked_again(
    api: TestClient, db_session: Session, treasurer, financial_secretary
) -> None:
    member_id = join(api, db_session, treasurer)
    payment_id = record(api, treasurer, member_id, superfund_cents=3_000).json()["id"]
    approve(api, financial_secretary, payment_id)
    reverse = f"{URL}/payments/{payment_id}/reverse"
    reversal_id = api.post(reverse, headers=treasurer, json={"reason": "Mistake"}).json()["id"]
    reject = f"{URL}/payments/{reversal_id}/reject"

    api.post(reject, headers=financial_secretary, json={"reason": "No, it was right"})

    assert view(api, treasurer, member_id)["superfund"]["paid_cents"] == 3_000
    assert api.post(reverse, headers=treasurer, json={"reason": "Again"}).status_code == 201


def test_only_an_approved_payment_can_be_reversed(
    api: TestClient, db_session: Session, treasurer
) -> None:
    member_id = join(api, db_session, treasurer)
    pending = record(api, treasurer, member_id, superfund_cents=1_000).json()["id"]

    response = api.post(
        f"{URL}/payments/{pending}/reverse", headers=treasurer, json={"reason": "x"}
    )

    assert response.status_code == 409


def test_the_database_refuses_a_second_live_reversal(
    api: TestClient, db_session: Session, treasurer, financial_secretary
) -> None:
    member_id = join(api, db_session, treasurer)
    payment_id = record(api, treasurer, member_id, superfund_cents=1_000).json()["id"]
    approve(api, financial_secretary, payment_id)
    api.post(f"{URL}/payments/{payment_id}/reverse", headers=treasurer, json={"reason": "x"})

    duplicate = Payment(
        member_id=uuid.UUID(member_id),
        kind="reversal",
        reverses_id=uuid.UUID(payment_id),
        status="pending",
        received_on=service.today(),
        created_by=uuid.uuid4(),
    )
    with pytest.raises(IntegrityError), db_session.begin_nested():
        db_session.add(duplicate)
        db_session.flush()


# --- generating a year ------------------------------------------------------------------------


def test_generating_a_year_adds_only_what_is_missing_and_lists_the_skipped(
    api: TestClient, db_session: Session, treasurer
) -> None:
    single = join(api, db_session, treasurer, marital_status="single")
    married = join(api, db_session, treasurer, marital_status="married")
    unknown = join(api, db_session, treasurer, marital_status=None)
    year = service.today().year + 1

    first = api.post(f"{URL}/generate", headers=treasurer, json={"year": year}).json()

    assert first["year"] == year
    assert first["created"] >= 2
    assert unknown in {item["member_id"] for item in first["skipped_no_marital_status"]}
    for member_id, annual in ((single, 10_000), (married, 15_000)):
        years = {row["year"]: row for row in view(api, treasurer, member_id)["dues"]["years"]}
        assert years[year]["owed_cents"] == annual
    # Running it again adds nothing.
    again = api.post(f"{URL}/generate", headers=treasurer, json={"year": year}).json()
    assert again["created"] == 0
    assert len(view(api, treasurer, single)["dues"]["years"]) == 2


@pytest.mark.parametrize(
    "year", [1999, 2101, "2027", 2027.5, None, service.today().year - 1, service.today().year + 2]
)
def test_a_bad_year_is_refused(api: TestClient, treasurer, year) -> None:
    assert api.post(f"{URL}/generate", headers=treasurer, json={"year": year}).status_code == 422


def test_inactive_members_get_no_new_year(api: TestClient, db_session: Session, treasurer) -> None:
    member_id = join(api, db_session, treasurer, marital_status="single")
    db_session.get(Member, uuid.UUID(member_id)).status = "inactive"
    db_session.flush()
    year = service.today().year + 1

    api.post(f"{URL}/generate", headers=treasurer, json={"year": year})

    years = {row["year"] for row in view(api, treasurer, member_id)["dues"]["years"]}
    assert year not in years


# --- lists and approvals queue ----------------------------------------------------------------


def test_the_member_list_shows_balances_and_filters_those_who_owe(
    api: TestClient, db_session: Session, treasurer, financial_secretary
) -> None:
    owes = join(api, db_session, treasurer, marital_status="married", last_name="Owes")
    paid = join(api, db_session, treasurer, marital_status="married", last_name="Paidup")
    owed = view(api, treasurer, paid)["dues"]["owed_cents"]
    payment_id = record(api, treasurer, paid, superfund_cents=10_000, dues_cents=owed).json()["id"]
    approve(api, financial_secretary, payment_id)

    everyone = api.get(f"{URL}/members", headers=treasurer, params={"limit": 50}).json()["items"]
    owing_params = {"owing": "true", "limit": 50}
    owing = api.get(f"{URL}/members", headers=treasurer, params=owing_params).json()["items"]

    assert {owes, paid} <= {row["id"] for row in everyone}
    assert owes in {row["id"] for row in owing} and paid not in {row["id"] for row in owing}
    row = next(r for r in everyone if r["id"] == paid)
    assert (
        row["superfund_balance_cents"],
        row["dues_balance_cents"],
        row["total_balance_cents"],
    ) == (0, 0, 0)
    found = api.get(f"{URL}/members", headers=treasurer, params={"q": "paidup"}).json()["items"]
    assert [r["id"] for r in found] == [paid]
    assert api.get(f"{URL}/members", headers=treasurer, params={"q": "%"}).json()["items"] == []
    for params in (
        {"limit": 51},
        {"limit": 0},
        {"offset": -1},
        {"offset": 10_001},
        {"q": "x" * 101},
    ):
        assert api.get(f"{URL}/members", headers=treasurer, params=params).status_code == 422


def test_the_approvals_queue_lists_what_waits_for_a_second_officer(
    api: TestClient, db_session: Session, treasurer, financial_secretary
) -> None:
    member_id = join(api, db_session, treasurer, first_name="Queue", last_name="Member")
    payment_id = record(api, treasurer, member_id, superfund_cents=1_500).json()["id"]

    mine = api.get(f"{URL}/approvals", headers=treasurer).json()["items"]
    theirs = api.get(f"{URL}/approvals", headers=financial_secretary).json()["items"]

    ours = next(i for i in mine if i["id"] == payment_id)
    assert (ours["entered_by_me"], ours["can_decide"], ours["total_cents"]) == (True, False, 1_500)
    assert next(i for i in theirs if i["id"] == payment_id)["can_decide"] is True
    approve(api, financial_secretary, payment_id)
    after = api.get(f"{URL}/approvals", headers=treasurer).json()["items"]
    assert payment_id not in {i["id"] for i in after}


# --- who may do what --------------------------------------------------------------------------


@pytest.mark.parametrize(
    "roles", [(), ("MEMBER",), ("SECRETARY",), ("CONTENT_MANAGER",), ("SUPER_ADMIN",)]
)
def test_nobody_else_can_see_or_change_dues(
    api: TestClient, db_session: Session, treasurer, officer, roles
) -> None:
    member_id = join(api, db_session, treasurer)
    payment_id = record(api, treasurer, member_id, superfund_cents=1_000).json()["id"]
    reason = {"reason": "x"}
    payment = f"{URL}/payments/{payment_id}"

    for headers, code in ((officer(*roles), 403), ({}, 401)):
        assert api.get(f"{URL}/members", headers=headers).status_code == code
        assert api.get(f"{URL}/members/{member_id}", headers=headers).status_code == code
        assert api.get(f"{URL}/approvals", headers=headers).status_code == code
        assert record(api, headers, member_id, superfund_cents=1_000).status_code == code
        assert approve(api, headers, payment_id).status_code == code
        assert api.post(f"{payment}/reject", headers=headers, json=reason).status_code == code
        assert api.post(f"{payment}/reverse", headers=headers, json=reason).status_code == code
        assert api.post(f"{URL}/generate", headers=headers, json={"year": 2030}).status_code == code
    assert len(view(api, treasurer, member_id)["payments"]) == 2


def test_the_president_reads_but_cannot_enter_reverse_or_generate(
    api: TestClient, db_session: Session, treasurer, officer
) -> None:
    member_id = join(api, db_session, treasurer)
    payment_id = record(api, treasurer, member_id, superfund_cents=1_000).json()["id"]
    president = officer("EXECUTIVE")
    reverse = f"{URL}/payments/{payment_id}/reverse"

    assert api.get(f"{URL}/members", headers=president).status_code == 200
    assert view(api, president, member_id)["can_record"] is False
    assert record(api, president, member_id, superfund_cents=500, reference="p").status_code == 403
    assert api.post(reverse, headers=president, json={"reason": "x"}).status_code == 403
    assert api.post(f"{URL}/generate", headers=president, json={"year": 2030}).status_code == 403


def test_officers_need_the_second_factor(
    api: TestClient, db_session: Session, treasurer, officer
) -> None:
    member_id = join(api, db_session, treasurer)
    weak = officer("TREASURER", aal="aal1")

    assert api.get(f"{URL}/members", headers=weak).status_code == 403
    assert record(api, weak, member_id, superfund_cents=100).status_code == 403
    assert approve(api, weak, str(uuid.uuid4())).status_code == 403


def test_unknown_members_and_payments_are_not_found(api: TestClient, treasurer) -> None:
    missing = uuid.uuid4()

    assert api.get(f"{URL}/members/{missing}", headers=treasurer).status_code == 404
    assert record(api, treasurer, str(missing), superfund_cents=100).status_code == 404
    assert approve(api, treasurer, str(missing)).status_code == 404
    reverse = f"{URL}/payments/{missing}/reverse"
    assert api.post(reverse, headers=treasurer, json={"reason": "x"}).status_code == 404


# --- audit and caching ------------------------------------------------------------------------


def test_audit_entries_hold_no_names_amounts_references_or_reasons(
    api: TestClient, db_session: Session, treasurer, financial_secretary
) -> None:
    member_id = join(api, db_session, treasurer, first_name="Zed Unique", marital_status="single")
    payment_id = record(
        api, treasurer, member_id, superfund_cents=1_234, reference="REF-SECRET"
    ).json()["id"]
    approve(api, financial_secretary, payment_id)
    reverse = f"{URL}/payments/{payment_id}/reverse"
    api.post(reverse, headers=treasurer, json={"reason": "REASON-SECRET"})
    api.get(f"{URL}/members", headers=treasurer, params={"q": "Zed Unique"})
    api.get(f"{URL}/members/{member_id}", headers=treasurer)
    api.post(f"{URL}/generate", headers=treasurer, json={"year": service.today().year + 1})

    entries = db_session.scalars(select(AuditLog).where(AuditLog.action.startswith("dues.")))
    written = json.dumps([[e.action, e.target_type, e.target_id, e.detail] for e in entries])
    for word in ("Zed", "1234", "12.34", "REF-SECRET", "REASON-SECRET", "single", "cash", "check"):
        assert word not in written
    assert {
        "dues.payment.record",
        "dues.payment.approve",
        "dues.payment.reverse",
        "dues.list",
        "dues.read",
        "dues.generate",
    } <= set(actions(db_session))


def test_dues_answers_are_never_cached(api: TestClient, db_session: Session, treasurer) -> None:
    member_id = join(api, db_session, treasurer)

    for path in (f"{URL}/members", f"{URL}/members/{member_id}", f"{URL}/approvals"):
        response = api.get(path, headers=treasurer)
        assert response.headers["cache-control"] == "private, no-store"


def test_nothing_in_the_api_edits_or_deletes_a_record(
    api: TestClient, db_session: Session, treasurer
) -> None:
    member_id = join(api, db_session, treasurer)
    payment_id = record(api, treasurer, member_id, superfund_cents=100).json()["id"]
    paths = (
        f"{URL}/payments/{payment_id}",
        f"{URL}/members/{member_id}",
        f"{URL}/members/{member_id}/payments",
    )

    for method in ("put", "patch", "delete"):
        for path in paths:
            assert getattr(api, method)(path, headers=treasurer).status_code in (404, 405)


# --- review fixes ------------------------------------------------------------------------------


def test_dues_paid_at_approval_are_not_capped_and_the_rest_is_credit(
    api: TestClient, db_session: Session, treasurer
) -> None:
    """Members pay once or in round batches: nothing limits the dues taken at approval, and what
    is more than this year's dues is credit for the years after."""
    row = application(db_session, marital_status="single")

    saved = api.post(
        f"{APPLICATIONS}/{row.id}/approve", headers=treasurer, json=pay(dues_cents=30_000)
    )

    assert saved.status_code == 200, saved.text
    member = db_session.scalar(select(Member).where(Member.application_id == row.id))
    dues = view(api, treasurer, str(member.id))["dues"]
    assert dues["paid_cents"] == 30_000
    assert dues["balance_cents"] == 0
    assert dues["credit_cents"] == 30_000 - dues["owed_cents"] > 0


def test_a_member_with_no_marital_status_can_pay_dues_at_approval_as_credit(
    api: TestClient, db_session: Session, treasurer
) -> None:
    row = application(db_session, marital_status=None)

    response = api.post(
        f"{APPLICATIONS}/{row.id}/approve", headers=treasurer, json=pay(dues_cents=5_000)
    )

    assert response.status_code == 200, response.text
    member = db_session.scalar(select(Member).where(Member.application_id == row.id))
    dues = view(api, treasurer, str(member.id))["dues"]
    assert (dues["owed_cents"], dues["paid_cents"], dues["credit_cents"]) == (0, 5_000, 5_000)


def test_the_superfund_at_approval_is_still_capped_at_its_fixed_sum(
    api: TestClient, db_session: Session, treasurer
) -> None:
    row = application(db_session)

    over = api.post(
        f"{APPLICATIONS}/{row.id}/approve", headers=treasurer, json=pay(superfund_cents=10_001)
    )

    assert over.status_code == 422
    db_session.refresh(row)
    assert row.status == "submitted"


def test_the_backup_who_approves_an_application_is_flagged_on_the_payment(
    api: TestClient, db_session: Session, officer
) -> None:
    join(api, db_session, officer("EXECUTIVE"))

    entry = db_session.scalar(select(AuditLog).where(AuditLog.action == "dues.payment.record"))
    assert entry.detail["at_approval"] is True and entry.detail["backup"] is True


def test_rejecting_a_reversal_keeps_why_it_was_asked_for(
    api: TestClient, db_session: Session, treasurer, financial_secretary
) -> None:
    member_id = join(api, db_session, treasurer)
    payment_id = record(api, treasurer, member_id, superfund_cents=1_000).json()["id"]
    approve(api, financial_secretary, payment_id)
    reversal_id = api.post(
        f"{URL}/payments/{payment_id}/reverse", headers=treasurer, json={"reason": "Entered twice"}
    ).json()["id"]

    api.post(
        f"{URL}/payments/{reversal_id}/reject",
        headers=financial_secretary,
        json={"reason": "It was right"},
    )

    reversal = next(
        p for p in view(api, treasurer, member_id)["payments"] if p["id"] == reversal_id
    )
    assert (reversal["reason"], reversal["decision_reason"]) == ("Entered twice", "It was right")


def test_a_cap_is_checked_again_when_a_payment_is_approved(
    api: TestClient, db_session: Session, treasurer, financial_secretary
) -> None:
    member_id = join(api, db_session, treasurer)
    first = record(api, treasurer, member_id, superfund_cents=10_000).json()["id"]
    # A second Superfund entry that slipped past the entry-time check (as two saves at once could).
    sneaked = Payment(
        member_id=uuid.UUID(member_id),
        kind="payment",
        status="pending",
        received_on=service.today(),
        method="cash",
        created_by=uuid.uuid4(),
    )
    from app.modules.dues import repository

    repository.add_payment(db_session, sneaked, {"superfund": 6_000})

    assert approve(api, financial_secretary, first).status_code == 200
    assert approve(api, financial_secretary, str(sneaked.id)).status_code == 409
    assert view(api, treasurer, member_id)["superfund"]["paid_cents"] == 10_000


def test_the_owing_filter_looks_at_each_charge_on_its_own(
    api: TestClient, db_session: Session, treasurer, financial_secretary
) -> None:
    member_id = join(api, db_session, treasurer, marital_status="single", last_name="Aheadwithdues")
    owed = view(api, treasurer, member_id)["dues"]["owed_cents"]
    payment_id = record(api, treasurer, member_id, dues_cents=owed + 5_000).json()["id"]
    approve(api, financial_secretary, payment_id)

    owing = api.get(f"{URL}/members", headers=treasurer, params={"owing": "true", "limit": 50})

    row = next(r for r in owing.json()["items"] if r["id"] == member_id)
    # The Superfund is still owed, and the dues credit does not hide it.
    assert (row["superfund_balance_cents"], row["dues_balance_cents"]) == (10_000, 0)
    assert (row["credit_cents"], row["total_balance_cents"]) == (5_000, 10_000)


def test_the_audit_says_when_a_duplicate_warning_was_overridden(
    api: TestClient, db_session: Session, treasurer
) -> None:
    member_id = join(api, db_session, treasurer)
    record(api, treasurer, member_id, superfund_cents=1_000)
    record(api, treasurer, member_id, superfund_cents=1_000, allow_duplicate=True)

    entries = db_session.scalars(select(AuditLog).where(AuditLog.action == "dues.payment.record"))
    flagged = [e for e in entries if e.detail.get("duplicate_override")]
    assert len(flagged) == 1


# --- the database keeps the history itself ------------------------------------------------------


def _first_row(db_session: Session, table: str) -> str:
    return str(db_session.scalar(text(f"select id from app.{table} limit 1")))  # noqa: S608


@pytest.mark.parametrize(
    ("table", "statement"),
    [
        ("dues_obligations", "update app.dues_obligations set amount_cents = 1"),
        ("dues_obligations", "delete from app.dues_obligations"),
        ("dues_payment_lines", "update app.dues_payment_lines set amount_cents = 1"),
        ("dues_payment_lines", "delete from app.dues_payment_lines"),
        ("dues_payments", "delete from app.dues_payments"),
        ("dues_payments", "update app.dues_payments set received_on = '2020-01-01'"),
        ("dues_payments", "update app.dues_payments set created_by = gen_random_uuid()"),
    ],
)
def test_the_database_refuses_to_change_or_delete_dues_history(
    api: TestClient, db_session: Session, treasurer, table: str, statement: str
) -> None:
    join(api, db_session, treasurer)

    with pytest.raises(DBAPIError, match="never changed or deleted"), db_session.begin_nested():
        db_session.execute(text(statement))


def test_a_pending_payment_can_be_decided_once_and_no_more(
    api: TestClient, db_session: Session, treasurer, financial_secretary
) -> None:
    member_id = join(api, db_session, treasurer)
    payment_id = record(api, treasurer, member_id, superfund_cents=1_000).json()["id"]
    approve(api, financial_secretary, payment_id)

    # Already decided: even the decision itself cannot be turned around in the database.
    with pytest.raises(DBAPIError, match="never changed or deleted"), db_session.begin_nested():
        db_session.execute(
            text("update app.dues_payments set status = 'rejected' where id = :id"),
            {"id": payment_id},
        )


def test_the_database_will_not_let_the_enterer_approve_their_own_payment(
    api: TestClient, db_session: Session, treasurer
) -> None:
    member_id = join(api, db_session, treasurer)
    pending = Payment(
        member_id=uuid.UUID(member_id),
        kind="payment",
        status="pending",
        received_on=service.today(),
        method="cash",
        created_by=uuid.uuid4(),
    )
    db_session.add(pending)
    db_session.flush()

    with pytest.raises(IntegrityError, match="approver_not_creator"), db_session.begin_nested():
        db_session.execute(
            text(
                "update app.dues_payments set status = 'approved', decided_by = created_by"
                " where id = :id"
            ),
            {"id": str(pending.id)},
        )
