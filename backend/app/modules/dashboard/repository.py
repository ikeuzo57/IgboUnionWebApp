"""Read-only counts and totals for the dashboard, computed in the database."""

import uuid
from datetime import date, datetime

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from app.modules.attendance.models import AttendanceRecord, Meeting
from app.modules.auth.models import AuditLog
from app.modules.dues import repository as dues
from app.modules.dues.models import Obligation, Payment, PaymentLine
from app.modules.events.models import PUBLIC_STATUSES, Event
from app.modules.gallery.models import Gallery
from app.modules.members.models import Member
from app.modules.sponsors.models import Sponsor


def active_members(session: Session) -> int:
    return (
        session.scalar(select(func.count()).select_from(Member).where(Member.status == "active"))
        or 0
    )


def joined_between(session: Session, start: datetime, end: datetime) -> int:
    query = (
        select(func.count())
        .select_from(Member)
        .where(Member.joined_at >= start, Member.joined_at < end)
    )
    return session.scalar(query) or 0


def collected(session: Session, status: str, first: date, last: date) -> int:
    """Payment lines of payments received in the range, in this status, that no approved reversal
    has taken back."""
    lines = (
        dues.counted_lines(status)
        .where(Payment.received_on >= first, Payment.received_on <= last)
        .subquery()
    )
    return int(session.scalar(select(func.coalesce(func.sum(lines.c.amount_cents), 0))) or 0)


def charged(session: Session, start: datetime, end: datetime) -> tuple[int, int]:
    """(total charged in the range, how many different members were charged)."""
    query = select(
        func.coalesce(func.sum(Obligation.amount_cents), 0),
        func.count(func.distinct(Obligation.member_id)),
    ).where(Obligation.created_at >= start, Obligation.created_at < end)
    total, people = session.execute(query).one()
    return int(total), int(people)


def people_waiting(session: Session, first: date, last: date) -> int:
    """How many different members have a payment in the range that is waiting for approval."""
    lines = (
        dues.counted_lines("pending")
        .where(Payment.received_on >= first, Payment.received_on <= last)
        .subquery()
    )
    return int(session.scalar(select(func.count(func.distinct(lines.c.member_id)))) or 0)


def joined_per_month(session: Session, before: datetime) -> list[tuple[str, int]]:
    """How many members joined in each St. Louis month before `before`, from one grouped query."""
    month = func.to_char(func.timezone("America/Chicago", Member.joined_at), "YYYY-MM")
    rows = session.execute(
        select(month, func.count()).where(Member.joined_at < before).group_by(month).order_by(month)
    ).all()
    return [(row[0], int(row[1])) for row in rows]


def _held(start: datetime, end: datetime, now: datetime) -> list:
    return [
        Meeting.status == "scheduled",
        Meeting.starts_at >= start,
        Meeting.starts_at < end,
        Meeting.starts_at <= now,
    ]


def meetings_held(session: Session, start: datetime, end: datetime, now: datetime) -> int:
    query = select(func.count()).select_from(Meeting).where(*_held(start, end, now))
    return session.scalar(query) or 0


def marks(session: Session, start: datetime, end: datetime, now: datetime) -> tuple[int, int]:
    """(entries marked, of which present) at the meetings held in the range."""
    query = (
        select(func.count(), func.count().filter(AttendanceRecord.status == "present"))
        .select_from(AttendanceRecord)
        .join(Meeting, Meeting.id == AttendanceRecord.meeting_id)
        .where(*_held(start, end, now))
    )
    row = session.execute(query).one()
    return int(row[0]), int(row[1])


def best_meetings(
    session: Session, start: datetime, end: datetime, now: datetime, limit: int
) -> list[tuple[Meeting, int]]:
    present = func.count().filter(AttendanceRecord.status == "present")
    query: Select = (
        select(Meeting, present)
        .join(AttendanceRecord, AttendanceRecord.meeting_id == Meeting.id)
        .where(*_held(start, end, now))
        .group_by(Meeting.id)
        .having(present > 0)
        .order_by(present.desc(), Meeting.starts_at.desc(), Meeting.id)
        .limit(limit)
    )
    return [(row[0], int(row[1])) for row in session.execute(query)]


def events_held(session: Session, start: datetime, end: datetime, now: datetime) -> int:
    query = (
        select(func.count())
        .select_from(Event)
        .where(
            Event.status.in_(PUBLIC_STATUSES),
            Event.ends_at >= start,
            Event.ends_at < end,
            Event.ends_at <= now,
        )
    )
    return session.scalar(query) or 0


def sponsors_showing(session: Session, day: date) -> int:
    from app.modules.sponsors import repository as sponsors

    return sponsors.count_showing(session, day)


# --- recent activity --------------------------------------------------------------------------


def recent_payments(session: Session, limit: int):
    """The latest approved payments (not reversed), whatever the date range: who, when it counted,
    how much was paid. Only the newest few are ever returned, so stepping through dates cannot walk
    back into a member's history."""
    total = func.sum(PaymentLine.amount_cents)
    when = func.coalesce(Payment.decided_at, Payment.created_at)
    query = (
        select(when, Member.first_name, Member.last_name, total)
        .join(PaymentLine, PaymentLine.payment_id == Payment.id)
        .join(Member, Member.id == Payment.member_id)
        .where(
            Payment.kind == "payment",
            Payment.status == "approved",
            dues._not_reversed(),
        )
        .group_by(Payment.id, Member.id)
        .order_by(when.desc())
        .limit(limit)
    )
    return [(row[0], row[1], row[2], int(row[3])) for row in session.execute(query)]


def recent_members(session: Session, limit: int):
    query = (
        select(Member.joined_at, Member.first_name, Member.last_name)
        .order_by(Member.joined_at.desc())
        .limit(limit)
    )
    return [(row[0], row[1], row[2]) for row in session.execute(query)]


def recent_registers(session: Session, now: datetime, limit: int):
    """The latest meetings held that have at least one entry marked."""
    query = (
        select(Meeting.starts_at, Meeting.title)
        .where(Meeting.status == "scheduled", Meeting.starts_at <= now)
        .where(
            select(AttendanceRecord.id).where(AttendanceRecord.meeting_id == Meeting.id).exists()
        )
        .order_by(Meeting.starts_at.desc())
        .limit(limit)
    )
    return [(row[0], row[1]) for row in session.execute(query)]


# What each publish entry points at, the title, and whether the thing is still public now.
PUBLISH_TARGETS = {
    "event.publish": ("event", Event, Event.title, Event.status.in_(PUBLIC_STATUSES)),
    "gallery.publish": ("album", Gallery, Gallery.title, Gallery.status == "published"),
    "sponsor.publish": ("sponsor", Sponsor, Sponsor.name, Sponsor.is_published),
}


def recent_publications(session: Session, limit: int):
    """The latest events, albums and sponsors published (from the audit log) that are still public,
    each once, with its title."""
    rows = session.execute(
        select(AuditLog.occurred_at, AuditLog.action, AuditLog.target_id)
        .where(AuditLog.action.in_(list(PUBLISH_TARGETS)))
        .order_by(AuditLog.occurred_at.desc())
        .limit(limit * 4)
    ).all()
    found = []
    seen: set[tuple[str, str]] = set()
    for occurred, action, target in rows:
        kind, model, title, still_public = PUBLISH_TARGETS[action]
        try:
            ident = uuid.UUID(target)
        except ValueError:
            continue
        if (kind, target) in seen:
            continue
        seen.add((kind, target))
        name = session.scalar(select(title).where(model.id == ident, still_public))
        if name is not None:
            found.append((occurred, kind, name))
        if len(found) == limit:
            break
    return found
