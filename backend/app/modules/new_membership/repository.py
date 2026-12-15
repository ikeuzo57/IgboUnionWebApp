from datetime import datetime

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.modules.new_membership.models import (
    CLOSED_STATUSES,
    NewMembership,
)


def count_since(session: Session, since: datetime, email: str | None = None) -> int:
    query = select(func.count()).select_from(NewMembership).where(NewMembership.created_at >= since)
    if email is not None:
        query = query.where(NewMembership.email == email)
    return session.scalar(query) or 0


def has_open_membership(session: Session, email: str) -> bool:
    query = select(NewMembership.id).where(
        NewMembership.email == email,
        NewMembership.status.not_in([status.value for status in CLOSED_STATUSES]),
    )
    return session.scalar(query.limit(1)) is not None


def add(session: Session, application: NewMembership) -> None:
    session.add(application)
    session.commit()


# Any constant: it only has to be the same for every request to this endpoint.
THROTTLE_LOCK = 70_008


def lock_throttle(session: Session) -> None:
    """Hold a transaction-scoped lock until the application is committed or rolled back."""
    session.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": THROTTLE_LOCK})
