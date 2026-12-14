import logging
from datetime import UTC, datetime, timedelta
from enum import StrEnum

from sqlalchemy.orm import Session

from app.modules.contact import repository
from app.modules.contact.schemas import ContactIn

logger = logging.getLogger(__name__)

PER_EMAIL_PER_HOUR = 3
OVERALL_PER_HOUR = 100


class Outcome(StrEnum):
    STORED = "stored"
    # Looks like a bot or a repeat sender. The visitor is told it worked and nothing is stored,
    # so the form cannot be used to find out which email addresses or limits exist.
    DROPPED = "dropped"
    # The whole site is receiving too many messages. This reveals nothing about any address.
    BUSY = "busy"


def submit(session: Session, data: ContactIn, now: datetime | None = None) -> Outcome:
    if data.hp_check:
        # Counts only; nothing the visitor typed is logged.
        logger.info("Contact message dropped: trap field filled")
        return Outcome.DROPPED
    # One at a time, so simultaneous requests cannot all pass the limits below.
    repository.lock_throttle(session)
    since = (now or datetime.now(UTC)) - timedelta(hours=1)
    if repository.count_since(session, since) >= OVERALL_PER_HOUR:
        logger.warning("Contact message refused: hourly cap reached")
        session.rollback()
        return Outcome.BUSY
    if repository.count_since(session, since, data.email) >= PER_EMAIL_PER_HOUR:
        logger.info("Contact message dropped: per-address limit")
        session.rollback()
        return Outcome.DROPPED
    repository.add(
        session, name=data.name, email=data.email, subject=data.subject, message=data.message
    )
    return Outcome.STORED
