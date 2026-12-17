from collections.abc import Iterator

from fastapi import HTTPException, Request
from sqlalchemy import URL, Engine, MetaData, create_engine, make_url
from sqlalchemy.exc import ArgumentError
from sqlalchemy.orm import DeclarativeBase, Session

# Not exposed by the Supabase Data API, so FastAPI stays the only web route to the tables.
SCHEMA = "app"

NAMING_CONVENTION = {
    "ix": "ix_%(column_0_N_label)s",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_N_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    metadata = MetaData(schema=SCHEMA, naming_convention=NAMING_CONVENTION)


def parse_database_url(value: str) -> URL:
    try:
        url = make_url(value)
    except ArgumentError, ValueError:
        # The original message can contain the URL, including its password.
        raise ValueError("DATABASE_URL is not a valid database URL") from None
    # Supabase hands out "postgresql://", which SQLAlchemy would map to psycopg2.
    if url.drivername in ("postgres", "postgresql"):
        url = url.set(drivername="postgresql+psycopg")
    if url.drivername != "postgresql+psycopg":
        raise ValueError("DATABASE_URL must be a PostgreSQL URL")
    return url


TLS_MODES = ("require", "verify-ca", "verify-full")
LOOPBACK_HOSTS = ("localhost", "127.0.0.1", "::1")


def require_tls_outside_local(value: str, app_env: str) -> None:
    """Refuse a database URL that would send credentials unencrypted outside local development."""
    url = parse_database_url(value)
    if app_env == "local":
        return
    # "?host=" and "?hostaddr=" override the host in the URL, which would defeat the exemption.
    if "host" in url.query or "hostaddr" in url.query:
        raise ValueError("The database URL must not override its host with a query parameter")
    # Nothing crosses a network when the database is on this machine.
    if url.host in LOOPBACK_HOSTS:
        return
    if url.query.get("sslmode") not in TLS_MODES:
        raise ValueError("The database URL must set sslmode=require (or stronger) outside local")


def create_db_engine(value: str) -> Engine:
    return create_engine(
        parse_database_url(value),
        pool_pre_ping=True,
        pool_timeout=5,
        connect_args={"connect_timeout": 5},
        hide_parameters=True,
    )


def get_session(request: Request) -> Iterator[Session]:
    """One session per request. Services commit; anything uncommitted is rolled back."""
    engine: Engine | None = request.app.state.engine
    if engine is None:
        raise HTTPException(status_code=503, detail="Service unavailable")
    with Session(engine) as session:
        yield session
