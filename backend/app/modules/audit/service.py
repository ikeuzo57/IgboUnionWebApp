"""Reading the audit log. Read-only: nothing here, and nothing in the application's database
role, can change an entry."""

import uuid
from datetime import date, datetime, time, timedelta

from sqlalchemy.orm import Session

from app.modules.audit import repository
from app.modules.audit.schemas import AuditActions, AuditEntry, AuditPage
from app.modules.events.service import LOCAL_ZONE

READ_PERMISSION = "audit.read"


class BadRange(Exception):  # noqa: N818
    """The first day is after the last."""


def _start_of(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=LOCAL_ZONE)


def list_entries(
    session: Session,
    *,
    action: str | None,
    actor_id: uuid.UUID | None,
    target_id: str | None,
    date_from: date | None,
    date_to: date | None,
    limit: int,
    offset: int,
) -> AuditPage:
    if date_from and date_to and date_to < date_from:
        raise BadRange
    # Days are the Union's days in St. Louis, and the last day is included.
    rows, total = repository.page(
        session,
        action=action,
        actor_id=actor_id,
        target_id=target_id,
        since=_start_of(date_from) if date_from else None,
        before=_start_of(date_to + timedelta(days=1)) if date_to else None,
        limit=limit,
        offset=offset,
    )
    return AuditPage(
        items=[AuditEntry.model_validate(row) for row in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


def list_actions(session: Session) -> AuditActions:
    return AuditActions(actions=repository.actions(session))
