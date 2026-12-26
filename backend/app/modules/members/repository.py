import uuid
from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session

from app.modules.members.models import Member, MemberChange, MemberStatus
from app.modules.new_membership.models import NewMembership


def _like(text: str) -> str:
    """The text as a literal inside a LIKE pattern."""
    escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def page(
    session: Session, statuses: Sequence[str] | None, search: str | None, limit: int, offset: int
) -> tuple[list[Member], int]:
    where = []
    if statuses is not None:
        where.append(Member.status.in_(statuses))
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
        .order_by(Member.joined_at.desc(), Member.id)
        .limit(limit)
        .offset(offset)
    )
    count = select(func.count()).select_from(Member).where(*where)
    return list(session.scalars(query)), session.scalar(count) or 0


def get(session: Session, member_id: uuid.UUID) -> Member | None:
    return session.get(Member, member_id)


def lock(session: Session, member_id: uuid.UUID) -> Member | None:
    """The member, held until the transaction ends: money for them is entered one at a time."""
    return session.get(Member, member_id, with_for_update=True, populate_existing=True)


def create_from_application(session: Session, application: NewMembership) -> Member:
    """The member for an approved application. The database gives the number."""
    member = Member(
        application_id=application.id,
        first_name=application.first_name,
        last_name=application.last_name,
        email=application.email,
        phone=application.phone,
        marital_status=application.marital_status,
        birth_month=application.birth_month,
        birth_day=application.birth_day,
    )
    session.add(member)
    session.flush()
    return member


def deactivate_for_application(session: Session, application_id: uuid.UUID) -> uuid.UUID | None:
    """Make the application's member inactive. Returns their id, or None if nothing changed."""
    statement = (
        update(Member)
        .where(Member.application_id == application_id, Member.status == MemberStatus.ACTIVE)
        .values(status=MemberStatus.INACTIVE, updated_at=func.now())
        .returning(Member.id)
        .execution_options(synchronize_session="fetch")
    )
    return session.execute(statement).scalar()


def change_status(session: Session, member_id: uuid.UUID, seen: str, new: str) -> bool:
    """Change the status only if it is still the one the officer saw (one statement)."""
    statement = (
        update(Member)
        .where(Member.id == member_id, Member.status == seen)
        .values(status=new, updated_at=func.now())
        .returning(Member.id)
        .execution_options(synchronize_session="fetch")
    )
    return session.execute(statement).first() is not None


def change_marital_status(
    session: Session, member_id: uuid.UUID, seen: str | None, new: str
) -> bool:
    """Change marital status only if it is still what the officer saw (one statement)."""
    matches = Member.marital_status.is_(None) if seen is None else Member.marital_status == seen
    statement = (
        update(Member)
        .where(Member.id == member_id, matches)
        .values(marital_status=new, updated_at=func.now())
        .returning(Member.id)
        .execution_options(synchronize_session="fetch")
    )
    return session.execute(statement).first() is not None


def count_active(session: Session) -> int:
    query = select(func.count()).select_from(Member).where(Member.status == MemberStatus.ACTIVE)
    return session.scalar(query) or 0


# How much history one record shows; it only bounds the answer.
MAX_HISTORY = 50


def add_change(session: Session, member_id: uuid.UUID, actor_id: uuid.UUID, kind: str, note: str):
    # The time comes from here rather than the database, whose clock stands still inside one
    # transaction: two changes made together must still be told apart.
    session.add(
        MemberChange(
            member_id=member_id,
            actor_id=actor_id,
            kind=kind,
            note=note,
            created_at=datetime.now(UTC),
        )
    )


def changes(session: Session, member_id: uuid.UUID) -> list[MemberChange]:
    query = (
        select(MemberChange)
        .where(MemberChange.member_id == member_id)
        .order_by(MemberChange.created_at.desc(), MemberChange.id)
        .limit(MAX_HISTORY)
    )
    return list(session.scalars(query))


def application_status(session: Session, application_id: uuid.UUID) -> str | None:
    return session.scalar(select(NewMembership.status).where(NewMembership.id == application_id))
