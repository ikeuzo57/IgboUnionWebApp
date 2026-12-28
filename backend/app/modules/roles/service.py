"""User roles: who holds which office, and the two-step way to change it.

A person asks for a change; a different person confirms it before it takes effect. A request
involves two or three people (who asked, who it is about, and for a hand over who gives the office
up) and none of them may confirm it. The number of people who can confirm never falls below two.
Every step is audited in the same transaction with ids and fixed words only: reasons and notes
live in the request itself. Roles are applied through the same grant and revoke steps the command
line uses, so those entries keep their form.
"""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.modules.auth import repository as auth_repository
from app.modules.auth import service as auth_service
from app.modules.auth.dependencies import CurrentUser
from app.modules.auth.service import record_audit
from app.modules.members.models import Member
from app.modules.roles import repository
from app.modules.roles.models import RoleChange
from app.modules.roles.schemas import (
    RoleChangeIn,
    RoleChangeOut,
    RoleChangePage,
    RoleDecisionIn,
    RoleList,
    RoleOut,
    RolePeoplePage,
    RolePerson,
    RolePersonRow,
)

READ_PERMISSIONS = ("roles.manage", "roles.confirm")
PEOPLE_PERMISSION = "roles.manage"
REQUEST_PERMISSION = "roles.manage"
DECIDE_PERMISSION = "roles.confirm"

# ADMIN is reserved and holds nothing; MEMBER comes with approval, not from this page.
UNMANAGED_ROLES = frozenset({"ADMIN", "MEMBER"})
EXPIRES_AFTER = timedelta(days=7)
# How many people must always hold each power, once that many do: two to confirm, so no change is
# ever approved by the person who asked for it, and one to ask, so the page is never left unusable.
FLOORS = {"roles.confirm": 2, "roles.manage": 1}


class NotFound(Exception):  # noqa: N818
    pass


class OwnEntry(Exception):  # noqa: N818
    """Nobody asks for, or decides, a change that involves them, or one they asked for."""


class Conflict(Exception):  # noqa: N818
    """Not possible now: already done, no longer held, expired, or someone else decided first."""


class NotAccepted(Exception):  # noqa: N818
    """An office this page does not manage, or a change that would leave too few confirmers."""


def now() -> datetime:
    return datetime.now(UTC)


def _parties(change: RoleChange) -> set[uuid.UUID]:
    return {p for p in (change.target_user_id, change.from_user_id) if p is not None}


def _person(user_id: uuid.UUID, known: dict[uuid.UUID, Member]) -> RolePerson:
    member = known.get(user_id)
    name = f"{member.first_name} {member.last_name}" if member else None
    return RolePerson(user_id=user_id, name=name, member_no=member.member_no if member else None)


# --- reading -----------------------------------------------------------------------------------


def list_roles(session: Session) -> RoleList:
    holders = repository.holders(session)
    return RoleList(
        items=[
            RoleOut(
                name=role.name,
                description=role.description,
                permissions=permissions,
                managed=role.name not in UNMANAGED_ROLES,
                holders=[
                    RolePerson(user_id=user_id, name=name, member_no=number)
                    for user_id, name, number in holders.get(role.name, [])
                ],
            )
            for role, permissions in repository.roles_with_permissions(session)
        ]
    )


def list_people(session: Session, search: str | None, limit: int, offset: int) -> RolePeoplePage:
    members, total = repository.people(session, search, limit, offset)
    held = repository.roles_of(session, [m.auth_user_id for m in members if m.auth_user_id])
    return RolePeoplePage(
        items=[
            RolePersonRow(
                user_id=m.auth_user_id,
                name=f"{m.first_name} {m.last_name}",
                member_no=m.member_no,
                email=m.email,
                roles=held.get(m.auth_user_id, []),
            )
            for m in members
            if m.auth_user_id
        ],
        total=total,
        limit=limit,
        offset=offset,
    )


def _out(change: RoleChange, user: CurrentUser, known: dict[uuid.UUID, Member], at: datetime):
    live = change.status == "pending" and change.expires_at > at
    involved = _parties(change) | {change.requested_by}
    return RoleChangeOut(
        id=change.id,
        kind=change.kind,
        role=change.role,
        status="expired" if change.status == "pending" and not live else change.status,
        target=_person(change.target_user_id, known),
        from_person=_person(change.from_user_id, known) if change.from_user_id else None,
        requested_by=_person(change.requested_by, known),
        decided_by=_person(change.decided_by, known) if change.decided_by else None,
        reason=change.reason,
        decision_note=change.decision_note,
        requested_at=change.requested_at,
        expires_at=change.expires_at,
        decided_at=change.decided_at,
        can_decide=live and DECIDE_PERMISSION in user.permissions and user.id not in involved,
        can_cancel=live
        and REQUEST_PERMISSION in user.permissions
        and user.id == change.requested_by,
    )


def _known(session: Session, changes: list[RoleChange]) -> dict[uuid.UUID, Member]:
    ids: set[uuid.UUID] = set()
    for change in changes:
        ids |= _parties(change) | {change.requested_by}
        if change.decided_by:
            ids.add(change.decided_by)
    return repository.members_by_user(session, ids)


def list_changes(
    session: Session, user: CurrentUser, pending: bool, limit: int, offset: int
) -> RoleChangePage:
    at = now()
    changes, total = repository.page(session, pending, at, limit, offset)
    known = _known(session, changes)
    return RoleChangePage(
        items=[_out(c, user, known, at) for c in changes], total=total, limit=limit, offset=offset
    )


# --- rules --------------------------------------------------------------------------------------


