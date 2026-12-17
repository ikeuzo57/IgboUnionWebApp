import pytest
from sqlalchemy import make_url

from app.config import Settings
from app.db import require_tls_outside_local
from app.main import create_app

PASSWORD = "s3cret-p4ss"  # noqa: S105 - a fake value for the tests
REMOTE = (
    f"postgresql+psycopg://igbo_api:{PASSWORD}@aws-0-us-east-1.pooler.example.com:5432/postgres"
)


@pytest.mark.parametrize("app_env", ["uat", "production"])
def test_a_remote_url_without_tls_is_refused_outside_local(app_env: str) -> None:
    with pytest.raises(ValueError, match="sslmode") as error:
        require_tls_outside_local(REMOTE, app_env)

    assert PASSWORD not in str(error.value)


@pytest.mark.parametrize("mode", ["require", "verify-ca", "verify-full"])
def test_tls_modes_are_accepted(mode: str) -> None:
    require_tls_outside_local(f"{REMOTE}?sslmode={mode}", "uat")


@pytest.mark.parametrize("mode", ["disable", "allow", "prefer"])
def test_weaker_modes_are_refused(mode: str) -> None:
    with pytest.raises(ValueError):
        require_tls_outside_local(f"{REMOTE}?sslmode={mode}", "production")


def test_local_development_needs_no_tls() -> None:
    require_tls_outside_local("postgresql+psycopg://igbo:x@db:5432/igbo", "local")


@pytest.mark.parametrize("host", ["127.0.0.1", "localhost"])
def test_a_database_on_this_machine_needs_no_tls_even_when_the_environment_is_unset(
    host: str,
) -> None:
    require_tls_outside_local(f"postgresql+psycopg://igbo:x@{host}:5432/igbo", "production")


def test_the_app_refuses_to_start_with_an_unencrypted_remote_url() -> None:
    with pytest.raises(ValueError, match="sslmode"):
        create_app(Settings(app_env="uat", database_url=REMOTE))


def test_the_app_starts_with_tls_and_keeps_the_password_out_of_repr() -> None:
    settings = Settings(app_env="uat", database_url=f"{REMOTE}?sslmode=require")

    create_app(settings)

    assert PASSWORD not in repr(settings)


def test_the_migration_url_is_a_separate_secret() -> None:
    settings = Settings(
        database_url=REMOTE, migration_database_url=REMOTE.replace("igbo_api", "igbo_migrator")
    )

    assert PASSWORD not in repr(settings)
    assert make_url(settings.migration_database_url.get_secret_value()).username == "igbo_migrator"


@pytest.mark.parametrize("query", ["hostaddr=203.0.113.5", "host=db.example.com"])
def test_a_host_override_cannot_sidestep_the_loopback_exemption(query: str) -> None:
    with pytest.raises(ValueError, match="host"):
        require_tls_outside_local(f"postgresql+psycopg://u:x@localhost:5432/db?{query}", "uat")


def test_the_api_refuses_to_start_holding_the_migration_url_outside_local() -> None:
    settings = Settings(
        app_env="uat",
        database_url=f"{REMOTE}?sslmode=require",
        migration_database_url=f"{REMOTE}?sslmode=require",
    )

    with pytest.raises(ValueError, match="MIGRATION_DATABASE_URL"):
        create_app(settings)


def test_local_development_may_hold_both_urls() -> None:
    create_app(
        Settings(
            app_env="local",
            database_url="postgresql+psycopg://igbo:x@127.0.0.1:5432/igbo",
            migration_database_url="postgresql+psycopg://igbo:x@127.0.0.1:5432/igbo",
        )
    )
