from datetime import datetime

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.modules.contact.models import ContactMessage


def count_since(session: Session, since: datetime, email: str | None = None) -> int:
    query = (
        select(func.count()).select_from(ContactMessage).where(ContactMessage.created_at >= since)
    )
    if email is not None:
        query = query.where(ContactMessage.email == email)
    return session.scalar(query) or 0


def add(session: Session, *, name: str, email: str, subject: str, message: str) -> None:
    session.add(ContactMessage(name=name, email=email, subject=subject, message=message))
    session.commit()


# Any constant: it only has to be the same for every request to this endpoint.
THROTTLE_LOCK = 70_007


def lock_throttle(session: Session) -> None:
    """Hold a transaction-scoped lock until the message is committed or rolled back."""
    session.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": THROTTLE_LOCK})
