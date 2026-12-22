"""Officers reading and maintaining member records.

Every list, read and change is audited in the same transaction. Audit entries hold ids and
fixed words only: never a name, an address, a birthday, a marital status or a note.
"""

import unicodedata
import uuid

from sqlalchemy.orm import Session

from app.modules.auth.dependencies import CurrentUser
from app.modules.auth.service import record_audit
from app.modules.members import repository
from app.modules.members.models import Member
from app.modules.members.schemas import (
    ListView,
    MemberChangeOut,
    MemberDetail,
    MemberMaritalOut,
    MemberPage,
    MemberStatusOut,
    MemberSummary,
)

READ_PERMISSIONS = ("members.read", "view.all")
CHANGE_PERMISSIONS = ("members.approve", "approvals.backup")

VIEWS: dict[str, tuple[str, ...] | None] = {
    "active": ("active",),
    "inactive": ("inactive",),
    "all": None,
}


class NotFound(Exception):  # noqa: N818
    pass


class Conflict(Exception):  # noqa: N818
    """The record is no longer as the officer saw it."""


class OwnRecord(Exception):  # noqa: N818
    """Nobody changes their own record."""


def is_own(user: CurrentUser, member: Member) -> bool:
    if member.auth_user_id is not None and member.auth_user_id == user.id:
        return True
    # Without an address to compare, assume it could be theirs.
    if not user.email:
        return True
    return unicodedata.normalize("NFKC", user.email).lower() == member.email


def may_change(user: CurrentUser) -> bool:
    return bool(user.permissions & set(CHANGE_PERMISSIONS))


def _summary(member: Member) -> dict:
    return {name: getattr(member, name) for name in MemberSummary.model_fields}


def _audit(
    session: Session,
    user: CurrentUser,
    action: str,
    target_id: str,
    detail: dict | None = None,
    target_type: str = "member",
) -> None:
    record_audit(
        session,
        actor_id=user.id,
        actor_kind="user",
        action=f"member.{action}",
        target_type=target_type,
        target_id=target_id,
        detail=detail,
    )


def list_members(
    session: Session, user: CurrentUser, view: ListView, search: str | None, limit: int, offset: int
) -> MemberPage:
    rows, total = repository.page(session, VIEWS[view], search, limit, offset)
    result = MemberPage(
        items=[MemberSummary(**_summary(row)) for row in rows],
        total=total,
        limit=limit,
        offset=offset,
    )
    # The search words are not recorded: they may be a name or an address. Only that one was used.
    detail: dict = {"ids": [str(row.id) for row in rows]}
    if search:
        detail["searched"] = True
    _audit(
        session,
        user,
        "list",
        view,
        detail,
        target_type="member_list",
    )
    session.commit()
    return result


def read(session: Session, user: CurrentUser, member_id: uuid.UUID) -> MemberDetail:
    member = repository.get(session, member_id)
    if member is None:
        raise NotFound
    own = is_own(user, member)
    result = MemberDetail(
        **_summary(member),
        phone=member.phone,
        birth_month=member.birth_month,
        birth_day=member.birth_day,
        has_account=member.auth_user_id is not None,
        can_change=may_change(user) and not own,
        is_own=own,
        history=[
            MemberChangeOut.model_validate(row) for row in repository.changes(session, member_id)
        ],
    )
    _audit(session, user, "read", str(member_id))
    session.commit()
    return result


def _backup(user: CurrentUser) -> dict | None:
    # The President or Vice President acting in place of the Treasurer or Financial Secretary.
    return None if "members.approve" in user.permissions else {"backup": True}


def _checked(session: Session, user: CurrentUser, member_id: uuid.UUID) -> Member:
    member = repository.get(session, member_id)
    if member is None:
        raise NotFound
    if is_own(user, member):
        raise OwnRecord
    return member


def set_status(
    session: Session, user: CurrentUser, member_id: uuid.UUID, seen: str, new: str, note: str
) -> MemberStatusOut:
    member = _checked(session, user, member_id)
    if seen == new:
        session.rollback()
        raise Conflict
    # Bringing someone back is only for a membership that still stands: a rejected application
    # stays rejected.
    still_approved = repository.application_status(session, member.application_id) == "approved"
    if new == "active" and not still_approved:
        session.rollback()
        raise Conflict
    if not repository.change_status(session, member_id, seen, new):
        session.rollback()
        raise Conflict
    repository.add_change(session, member_id, user.id, "status", note)
    detail = {"from": seen, "to": new, **(_backup(user) or {})}
    _audit(session, user, "status", str(member_id), detail)
    session.commit()
    return MemberStatusOut(status=new)  # type: ignore[arg-type]


def set_marital_status(
    session: Session,
    user: CurrentUser,
    member_id: uuid.UUID,
    seen: str | None,
    new: str,
    note: str,
) -> MemberMaritalOut:
    _checked(session, user, member_id)
    if seen == new or not repository.change_marital_status(session, member_id, seen, new):
        session.rollback()
        raise Conflict
    repository.add_change(session, member_id, user.id, "marital_status", note)
    # Only that it changed: the old and new values are personal data.
    _audit(session, user, "marital_status", str(member_id), _backup(user))
    session.commit()
    return MemberMaritalOut(marital_status=new)  # type: ignore[arg-type]
