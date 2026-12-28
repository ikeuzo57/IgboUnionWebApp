import logging

import pytest
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from conftest import require_test_database
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, text

from app.config import Settings
from app.db import parse_database_url
from app.main import create_app

PASSWORD = "do-not-leak"  # noqa: S105 - a marker the tests look for, not a credential
# Nothing listens on port 1, so the connection is refused.
UNREACHABLE = f"postgresql://user:{PASSWORD}@127.0.0.1:1/missing"


def client(database_url: str | None) -> TestClient:
    return TestClient(create_app(Settings(app_env="local", database_url=database_url)))


@pytest.mark.parametrize("database_url", [None, UNREACHABLE])
def test_not_ready_without_a_database(
    database_url: str | None, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    api = client(database_url)

    response = api.get("/api/v1/health/ready")

    assert response.status_code == 503
    assert response.json() == {"detail": "Service unavailable"}
    assert api.get("/api/v1/health").status_code == 200
    assert PASSWORD not in caplog.text


def test_database_url_is_masked_in_settings() -> None:
    assert PASSWORD not in repr(Settings(database_url=UNREACHABLE))


def test_supabase_style_url_uses_psycopg() -> None:
    assert parse_database_url(UNREACHABLE).drivername == "postgresql+psycopg"


@pytest.mark.parametrize("value", [f"not a url {PASSWORD}", f"mysql://u:{PASSWORD}@host/db"])
def test_invalid_url_error_does_not_contain_the_url(value: str) -> None:
    with pytest.raises(ValueError, match="DATABASE_URL") as error:
        parse_database_url(value)

    assert PASSWORD not in str(error.value)


@pytest.mark.parametrize(
    "value",
    [
        "postgresql://u:p@db.example.supabase.co/igbo_test",
        "postgresql://u:p@localhost/igbo_test?host=db.example.supabase.co",
        "postgresql://u:p@localhost/igbo",
    ],
)
def test_migration_test_refuses_other_databases(value: str) -> None:
    with pytest.raises(RuntimeError):
        require_test_database(value)


@pytest.mark.parametrize("variable", ["PGHOSTADDR", "PGSERVICE"])
def test_migration_test_refuses_redirecting_environment(
    variable: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(variable, "elsewhere")

    with pytest.raises(RuntimeError):
        require_test_database("postgresql://u:p@localhost/igbo_test")


def test_migrations_apply_match_models_and_reverse(
    test_database_url: str, alembic_config: Config, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Going back through 0012 invents a year of birth, so it must be allowed on purpose.
    monkeypatch.setenv("ALLOW_APPLICATION_FIELDS_DOWNGRADE", "yes")
    command.upgrade(alembic_config, "head")
    command.check(alembic_config)

    engine = create_engine(parse_database_url(test_database_url))
    assert set(inspect(engine).get_table_names(schema="app")) == {
        "alembic_version",
        "audit_logs",
        "contact_messages",
        "event_categories",
        "event_category_links",
        "events",
        "galleries",
        "gallery_items",
        "media_assets",
        "media_upload_keys",
        "media_variants",
        "new_membership",
        "permissions",
        "role_permissions",
        "role_changes",
        "roles",
        "site_stats",
        "sponsors",
        "attendance_adjustments",
        "attendance_records",
        "dues_obligations",
        "dues_payment_lines",
        "dues_payments",
        "member_changes",
        "meetings",
        "members",
        "user_roles",
    }
    assert inspect(engine).get_table_names(schema="public") == []
    engine.dispose()
    # The context manager runs shutdown, so no connection is left open for the downgrade.
    with client(test_database_url) as api:
        assert api.get("/api/v1/health/ready").json() == {"status": "ok"}

    command.downgrade(alembic_config, "base")
    # The schema exists at this point, as it does on Supabase. A migration run that left a
    # transaction open would be rolled back without any error, so check on a new connection
    # that the downgrade really happened.
    engine = create_engine(parse_database_url(test_database_url))
    assert "events" not in inspect(engine).get_table_names(schema="app")
    engine.dispose()
    # On Supabase the owner creates the app schema first (the migration role may not), so
    # the upgrade must work, and commit, when the schema already exists.
    engine = create_engine(parse_database_url(test_database_url))
    with engine.begin() as connection:
        connection.execute(text("create schema if not exists app"))
    command.upgrade(alembic_config, "head")

    # What the last upgrade did must have been committed, not just run: read it back on a
    # new connection.
    with engine.connect() as connection:
        version = connection.execute(text("select version_num from app.alembic_version")).scalar()
    assert version == ScriptDirectory.from_config(alembic_config).get_current_head()
    assert "events" in inspect(engine).get_table_names(schema="app")
    engine.dispose()


def test_downgrading_will_not_delete_audit_entries_unless_told_to(
    test_database_url: str, alembic_config: Config, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ALLOW_APPLICATION_FIELDS_DOWNGRADE", "yes")
    command.upgrade(alembic_config, "head")
    engine = create_engine(parse_database_url(test_database_url))
    # Committed for real, because the downgrade runs on its own connection.
    with engine.begin() as connection:
        connection.execute(
            text(
                "insert into app.audit_logs (id, actor_kind, action, target_type, target_id) "
                "values (gen_random_uuid(), 'system', 'test.entry', 'test', '1')"
            )
        )
    monkeypatch.delenv("ALLOW_AUDIT_LOG_DROP", raising=False)

    with pytest.raises(RuntimeError, match="audit log"):
        command.downgrade(alembic_config, "0006")
    with engine.connect() as connection:
        kept = connection.execute(text("select count(*) from app.audit_logs")).scalar()
    assert kept == 1

    monkeypatch.setenv("ALLOW_AUDIT_LOG_DROP", "yes")
    command.downgrade(alembic_config, "0006")
    command.upgrade(alembic_config, "head")
    with engine.connect() as connection:
        left = connection.execute(text("select count(*) from app.audit_logs")).scalar()
    assert left == 0
    engine.dispose()


def test_the_application_fields_migration_keeps_month_and_day_and_drops_the_year(
    test_database_url: str, alembic_config: Config, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ALLOW_APPLICATION_FIELDS_DOWNGRADE", "yes")
    # The database may already be at the newest revision from an earlier test.
    command.upgrade(alembic_config, "head")
    command.downgrade(alembic_config, "0011")
    engine = create_engine(parse_database_url(test_database_url))
    with engine.begin() as connection:
        connection.execute(text("delete from app.new_membership"))
        connection.execute(
            text(
                "insert into app.new_membership (id, first_name, last_name, email, phone,"
                " date_of_birth, heard_about, privacy_notice_accepted_at,"
                " privacy_notice_version) values (gen_random_uuid(), 'Ada', 'Obi', 'a@b.org',"
                " '3145550100', '1988-02-29', 'event', now(), 'old')"
            )
        )

    command.upgrade(alembic_config, "0012")
    with engine.connect() as connection:
        row = connection.execute(
            text(
                "select marital_status, birth_month, birth_day, adult_confirmed_at"
                " from app.new_membership"
            )
        ).one()
        columns = {c["name"] for c in inspect(connection).get_columns("new_membership", "app")}
    assert tuple(row) == (None, 2, 29, None)
    assert "date_of_birth" not in columns

    # The database itself refuses a day that does not exist.
    with pytest.raises(Exception, match="birth_day_fits_month"), engine.begin() as connection:
        connection.execute(text("update app.new_membership set birth_month = 4, birth_day = 31"))

    command.downgrade(alembic_config, "0011")
    with engine.connect() as connection:
        restored = connection.execute(text("select date_of_birth from app.new_membership")).scalar()
    # Only a placeholder year comes back: the real year is gone for good.
    assert (restored.month, restored.day) == (2, 29) and restored.year == 2000

    command.upgrade(alembic_config, "head")
    with engine.begin() as connection:
        connection.execute(text("delete from app.new_membership"))
    engine.dispose()


def test_downgrading_the_application_fields_refuses_only_when_applications_exist(
    test_database_url: str, alembic_config: Config, monkeypatch: pytest.MonkeyPatch
) -> None:
    command.upgrade(alembic_config, "head")
    monkeypatch.delenv("ALLOW_APPLICATION_FIELDS_DOWNGRADE", raising=False)
    engine = create_engine(parse_database_url(test_database_url))
    with engine.begin() as connection:
        connection.execute(text("delete from app.new_membership"))
        connection.execute(
            text(
                "insert into app.new_membership (id, first_name, last_name, email, phone,"
                " marital_status, birth_month, birth_day, heard_about,"
                " privacy_notice_accepted_at, privacy_notice_version) values"
                " (gen_random_uuid(), 'Ada', 'Obi', 'a@b.org', '3145550100', 'married', 2, 29,"
                " 'event', now(), 'test')"
            )
        )

    with pytest.raises(RuntimeError, match="invents a year of birth"):
        command.downgrade(alembic_config, "0011")
    with engine.connect() as connection:
        columns = {c["name"] for c in inspect(connection).get_columns("new_membership", "app")}
    assert "birth_month" in columns and "date_of_birth" not in columns

    # With no applications there is nothing to lose, so it goes back without being asked.
    with engine.begin() as connection:
        connection.execute(text("delete from app.new_membership"))
    command.downgrade(alembic_config, "0011")
    command.upgrade(alembic_config, "head")
    engine.dispose()


def test_the_members_migration_gives_approved_applications_a_member_and_guards_the_downgrade(
    test_database_url: str, alembic_config: Config, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ALLOW_APPLICATION_FIELDS_DOWNGRADE", "yes")
    command.upgrade(alembic_config, "head")
    command.downgrade(alembic_config, "0012")
    engine = create_engine(parse_database_url(test_database_url))

    insert = text(
        "insert into app.new_membership (id, first_name, last_name, email, phone,"
        " marital_status, birth_month, birth_day, heard_about, privacy_notice_accepted_at,"
        " privacy_notice_version, status, decided_at) values (gen_random_uuid(), 'A', 'B',"
        " :email, '3145550100', 'single', 2, 29, 'event', now(), 'old', :status, :decided)"
    )

    with engine.begin() as connection:
        connection.execute(text("delete from app.new_membership"))
        for email, status, decided in (
            ("later@b.org", "approved", "2026-06-02T12:00:00Z"),
            ("first@b.org", "approved", "2026-06-01T12:00:00Z"),
            ("no@b.org", "rejected", "2026-06-01T12:00:00Z"),
            ("wait@b.org", "submitted", None),
        ):
            connection.execute(insert, {"email": email, "status": status, "decided": decided})

    command.upgrade(alembic_config, "0013")
    with engine.connect() as connection:
        rows = connection.execute(
            text(
                "select email, member_no, status, marital_status, birth_month, birth_day"
                " from app.members order by member_no"
            )
        ).all()
    # Only approved applications, numbered in the order they were decided.
    assert [row[0] for row in rows] == ["first@b.org", "later@b.org"]
    assert [row[1].rsplit("-", 1)[1] for row in rows] == ["0001", "0002"]
    # Numbered by the year each was decided (2026), not the year the migration ran.
    assert all(row[1].startswith("IU-2026-") for row in rows)
    assert all(tuple(row[2:]) == ("active", "single", 2, 29) for row in rows)

    # While members exist, going back is refused unless asked for on purpose.
    monkeypatch.delenv("ALLOW_MEMBERS_DROP", raising=False)
    with pytest.raises(RuntimeError, match="deletes every member record"):
        command.downgrade(alembic_config, "0012")
    monkeypatch.setenv("ALLOW_MEMBERS_DROP", "yes")
    command.downgrade(alembic_config, "0012")
    with engine.connect() as connection:
        assert "members" not in inspect(connection).get_table_names(schema="app")

    command.upgrade(alembic_config, "head")
    with engine.begin() as connection:
        connection.execute(text("delete from app.members"))
        connection.execute(text("delete from app.new_membership"))
    engine.dispose()


def test_downgrading_dues_refuses_while_records_exist(
    test_database_url: str, alembic_config: Config, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("ALLOW_DUES_DROP", raising=False)
    command.upgrade(alembic_config, "head")
    engine = create_engine(parse_database_url(test_database_url))
    with engine.begin() as connection:
        connection.execute(text("delete from app.members"))
        connection.execute(text("delete from app.new_membership"))
        connection.execute(
            text(
                "insert into app.new_membership (id, first_name, last_name, email, phone,"
                " marital_status, birth_month, birth_day, heard_about,"
                " privacy_notice_accepted_at, privacy_notice_version, status) values"
                " ('00000000-0000-0000-0000-000000000001', 'A', 'B', 'a@b.org', '3145550100',"
                " 'single', 2, 28, 'event', now(), 'test', 'approved')"
            )
        )
        connection.execute(
            text(
                "insert into app.members (id, application_id, first_name, last_name, email,"
                " phone, birth_month, birth_day) values"
                " ('00000000-0000-0000-0000-000000000002',"
                " '00000000-0000-0000-0000-000000000001', 'A', 'B', 'a@b.org', '3145550100',"
                " 2, 28)"
            )
        )
        connection.execute(
            text(
                "insert into app.dues_obligations (id, member_id, charge, amount_cents,"
                " created_by) values (gen_random_uuid(),"
                " '00000000-0000-0000-0000-000000000002', 'superfund', 10000, gen_random_uuid())"
            )
        )

    with pytest.raises(RuntimeError, match="deletes every dues record"):
        command.downgrade(alembic_config, "0013")
    with engine.connect() as connection:
        assert "dues_obligations" in inspect(connection).get_table_names(schema="app")

    monkeypatch.setenv("ALLOW_DUES_DROP", "yes")
    monkeypatch.setenv("ALLOW_MEMBERS_DROP", "yes")
    monkeypatch.setenv("ALLOW_APPLICATION_FIELDS_DOWNGRADE", "yes")
    command.downgrade(alembic_config, "0013")
    with engine.connect() as connection:
        assert "dues_obligations" not in inspect(connection).get_table_names(schema="app")

    command.upgrade(alembic_config, "head")
    with engine.begin() as connection:
        connection.execute(text("delete from app.members"))
        connection.execute(text("delete from app.new_membership"))
    engine.dispose()


def test_downgrading_attendance_refuses_while_records_exist(
    test_database_url: str, alembic_config: Config, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("ALLOW_ATTENDANCE_DROP", raising=False)
    command.upgrade(alembic_config, "head")
    engine = create_engine(parse_database_url(test_database_url))
    with engine.begin() as connection:
        connection.execute(
            text(
                "insert into app.meetings (id, title, starts_at, place, created_by) values"
                " (gen_random_uuid(), 'T', now(), 'P', gen_random_uuid())"
            )
        )

    with pytest.raises(RuntimeError, match="deletes every meeting"):
        command.downgrade(alembic_config, "0014")
    with engine.connect() as connection:
        assert "meetings" in inspect(connection).get_table_names(schema="app")

    monkeypatch.setenv("ALLOW_ATTENDANCE_DROP", "yes")
    command.downgrade(alembic_config, "0014")
    with engine.connect() as connection:
        assert "meetings" not in inspect(connection).get_table_names(schema="app")

    command.upgrade(alembic_config, "head")
    engine.dispose()


def test_downgrading_the_image_module_refuses_while_pictures_exist(
    test_database_url: str, alembic_config: Config, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("ALLOW_MEDIA_DROP", raising=False)
    command.upgrade(alembic_config, "head")
    engine = create_engine(parse_database_url(test_database_url))
    with engine.begin() as connection:
        connection.execute(
            text(
                "insert into app.media_assets (id, storage_key, mime_type, size_bytes, purpose)"
                " values (gen_random_uuid(), 'media-staging/x-m.webp', 'image/webp', 1, 'event')"
            )
        )

    with pytest.raises(RuntimeError, match="deletes every picture"):
        command.downgrade(alembic_config, "0017")
    with engine.connect() as connection:
        assert "media_variants" in inspect(connection).get_table_names(schema="app")

    monkeypatch.setenv("ALLOW_MEDIA_DROP", "yes")
    command.downgrade(alembic_config, "0017")
    with engine.connect() as connection:
        tables = inspect(connection).get_table_names(schema="app")
        columns = {c["name"] for c in inspect(connection).get_columns("media_assets", schema="app")}
    assert "media_variants" not in tables and "media_upload_keys" not in tables
    assert "purpose" not in columns and "focal_x" not in columns

    command.upgrade(alembic_config, "head")
    engine.dispose()
