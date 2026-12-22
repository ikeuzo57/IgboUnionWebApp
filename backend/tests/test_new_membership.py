import logging
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.modules.new_membership import repository, service
from app.modules.new_membership.models import NewMembership

URL = "/api/v1/new_membership"
RECEIVED = {"status": "received"}


def valid(**changes: object) -> dict[str, object]:
    return {
        "first_name": "Ada",
        "last_name": "Obi",
        "email": "ada@example.org",
        "phone": "+1 (314) 555-0142",
        "marital_status": "single",
        "birth_month": 5,
        "birth_day": 17,
        "confirmed_adult": True,
        "heard_about": "member",
        "privacy_notice_accepted": True,
        **changes,
    }


def stored(session: Session) -> list[NewMembership]:
    return list(session.scalars(select(NewMembership).order_by(NewMembership.created_at)))


def test_stores_a_valid_application_trimmed_with_email_lowercased(
    api: TestClient, db_session: Session
) -> None:
    response = api.post(
        URL,
        json=valid(
            first_name="  Ada ",
            email=" Ada@Example.ORG ",
            heard_about="other",
            heard_about_note=" a neighbour ",
        ),
    )

    assert response.status_code == 202
    assert response.json() == RECEIVED
    [row] = stored(db_session)
    assert (row.first_name, row.last_name, row.email) == ("Ada", "Obi", "ada@example.org")
    assert (row.marital_status, row.birth_month, row.birth_day) == ("single", 5, 17)
    assert abs(row.adult_confirmed_at - datetime.now(UTC)) < timedelta(minutes=1)
    assert (row.heard_about, row.heard_about_note) == ("other", "a neighbour")
    assert row.status == "submitted"
    assert row.privacy_notice_version == service.PRIVACY_NOTICE_VERSION
    assert abs(row.privacy_notice_accepted_at - datetime.now(UTC)) < timedelta(minutes=1)


def test_the_note_is_empty_when_not_given(api: TestClient, db_session: Session) -> None:
    api.post(URL, json=valid())

    assert stored(db_session)[0].heard_about_note is None


@pytest.mark.parametrize(
    "changes",
    [
        {"first_name": ""},
        {"first_name": "   "},
        {"last_name": ""},
        {"first_name": "A" * 101},
        {"first_name": "Ada\nObi"},
        {"first_name": "Ada\u202eObi"},
        {"last_name": "Obi\u200b"},
        {"heard_about": "other", "heard_about_note": "hi\u2066there"},
        {"last_name": "Obi\x00"},
        {"email": "not-an-email"},
        {"email": "a@b"},
        {"email": "a" * 250 + "@example.org"},
        {"email": "İ" * 240 + "@example.org"},
        {"phone": "12345"},
        {"phone": "abc-defg-hij"},
        {"phone": "1" * 26},
        {"phone": "1234567890123456"},
        {"marital_status": "divorced"},
        {"marital_status": ""},
        {"marital_status": None},
        {"birth_month": 0},
        {"birth_month": 13},
        {"birth_month": "May"},
        {"birth_day": 0},
        {"birth_day": 32},
        {"birth_month": 4, "birth_day": 31},
        {"birth_month": 2, "birth_day": 30},
        {"confirmed_adult": False},
        {"confirmed_adult": "yes please"},
        {"confirmed_adult": "true"},
        {"confirmed_adult": 1},
        {"confirmed_adult": "on"},
        {"privacy_notice_accepted": "true"},
        {"privacy_notice_accepted": 1},
        {"birth_month": "2"},
        {"birth_month": True},
        {"birth_month": 2.0},
        {"birth_day": "09"},
        {"date_of_birth": "1990-05-17"},
        {"birth_year": 1990},
        {"heard_about": "billboard"},
        {"heard_about": ""},
        {"heard_about": "member", "heard_about_note": "a note"},
        {"heard_about": "other", "heard_about_note": "x" * 201},
        {"privacy_notice_accepted": False},
        {"privacy_notice_accepted": "yes please"},
        {"unexpected": "field"},
        {"address": "1 Main Street"},
    ],
)
def test_refuses_invalid_applications_without_storing_anything(
    api: TestClient, db_session: Session, changes: dict[str, object]
) -> None:
    response = api.post(URL, json=valid(**changes))

    assert response.status_code == 422
    assert stored(db_session) == []


