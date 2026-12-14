import logging
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.modules.contact import service
from app.modules.contact.models import ContactMessage

URL = "/api/v1/contact"
RECEIVED = {"status": "received"}


def valid(**changes: str) -> dict[str, str]:
    return {
        "name": "Ada Obi",
        "email": "ada@example.org",
        "subject": "Hello",
        "message": "I would like to know more.",
        **changes,
    }


def stored(session: Session) -> list[ContactMessage]:
    return list(session.scalars(select(ContactMessage).order_by(ContactMessage.created_at)))


def test_stores_a_valid_message_trimmed_with_email_lowercased(
    api: TestClient, db_session: Session
) -> None:
    response = api.post(URL, json=valid(name="  Ada Obi ", email=" Ada@Example.ORG "))

    assert response.status_code == 202
    assert response.json() == RECEIVED
    [row] = stored(db_session)
    assert (row.name, row.email, row.status) == ("Ada Obi", "ada@example.org", "new")


def test_message_markup_is_stored_as_text(api: TestClient, db_session: Session) -> None:
    body = '<script>alert(1)</script> & "quotes"'

    api.post(URL, json=valid(message=body))

    assert stored(db_session)[0].message == body


@pytest.mark.parametrize(
    "changes",
    [
        {"name": ""},
        {"name": "   "},
        {"email": "not-an-email"},
        {"email": "a@b"},
        {"email": "a b@example.org"},
        {"email": "<a>@example.org"},
        {"subject": ""},
        {"message": ""},
        {"name": "x" * 101},
        {"email": "a" * 250 + "@x.org"},
        {"subject": "x" * 151},
        {"message": "x" * 5001},
        {"subject": "line one\nline two"},
        {"name": "bad\x00name"},
        {"message": "bell\x07"},
        {"hp_check": "x" * 201},
        {"email": "\u0130" * 240 + "@x.org"},
    ],
)
def test_invalid_input_is_refused_and_nothing_is_stored(
    api: TestClient, db_session: Session, changes: dict[str, str]
) -> None:
    assert api.post(URL, json=valid(**changes)).status_code == 422
    assert stored(db_session) == []


def test_unknown_and_missing_fields_are_refused(api: TestClient, db_session: Session) -> None:
    assert api.post(URL, json={**valid(), "admin": "yes"}).status_code == 422
    assert api.post(URL, json={"name": "Ada"}).status_code == 422
    assert stored(db_session) == []


def test_a_message_may_have_several_lines(api: TestClient, db_session: Session) -> None:
    assert api.post(URL, json=valid(message="line one\n\nline two")).status_code == 202
    assert stored(db_session)[0].message == "line one\n\nline two"


def test_a_filled_honeypot_looks_like_success_but_stores_nothing(
    api: TestClient, db_session: Session
) -> None:
    response = api.post(URL, json=valid(hp_check="http://spam.example"))

    assert (response.status_code, response.json()) == (202, RECEIVED)
    assert stored(db_session) == []


def test_fourth_message_in_an_hour_from_one_email_is_dropped_silently(
    api: TestClient, db_session: Session
) -> None:
    for _ in range(service.PER_EMAIL_PER_HOUR):
        assert api.post(URL, json=valid()).json() == RECEIVED
    fourth = api.post(URL, json=valid(email="ADA@example.org"))

    assert (fourth.status_code, fourth.json()) == (202, RECEIVED)
    assert len(stored(db_session)) == service.PER_EMAIL_PER_HOUR
    # Another address is not affected.
    assert api.post(URL, json=valid(email="other@example.org")).status_code == 202
    assert len(stored(db_session)) == service.PER_EMAIL_PER_HOUR + 1


def test_old_messages_do_not_count_towards_the_limit(api: TestClient, db_session: Session) -> None:
    long_ago = datetime.now(UTC) - timedelta(hours=2)
    db_session.add_all(
        ContactMessage(
            name="n", email="ada@example.org", subject="s", message="m", created_at=long_ago
        )
        for _ in range(service.PER_EMAIL_PER_HOUR)
    )
    db_session.commit()

    assert api.post(URL, json=valid()).status_code == 202
    assert len(stored(db_session)) == service.PER_EMAIL_PER_HOUR + 1


def test_overall_hourly_cap_returns_429_without_naming_anyone(
    api: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(service, "OVERALL_PER_HOUR", 2)
    for number in range(2):
        assert api.post(URL, json=valid(email=f"p{number}@example.org")).status_code == 202

    response = api.post(URL, json=valid(email="new@example.org"))

    assert response.status_code == 429
    assert "new@example.org" not in response.text
    assert len(stored(db_session)) == 2


def test_oversized_body_is_refused_before_it_is_read(api: TestClient, db_session: Session) -> None:
    response = api.post(URL, content=b"x" * 50_000, headers={"content-type": "application/json"})

    assert response.status_code == 413
    assert stored(db_session) == []


def test_body_without_a_declared_length_is_refused(api: TestClient) -> None:
    def chunks():
        yield b'{"name": "Ada"}'

    response = api.post(URL, content=chunks(), headers={"content-type": "application/json"})

    assert response.status_code == 413


def test_personal_data_is_not_logged(api: TestClient, caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG)

    api.post(URL, json=valid(name="Zed Unique", message="secret-words-here"))
    api.post(URL, json=valid(name="Zed Unique", email="bad"))

    for word in ("Zed Unique", "secret-words-here", "ada@example.org"):
        assert word not in caplog.text


def test_nothing_in_the_public_api_returns_stored_messages(
    api: TestClient, db_session: Session
) -> None:
    api.post(URL, json=valid())

    assert api.get(URL).status_code == 405
    assert api.get("/api/v1/openapi.json").json()["paths"][URL].keys() == {"post"}


def test_the_table_lives_in_the_app_schema(db_session: Session) -> None:
    tables = db_session.scalars(
        text(
            "select table_schema from information_schema.tables where table_name='contact_messages'"
        )
    ).all()

    assert tables == ["app"]


def test_the_throttle_lock_can_be_taken_inside_a_transaction(db_session: Session) -> None:
    from app.modules.contact import repository

    repository.lock_throttle(db_session)
    repository.lock_throttle(db_session)  # re-entrant for the same transaction

    assert db_session.scalar(text("select 1")) == 1


def test_dropped_messages_are_counted_in_the_log_without_personal_data(
    api: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO)

    api.post(URL, json=valid(email="trap@example.org", hp_check="x"))

    assert "trap field filled" in caplog.text
    assert "trap@example.org" not in caplog.text
