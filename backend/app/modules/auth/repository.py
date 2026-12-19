import uuid

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.modules.auth.models import AuditLog, Role, RolePermission, UserRole


def roles_and_permissions(session: Session, user_id: uuid.UUID) -> tuple[set[str], set[str]]:
    """What the person holds right now. Read on every request, so a revoke takes effect at once."""
    rows = session.execute(
        select(UserRole.role, RolePermission.permission)
        .outerjoin(RolePermission, RolePermission.role == UserRole.role)
        .where(UserRole.auth_user_id == user_id)
    ).all()
    return {role for role, _ in rows}, {p for _, p in rows if p is not None}


def role_exists(session: Session, role: str) -> bool:
    return session.get(Role, role) is not None


def has_role(session: Session, user_id: uuid.UUID, role: str) -> bool:
    return session.get(UserRole, (user_id, role)) is not None


def add_user_role(session: Session, user_id: uuid.UUID, role: str, assigned_by: uuid.UUID | None):
    session.add(UserRole(auth_user_id=user_id, role=role, assigned_by=assigned_by))


def remove_user_role(session: Session, user_id: uuid.UUID, role: str) -> None:
    session.execute(delete(UserRole).where(UserRole.auth_user_id == user_id, UserRole.role == role))


def add_audit(session: Session, entry: AuditLog) -> None:
    session.add(entry)


def count_role_holders(session: Session, role: str) -> int:
    return (
        session.scalar(select(func.count()).select_from(UserRole).where(UserRole.role == role)) or 0
    )
