import uuid
from enum import StrEnum

from sqlalchemy.orm import Session

from app.modules.auth import repository
from app.modules.auth.models import AuditLog


class Change(StrEnum):
    GRANTED = "granted"
    REVOKED = "revoked"
    UNCHANGED = "unchanged"


class UnknownRole(Exception):  # noqa: N818
    pass


def record_audit(
    session: Session,
    *,
    actor_id: uuid.UUID | None,
    actor_kind: str,
    action: str,
    target_type: str,
    target_id: str,
    detail: dict | None = None,
    request_id: str | None = None,
) -> None:
    """Add an audit entry to the caller's transaction. Ids and names only, never personal data."""
    repository.add_audit(
        session,
        AuditLog(
            actor_id=actor_id,
            actor_kind=actor_kind,
            action=action,
            target_type=target_type,
            target_id=target_id,
            detail=detail,
            request_id=request_id,
        ),
    )


def grant_role(
    session: Session,
    user_id: uuid.UUID,
    role: str,
    actor_id: uuid.UUID | None,
    actor_kind: str,
    detail: dict | None = None,
) -> Change:
    """Give a person a role and record it. The caller commits, so both happen or neither does."""
    if not repository.role_exists(session, role):
        raise UnknownRole
    if repository.has_role(session, user_id, role):
        return Change.UNCHANGED
    repository.add_user_role(session, user_id, role, actor_id)
    record_audit(
        session,
        actor_id=actor_id,
        actor_kind=actor_kind,
        action="role.grant",
        target_type="user",
        target_id=str(user_id),
        detail={"role": role, **(detail or {})},
    )
    return Change.GRANTED


def revoke_role(
    session: Session,
    user_id: uuid.UUID,
    role: str,
    actor_id: uuid.UUID | None,
    actor_kind: str,
    detail: dict | None = None,
) -> Change:
    if not repository.role_exists(session, role):
        raise UnknownRole
    if not repository.has_role(session, user_id, role):
        return Change.UNCHANGED
    repository.remove_user_role(session, user_id, role)
    record_audit(
        session,
        actor_id=actor_id,
        actor_kind=actor_kind,
        action="role.revoke",
        target_type="user",
        target_id=str(user_id),
        detail={"role": role, **(detail or {})},
    )
    return Change.REVOKED
