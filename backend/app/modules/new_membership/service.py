import logging
from datetime import UTC, datetime, timedelta
from enum import StrEnum

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.modules.new_membership import repository
from app.modules.new_membership.models import NewMembership
from app.modules.new_membership.schemas import NewMembershipIn

logger = logging.getLogger(__name__)

# Change this whenever the privacy notice wording in frontend/src/content/join.ts changes.
PRIVACY_NOTICE_VERSION = "2026-12-draft-2"

PER_EMAIL_PER_HOUR = 3
OVERALL_PER_HOUR = 30


class Outcome(StrEnum):
    STORED = "stored"
    # Looks like a bot, or the address already has an application. The applicant is told it
    # worked and nothing is stored, so the form cannot be used to find out who has applied.
    DROPPED = "dropped"
    # The whole site is receiving too many applications. This reveals nothing about anyone.
    BUSY = "busy"


def submit(session: Session, data: NewMembershipIn, now: datetime | None = None) -> Outcome:
    # Counts only. Nothing the applicant typed is ever logged.
    if data.hp_check:
        logger.info("New membership dropped: trap field filled")
        return Outcome.DROPPED
    moment = now or datetime.now(UTC)
    # One at a time, so simultaneous requests cannot all pass the checks below.
    repository.lock_throttle(session)
    since = moment - timedelta(hours=1)
    if repository.count_since(session, since) >= OVERALL_PER_HOUR:
        logger.warning("New membership refused: hourly cap reached")
        session.rollback()
        return Outcome.BUSY
    if repository.count_since(session, since, data.email) >= PER_EMAIL_PER_HOUR:
        logger.info("New membership dropped: per-address limit")
        session.rollback()
        return Outcome.DROPPED
    if repository.has_open_membership(session, data.email):
        logger.info("New membership dropped: address already has one")
        session.rollback()
        return Outcome.DROPPED
    try:
        repository.add(
            session,
            NewMembership(
                first_name=data.first_name,
                last_name=data.last_name,
                email=data.email,
                phone=data.phone,
                marital_status=data.marital_status,
                birth_month=data.birth_month,
                birth_day=data.birth_day,
                adult_confirmed_at=moment,
                heard_about=data.heard_about,
                heard_about_note=data.heard_about_note or None,
                privacy_notice_accepted_at=moment,
                privacy_notice_version=PRIVACY_NOTICE_VERSION,
            ),
        )
    except IntegrityError:
        # The database's own one-open-application rule caught what the check above missed.
        session.rollback()
        logger.info("New membership dropped: address already has one")
        return Outcome.DROPPED
    return Outcome.STORED
