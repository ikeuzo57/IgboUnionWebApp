import logging
import os
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import URL, create_engine, inspect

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


def require_test_database(value: str) -> URL:
    """Migration tests downgrade, so they only accept a local database made for tests."""
    url = parse_database_url(value)
    local = url.host in {"localhost", "127.0.0.1", "::1"}
    # A "host" query parameter would override the host checked above.
    overridden = {"host", "hostaddr", "dbname", "service"} & set(url.query)
    # libpq reads these from the environment and they can redirect the connection.
    redirected = {"PGHOSTADDR", "PGSERVICE"} & set(os.environ)
    if not local or overridden or redirected or not (url.database or "").endswith("_test"):
        raise RuntimeError("TEST_DATABASE_URL must be a local database ending in _test")
    return url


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


def test_migrations_apply_match_models_and_reverse(monkeypatch: pytest.MonkeyPatch) -> None:
    # Deliberately not DATABASE_URL, which may point somewhere that matters.
    value = os.environ.get("TEST_DATABASE_URL")
    if not value:
        pytest.skip("TEST_DATABASE_URL is not set")
    url = require_test_database(value)
    monkeypatch.setenv("DATABASE_URL", value)
    config = Config(Path(__file__).parents[1] / "alembic.ini")

    config.attributes["configure_logger"] = False

    command.upgrade(config, "head")
    command.check(config)

    engine = create_engine(url)
    assert inspect(engine).get_table_names(schema="app") == ["alembic_version"]
    assert inspect(engine).get_table_names(schema="public") == []
    engine.dispose()
    # The context manager runs shutdown, so no connection is left open for the downgrade.
    with client(value) as api:
        assert api.get("/api/v1/health/ready").json() == {"status": "ok"}

    command.downgrade(config, "base")
    command.upgrade(config, "head")
