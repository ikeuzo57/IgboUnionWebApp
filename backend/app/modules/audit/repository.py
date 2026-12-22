import uuid
from datetime import datetime

from sqlalchemy import ColumnElement, func, select
from sqlalchemy.orm import Session

from app.modules.auth.models import AuditLog

# The names of actions are a short fixed list; this only bounds the answer.
MAX_ACTIONS = 200


def _conditions(
    action: str | None,
    actor_id: uuid.UUID | None,
    target_id: str | None,
    since: datetime | None,
    before: datetime | None,
) -> list[ColumnElement[bool]]:
    conditions: list[ColumnElement[bool]] = []
    if action is not None:
        conditions.append(AuditLog.action == action)
    if actor_id is not None:
        conditions.append(AuditLog.actor_id == actor_id)
    if target_id is not None:
        conditions.append(AuditLog.target_id == target_id)
    if since is not None:
        conditions.append(AuditLog.occurred_at >= since)
    if before is not None:
        conditions.append(AuditLog.occurred_at < before)
    return conditions


def page(
    session: Session,
    *,
    action: str | None,
    actor_id: uuid.UUID | None,
    target_id: str | None,
    since: datetime | None,
    before: datetime | None,
    limit: int,
    offset: int,
) -> tuple[list[AuditLog], int]:
    where = _conditions(action, actor_id, target_id, since, before)
    query = (
        select(AuditLog)
        .where(*where)
        .order_by(AuditLog.occurred_at.desc(), AuditLog.id)
        .limit(limit)
        .offset(offset)
    )
    count = select(func.count()).select_from(AuditLog).where(*where)
    return list(session.scalars(query)), session.scalar(count) or 0


def actions(session: Session) -> list[str]:
    query = select(AuditLog.action).distinct().order_by(AuditLog.action).limit(MAX_ACTIONS)
    return list(session.scalars(query))