def test_refuses_missing_fields(api: TestClient, db_session: Session) -> None:
    for field in (
        "first_name",
        "last_name",
        "email",
        "phone",
        "marital_status",
        "birth_month",
        "birth_day",
        "confirmed_adult",
        "heard_about",
    ):
        body = valid()
        del body[field]
        assert api.post(URL, json=body).status_code == 422
    body = valid()
    del body["privacy_notice_accepted"]
    assert api.post(URL, json=body).status_code == 422
    assert stored(db_session) == []


@pytest.mark.parametrize(("month", "day"), [(2, 29), (1, 31), (4, 30), (12, 31), (2, 1)])
def test_real_birthdays_are_accepted_including_29_february(
    api: TestClient, db_session: Session, month: int, day: int
) -> None:
    response = api.post(URL, json=valid(birth_month=month, birth_day=day))

    assert response.status_code == 202
    [row] = stored(db_session)
    assert (row.birth_month, row.birth_day) == (month, day)


@pytest.mark.parametrize(("month", "marital"), [(6, "single"), (7, "married")])
def test_both_marital_statuses_are_stored(
    api: TestClient, db_session: Session, month: int, marital: str
) -> None:
    api.post(URL, json=valid(birth_month=month, marital_status=marital))

    [row] = stored(db_session)
    assert row.marital_status == marital


def test_an_impossible_day_names_the_day_field(api: TestClient) -> None:
    response = api.post(URL, json=valid(birth_month=4, birth_day=31))

    [error] = response.json()["detail"]
    assert error["loc"] == ["body", "birth_day"]
    assert "31" not in response.text


def test_the_adult_confirmation_message_names_the_field(api: TestClient) -> None:
    response = api.post(URL, json=valid(confirmed_adult=False))

    [error] = response.json()["detail"]
    assert error["loc"] == ["body", "confirmed_adult"]
    assert "18 years or older" in error["msg"]


def test_no_year_of_birth_is_stored(db_session: Session) -> None:
    columns = {column.name for column in NewMembership.__table__.columns}

    assert "date_of_birth" not in columns
    assert not any("year" in name for name in columns)


def test_a_filled_trap_field_stores_nothing_but_looks_successful(
    api: TestClient, db_session: Session
) -> None:
    response = api.post(URL, json=valid(hp_check="http://spam.example"))

    assert response.status_code == 202
    assert response.json() == RECEIVED
    assert stored(db_session) == []


def test_a_second_application_from_the_same_address_is_silently_dropped(
    api: TestClient, db_session: Session
) -> None:
    first = api.post(URL, json=valid())
    second = api.post(URL, json=valid(first_name="Other", email="ADA@example.org"))

    assert first.status_code == second.status_code == 202
    assert first.json() == second.json() == RECEIVED
    [row] = stored(db_session)
    assert row.first_name == "Ada"


@pytest.mark.parametrize("closed", ["rejected", "withdrawn"])
def test_an_address_may_apply_again_after_a_rejection_or_withdrawal(
    api: TestClient, db_session: Session, closed: str
) -> None:
    api.post(URL, json=valid())
    db_session.execute(text("update app.new_membership set status = :status"), {"status": closed})

    api.post(URL, json=valid(first_name="Again"))

    assert [row.first_name for row in stored(db_session)] == ["Ada", "Again"]


@pytest.mark.parametrize("open_status", ["in_review", "needs_info", "approved"])
def test_an_address_with_an_open_or_approved_application_cannot_apply(
    api: TestClient, db_session: Session, open_status: str
) -> None:
    api.post(URL, json=valid())
    db_session.execute(
        text("update app.new_membership set status = :status"), {"status": open_status}
    )

    response = api.post(URL, json=valid(first_name="Again"))

    assert response.status_code == 202
    assert len(stored(db_session)) == 1