def _holders_after(
    session: Session, permission: str, role: str, lose: list[uuid.UUID], gain: list[uuid.UUID]
) -> tuple[int, int]:
    """How many people hold a power now, and how many would afterwards."""
    pairs, carrying = repository.power_pairs(session, permission)
    before = len({user for user, _ in pairs})
    if role in carrying:
        pairs = (pairs - {(user, role) for user in lose}) | {(user, role) for user in gain}
    return before, len({user for user, _ in pairs})


def _check(session: Session, change: RoleChangeIn | RoleChange) -> None:
    """The rules, checked when asking and again when confirming, because things move meanwhile."""
    role, kind = change.role, change.kind
    if role in UNMANAGED_ROLES or not auth_repository.role_exists(session, role):
        raise NotAccepted
    target, source = change.target_user_id, change.from_user_id
    holds = auth_repository.has_role
    lose: list[uuid.UUID] = []
    gain: list[uuid.UUID] = []
    if kind in ("grant", "handover"):
        # An office goes to a member who can sign in.
        if repository.member_with_account(session, target) is None:
            raise NotFound
        if holds(session, target, role):
            raise Conflict
        gain.append(target)
    if kind == "revoke":
        if not holds(session, target, role):
            raise Conflict
        lose.append(target)
    if kind == "handover":
        if source is None or not holds(session, source, role):
            raise Conflict
        lose.append(source)
    for permission, floor in FLOORS.items():
        before, after = _holders_after(session, permission, role, lose, gain)
        if before >= floor and after < floor:
            raise NotAccepted


def _audit(session: Session, action: str, change: RoleChange, actor: uuid.UUID | None) -> None:
    record_audit(
        session,
        actor_id=actor,
        actor_kind="user" if actor else "system",
        action=action,
        target_type="role_change",
        target_id=str(change.id),
        detail={"kind": change.kind, "role": change.role},
    )


def _sweep(session: Session) -> None:
    for change in repository.expire_due(session, now()):
        _audit(session, "role_change.expire", change, None)


# --- changing -----------------------------------------------------------------------------------


def request(session: Session, user: CurrentUser, data: RoleChangeIn) -> RoleChangeOut:
    if user.id in {data.target_user_id, data.from_user_id}:
        raise OwnEntry
    _sweep(session)
    _check(session, data)
    at = now()
    change = RoleChange(
        id=uuid.uuid4(),
        kind=data.kind,
        role=data.role,
        target_user_id=data.target_user_id,
        from_user_id=data.from_user_id,
        reason=data.reason,
        status="pending",
        requested_by=user.id,
        requested_at=at,
        expires_at=at + EXPIRES_AFTER,
    )
    try:
        repository.add_change(session, change)
    except IntegrityError:
        # The same change is already waiting.
        session.rollback()
        raise Conflict from None
    _audit(session, "role_change.request", change, user.id)
    session.commit()
    return _out(change, user, _known(session, [change]), at)


def _pending(session: Session, change_id: uuid.UUID) -> RoleChange:
    """The request, held until the transaction ends. Expired ones are marked and refused."""
    change = repository.get_change(session, change_id, lock=True)
    if change is None:
        raise NotFound
    if change.status != "pending":
        raise Conflict
    if change.expires_at <= now():
        repository.decide(session, change.id, "expired", None, None, now())
        _audit(session, "role_change.expire", change, None)
        session.commit()
        raise Conflict
    return change


def confirm(session: Session, user: CurrentUser, change_id: uuid.UUID, data: RoleDecisionIn):
    repository.serialise_role_changes(session)
    change = _pending(session, change_id)
    if user.id == change.requested_by or user.id in _parties(change):
        raise OwnEntry
    # Permissions were read before waiting for the lock, so read them again: another change may
    # have taken the power from the confirmer, or from the person who asked, in the meantime.
    if DECIDE_PERMISSION not in auth_repository.roles_and_permissions(session, user.id)[1]:
        raise OwnEntry
    if (
        REQUEST_PERMISSION
        not in auth_repository.roles_and_permissions(session, change.requested_by)[1]
    ):
        raise Conflict
    _check(session, change)
    kind = change.kind
    detail = {"change": str(change.id)}
    if kind in ("revoke", "handover"):
        giver = change.target_user_id if kind == "revoke" else change.from_user_id
        auth_service.revoke_role(session, giver, change.role, user.id, "user", detail)
    if kind in ("grant", "handover"):
        auth_service.grant_role(
            session, change.target_user_id, change.role, user.id, "user", detail
        )
    if not repository.decide(session, change.id, "confirmed", user.id, data.note, now()):
        raise Conflict
    _audit(session, "role_change.confirm", change, user.id)
    session.commit()
    session.refresh(change)
    return _out(change, user, _known(session, [change]), now())


def reject(session: Session, user: CurrentUser, change_id: uuid.UUID, data: RoleDecisionIn):
    change = _pending(session, change_id)
    if user.id == change.requested_by or user.id in _parties(change):
        raise OwnEntry
    if not data.note:
        raise NotAccepted
    if not repository.decide(session, change.id, "rejected", user.id, data.note, now()):
        raise Conflict
    _audit(session, "role_change.reject", change, user.id)
    session.commit()
    session.refresh(change)
    return _out(change, user, _known(session, [change]), now())


def cancel(session: Session, user: CurrentUser, change_id: uuid.UUID, data: RoleDecisionIn):
    change = _pending(session, change_id)
    # Only the person who asked can take a request back.
    if user.id != change.requested_by:
        raise OwnEntry
    if not repository.decide(session, change.id, "cancelled", user.id, data.note, now()):
        raise Conflict
    _audit(session, "role_change.cancel", change, user.id)
    session.commit()
    session.refresh(change)
    return _out(change, user, _known(session, [change]), now())
