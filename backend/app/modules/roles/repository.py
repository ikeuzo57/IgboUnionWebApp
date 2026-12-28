import uuid
from collections import defaultdict
from datetime import datetime

from sqlalchemy import func, or_, select, text, update
from sqlalchemy.orm import Session

from app.modules.auth.models import Role, RolePermission, UserRole
from app.modules.members.models import Member
from app.modules.roles.models import RoleChange


def _like(value: str) -> str:
    """The text as a literal inside a LIKE pattern."""
    escaped = value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def serialise_role_changes(session: Session) -> None:
    """Role changes are applied one at a time, so the 'at least two confirmers' count is true."""
    session.execute(text("SELECT pg_advisory_xact_lock(hashtext('app.role_changes'))"))


def roles_with_permissions(session: Session) -> list[tuple[Role, list[str]]]:
    permissions: dict[str, list[str]] = defaultdict(list)
    for role, permission in session.execute(
        select(RolePermission.role, RolePermission.permission).order_by(RolePermission.permission)
    ):
        permissions[role].append(permission)
    return [
        (role, permissions[role.name]) for role in session.scalars(select(Role).order_by(Role.name))
    ]


def holders(session: Session) -> dict[str, list[tuple[uuid.UUID, str | None, str | None]]]:
    """Who holds each role: the sign-in id, and the member's name and number when they are one."""
    rows = session.execute(
        select(
            UserRole.role,
            UserRole.auth_user_id,
            Member.first_name,
            Member.last_name,
            Member.member_no,
        )
        .outerjoin(Member, Member.auth_user_id == UserRole.auth_user_id)
        .order_by(Member.last_name, Member.first_name, UserRole.auth_user_id)
    )
    result: dict[str, list[tuple[uuid.UUID, str | None, str | None]]] = defaultdict(list)
    for role, user_id, first, last, number in rows:
        result[role].append((user_id, f"{first} {last}" if first else None, number))
    return result


def people(
    session: Session, search: str | None, limit: int, offset: int
) -> tuple[list[Member], int]:
    """Members who have a sign-in account, found by name, member number or email."""
    where = [Member.auth_user_id.is_not(None)]
    if search:
        pattern = _like(search.lower())
        where.append(
            or_(
                func.lower(Member.first_name + " " + Member.last_name).like(pattern, escape="\\"),
                func.lower(Member.email).like(pattern, escape="\\"),
                func.lower(Member.member_no).like(pattern, escape="\\"),
            )
        )
    query = (
        select(Member)
        .where(*where)
        .order_by(Member.last_name, Member.first_name, Member.id)
        .limit(limit)
        .offset(offset)
    )
    count = select(func.count()).select_from(Member).where(*where)
    return list(session.scalars(query)), session.scalar(count) or 0


def roles_of(session: Session, user_ids: list[uuid.UUID]) -> dict[uuid.UUID, list[str]]:
    result: dict[uuid.UUID, list[str]] = defaultdict(list)
    if user_ids:
        for user_id, role in session.execute(
            select(UserRole.auth_user_id, UserRole.role)
            .where(UserRole.auth_user_id.in_(user_ids))
            .order_by(UserRole.role)
        ):
            result[user_id].append(role)
    return result


def members_by_user(session: Session, user_ids: set[uuid.UUID]) -> dict[uuid.UUID, Member]:
    if not user_ids:
        return {}
    rows = session.scalars(select(Member).where(Member.auth_user_id.in_(user_ids)))
    return {member.auth_user_id: member for member in rows if member.auth_user_id}


def member_with_account(session: Session, user_id: uuid.UUID) -> Member | None:
    return session.scalar(select(Member).where(Member.auth_user_id == user_id))


def power_pairs(session: Session, permission: str) -> tuple[set[tuple[uuid.UUID, str]], set[str]]:
    """Who holds a power, as (person, role) pairs, and the roles that carry it."""
    carrying = set(
        session.scalars(select(RolePermission.role).where(RolePermission.permission == permission))
    )
    if not carrying:
        return set(), set()
    pairs = {
        (user_id, role)
        for user_id, role in session.execute(
            select(UserRole.auth_user_id, UserRole.role).where(UserRole.role.in_(carrying))
        )
    }
    return pairs, carrying


def add_change(session: Session, change: RoleChange) -> RoleChange:
    session.add(change)
    session.flush()
    return change


def get_change(session: Session, change_id: uuid.UUID, *, lock: bool = False) -> RoleChange | None:
    return session.get(RoleChange, change_id, with_for_update=lock, populate_existing=lock)


def page(
    session: Session, pending: bool, now: datetime, limit: int, offset: int
) -> tuple[list[RoleChange], int]:
    live = (RoleChange.status == "pending") & (RoleChange.expires_at > now)
    where = live if pending else ~live
    query = (
        select(RoleChange)
        .where(where)
        .order_by(RoleChange.requested_at.desc(), RoleChange.id)
        .limit(limit)
        .offset(offset)
    )
    count = select(func.count()).select_from(RoleChange).where(where)
    return list(session.scalars(query)), session.scalar(count) or 0


def expire_due(session: Session, now: datetime) -> list[RoleChange]:
    """Mark the requests nobody decided in time. The caller commits."""
    due = list(
        session.scalars(
            select(RoleChange)
            .where(RoleChange.status == "pending", RoleChange.expires_at <= now)
            .order_by(RoleChange.id)
            .with_for_update()
        )
    )
    for change in due:
        decide(session, change.id, "expired", None, None, now)
    return due


def decide(
    session: Session,
    change_id: uuid.UUID,
    new_status: str,
    decided_by: uuid.UUID | None,
    note: str | None,
    now: datetime,
) -> bool:
    """Move a pending request on, once. False if someone else got there first."""
    result = session.execute(
        update(RoleChange)
        .where(RoleChange.id == change_id, RoleChange.status == "pending")
        .values(status=new_status, decided_by=decided_by, decided_at=now, decision_note=note)
    )
    return result.rowcount == 1
