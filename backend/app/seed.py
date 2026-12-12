"""Sample events for local development: python -m app.seed"""

import argparse
import os
import uuid
from datetime import date, datetime, time, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import create_db_engine, parse_database_url
from app.modules.events.models import Event, EventCategory, EventStatus
from app.modules.events.service import LOCAL_ZONE
from app.modules.stats.models import SiteStat, StatKey

# "db" is the PostgreSQL service name in the local Compose file.
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1", "db"}

# (days from now, local start hour, title, location, description, category codes)
SAMPLES = [
    (
        30,
        12,
        "New Yam Festival",
        "Forest Park, St. Louis, MO",
        "Join us for our annual New Yam Festival celebrating our heritage.",
        ["cultural", "social-family"],
    ),
    (
        60,
        10,
        "Cultural Symposium",
        "St. Louis Community Center",
        "A day of culture, education and dialogue on our heritage and future.",
        ["cultural", "educational"],
    ),
    (
        90,
        13,
        "Igbo Youth Excellence Awards",
        "St. Louis Community Center",
        "Honoring our youth, inspiring the next generation of leaders.",
        ["youth-leadership", "community-service"],
    ),
]


# Placeholder Home page counts, until each module can calculate its own.
STATS = {StatKey.MEMBERS: 300, StatKey.NEWSLETTERS: 40, StatKey.PROGRAMS: 15, StatKey.SPONSORS: 25}


def require_local(settings: Settings) -> str:
    """APP_ENV alone is not enough: a local .env may still point at a hosted database."""
    if settings.app_env != "local" or settings.database_url is None:
        raise SystemExit("Sample data needs APP_ENV=local and DATABASE_URL")
    value = settings.database_url.get_secret_value()
    url = parse_database_url(value)
    # libpq reads these from the environment and they can redirect the connection.
    redirected = {"PGHOSTADDR", "PGSERVICE"} & set(os.environ)
    if (
        url.host not in LOCAL_HOSTS
        or redirected
        or {"host", "hostaddr", "service"} & set(url.query)
    ):
        raise SystemExit("Sample data is only loaded into a local database")
    return value


def seed(session: Session, anchor: date | None = None) -> None:
    """Safe to run again: the same events are updated, with fresh future dates.

    The events fall 30, 60 and 90 days after the anchor, which is today unless a date is
    given. Browser tests give a fixed date so the pages look the same on every run.
    """
    categories = {c.code: c for c in session.scalars(select(EventCategory))}
    if anchor:
        today = datetime.combine(anchor, time(0), LOCAL_ZONE)
    else:
        today = datetime.now(LOCAL_ZONE).replace(minute=0, second=0, microsecond=0)
    for days, hour, title, location, description, codes in SAMPLES:
        starts_at = (today + timedelta(days=days)).replace(hour=hour)
        session.merge(
            Event(
                id=uuid.uuid5(uuid.NAMESPACE_URL, f"igbo-union-sample/{title}"),
                title=title,
                location=location,
                description=description,
                starts_at=starts_at,
                ends_at=starts_at + timedelta(hours=4),
                status=EventStatus.PUBLISHED,
                categories=[categories[code] for code in codes],
            )
        )


def seed_stats(session: Session) -> None:
    for key, value in STATS.items():
        session.merge(SiteStat(key=key.value, value=value))


def main() -> None:
    parser = argparse.ArgumentParser(description="Load sample events into a local database")
    parser.add_argument("--anchor", type=date.fromisoformat, metavar="YYYY-MM-DD")
    args = parser.parse_args()
    engine = create_db_engine(require_local(Settings()))
    with Session(engine) as session, session.begin():
        seed(session, args.anchor)
        seed_stats(session)
    engine.dispose()
    print(f"Loaded {len(SAMPLES)} sample events and {len(STATS)} placeholder counts")


if __name__ == "__main__":
    main()
