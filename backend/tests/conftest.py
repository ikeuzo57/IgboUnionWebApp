import os
from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import URL, create_engine
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import get_session, parse_database_url
from app.main import create_app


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


@pytest.fixture
def test_database_url(monkeypatch: pytest.MonkeyPatch) -> str:
    # Deliberately not DATABASE_URL, which may point somewhere that matters.
    value = os.environ.get("TEST_DATABASE_URL")
    if not value:
        # GitHub Actions sets CI. A missing database there is a broken pipeline, not a skip.
        if os.environ.get("CI"):
            pytest.fail("TEST_DATABASE_URL is not set, so the database tests cannot run")
        pytest.skip("TEST_DATABASE_URL is not set")
    require_test_database(value)
    # Alembic reads DATABASE_URL.
    monkeypatch.setenv("DATABASE_URL", value)
    return value


@pytest.fixture
def alembic_config() -> Config:
    config = Config(Path(__file__).parents[1] / "alembic.ini")
    config.attributes["configure_logger"] = False
    return config


@pytest.fixture
def db_session(test_database_url: str, alembic_config: Config) -> Iterator[Session]:
    """A migrated database inside a transaction that is rolled back after the test."""
    command.upgrade(alembic_config, "head")
    engine = create_engine(parse_database_url(test_database_url))
    with engine.connect() as connection:
        transaction = connection.begin()
        with Session(connection, join_transaction_mode="create_savepoint") as session:
            yield session
        transaction.rollback()
    engine.dispose()


@pytest.fixture
def api(db_session: Session) -> TestClient:
    """The API reading through the same transaction as db_session."""
    app = create_app(Settings(app_env="local"))
    app.dependency_overrides[get_session] = lambda: db_session
    return TestClient(app)