def test_the_database_enforces_one_open_application_per_address(
    api: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    api.post(URL, json=valid())
    # Pretend the check was fooled by a simultaneous request: the index must still hold.
    monkeypatch.setattr(repository, "has_open_membership", lambda *_: False)

    response = api.post(URL, json=valid(first_name="Racer"))

    assert response.status_code == 202
    assert [row.first_name for row in stored(db_session)] == ["Ada"]


def test_the_per_address_limit_counts_earlier_applications_in_the_hour(
    api: TestClient, db_session: Session
) -> None:
    for number in range(service.PER_EMAIL_PER_HOUR):
        api.post(URL, json=valid(first_name=f"Try{number}"))
        db_session.execute(text("update app.new_membership set status = 'rejected'"))

    response = api.post(URL, json=valid(first_name="TooMany"))

    assert response.status_code == 202
    assert "TooMany" not in [row.first_name for row in stored(db_session)]


def test_the_per_address_limit_ignores_older_applications(
    api: TestClient, db_session: Session
) -> None:
    for number in range(service.PER_EMAIL_PER_HOUR):
        api.post(URL, json=valid(first_name=f"Old{number}"))
        db_session.execute(
            text(
                "update app.new_membership set status = 'rejected',"
                " created_at = now() - interval '2 hours'"
            )
        )

    api.post(URL, json=valid(first_name="Fresh"))

    assert "Fresh" in [row.first_name for row in stored(db_session)]


def test_an_overall_hourly_cap_answers_429(api: TestClient, db_session: Session) -> None:
    for number in range(service.OVERALL_PER_HOUR):
        assert api.post(URL, json=valid(email=f"person{number}@example.org")).status_code == 202

    response = api.post(URL, json=valid(email="one-more@example.org"))

    assert response.status_code == 429
    assert len(stored(db_session)) == service.OVERALL_PER_HOUR


def test_oversized_bodies_are_refused_before_they_are_read(
    api: TestClient, db_session: Session
) -> None:
    response = api.post(URL, content=b"x" * 50_000, headers={"content-type": "application/json"})

    assert response.status_code == 413
    assert stored(db_session) == []


def test_body_without_a_declared_length_is_refused(api: TestClient) -> None:
    def chunks():
        yield b'{"first_name": "Ada"}'

    response = api.post(URL, content=chunks(), headers={"content-type": "application/json"})

    assert response.status_code == 413


def test_personal_data_is_not_logged(api: TestClient, caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG)

    api.post(URL, json=valid(first_name="Zed Unique", phone="+1 314 555 0199"))
    api.post(URL, json=valid(first_name="Zed Unique", email="bad"))
    api.post(URL, json=valid(first_name="Zed Unique"))  # a repeat
    api.post(URL, json=valid(first_name="Zed Unique", birth_month=2, birth_day=30))
    api.post(
        URL,
        json=valid(
            first_name="Zed Unique",
            email="m@example.org",
            marital_status="married",
            birth_month=11,
            birth_day=23,
        ),
    )

    for word in ("Zed Unique", "ada@example.org", "555 0199", "married", "birthday"):
        assert word not in caplog.text


def test_dropped_applications_are_counted_in_the_log_without_personal_data(
    api: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO)

    api.post(URL, json=valid(email="trap@example.org", hp_check="x"))
    api.post(URL, json=valid(email="dup@example.org"))
    api.post(URL, json=valid(email="dup@example.org"))

    assert "trap field filled" in caplog.text
    assert "address already has one" in caplog.text
    assert "trap@example.org" not in caplog.text
    assert "dup@example.org" not in caplog.text


def test_nothing_in_the_public_api_returns_stored_applications(
    api: TestClient,
) -> None:
    api.post(URL, json=valid())

    assert api.get(URL).status_code == 405
    assert api.get("/api/v1/openapi.json").json()["paths"][URL].keys() == {"post"}


def test_the_table_lives_in_the_app_schema(db_session: Session) -> None:
    schemas = db_session.scalars(
        text("select table_schema from information_schema.tables where table_name='new_membership'")
    ).all()

    assert schemas == ["app"]


def test_the_throttle_lock_can_be_taken_inside_a_transaction(db_session: Session) -> None:
    repository.lock_throttle(db_session)
    repository.lock_throttle(db_session)  # re-entrant for the same transaction

    assert db_session.scalar(text("select 1")) == 1


def test_letters_from_other_scripts_and_marks_are_accepted(
    api: TestClient, db_session: Session
) -> None:
    response = api.post(URL, json=valid(first_name="Chídiebere", last_name="Ọkọye-Nwọsu"))

    assert response.status_code == 202
    assert stored(db_session)[0].first_name == "Chídiebere"


def test_composed_and_decomposed_forms_of_one_address_count_as_the_same(
    api: TestClient, db_session: Session
) -> None:
    api.post(URL, json=valid(email="jos\u00e9@example.org"))
    api.post(URL, json=valid(email="jose\u0301@example.org", first_name="Again"))

    assert [row.first_name for row in stored(db_session)] == ["Ada"]


def test_the_privacy_notice_version_comes_from_the_server_not_the_applicant(
    api: TestClient, db_session: Session
) -> None:
    response = api.post(URL, json=valid(privacy_notice_version="forged"))

    assert response.status_code == 422
    assert stored(db_session) == []
