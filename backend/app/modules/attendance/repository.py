import uuid
from datetime import datetime

from sqlalchemy import Select, and_, func, select
from sqlalchemy.orm import Session

from app.modules.attendance.models import AttendanceAdjustment, AttendanceRecord, Meeting
from app.modules.members.models import Member


def _like(text: str) -> str:
    escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def _counts(session_status: str):
    return func.count().filter(AttendanceRecord.status == session_status)


def create_meeting(
    session: Session, title: str, starts_at: datetime, place: str, created_by: uuid.UUID
) -> Meeting:
    meeting = Meeting(title=title, starts_at=starts_at, place=place, created_by=created_by)
    session.add(meeting)
    session.flush()
    return meeting


def lock_meeting(session: Session, meeting_id: uuid.UUID) -> Meeting | None:
    """The meeting, held until the transaction ends so a register and an edit cannot cross."""
    return session.get(Meeting, meeting_id, with_for_update=True, populate_existing=True)


def get_meeting(session: Session, meeting_id: uuid.UUID) -> Meeting | None:
    return session.get(Meeting, meeting_id)


def has_records(session: Session, meeting_id: uuid.UUID) -> bool:
    query = select(AttendanceRecord.id).where(AttendanceRecord.meeting_id == meeting_id).limit(1)
    return session.scalar(query) is not None


def meetings_in(
    session: Session, start: datetime, end: datetime
) -> list[tuple[Meeting, int, int, int, int]]:
    """Meetings starting in [start, end), newest first, with how many were marked of each kind."""
    marked = (
        select(
            AttendanceRecord.meeting_id.label("meeting_id"),
            func.count().label("marked"),
            _counts("present").label("present"),
            _counts("excused").label("excused"),
            _counts("absent").label("absent"),
        )
        .group_by(AttendanceRecord.meeting_id)
        .subquery()
    )
    query = (
        select(
            Meeting,
            func.coalesce(marked.c.marked, 0),
            func.coalesce(marked.c.present, 0),
            func.coalesce(marked.c.excused, 0),
            func.coalesce(marked.c.absent, 0),
        )
        .outerjoin(marked, marked.c.meeting_id == Meeting.id)
        .where(Meeting.starts_at >= start, Meeting.starts_at < end)
        .order_by(Meeting.starts_at.desc(), Meeting.id)
    )
    return [tuple(row) for row in session.execute(query)]  # type: ignore[misc]


def meeting_counts(session: Session, meeting_id: uuid.UUID) -> tuple[int, int, int]:
    row = session.execute(
        select(_counts("present"), _counts("excused"), _counts("absent")).where(
            AttendanceRecord.meeting_id == meeting_id
        )
    ).one()
    return row[0], row[1], row[2]


def register(session: Session, meeting_id: uuid.UUID) -> list[tuple[Member, str | None]]:
    """Every active member, and anyone already marked, with the saved status if there is one."""
    query = (
        select(Member, AttendanceRecord.status)
        .outerjoin(
            AttendanceRecord,
            and_(
                AttendanceRecord.member_id == Member.id, AttendanceRecord.meeting_id == meeting_id
            ),
        )
        .where((Member.status == "active") | (AttendanceRecord.id.is_not(None)))
        .order_by(func.lower(Member.last_name), func.lower(Member.first_name), Member.id)
    )
    return [(row[0], row[1]) for row in session.execute(query)]


def members_by_id(session: Session, ids: list[uuid.UUID]) -> dict[uuid.UUID, Member]:
    rows = session.scalars(select(Member).where(Member.id.in_(ids)))
    return {member.id: member for member in rows}


def existing_statuses(
    session: Session, meeting_id: uuid.UUID, ids: list[uuid.UUID]
) -> dict[uuid.UUID, str]:
    query = select(AttendanceRecord.member_id, AttendanceRecord.status).where(
        AttendanceRecord.meeting_id == meeting_id, AttendanceRecord.member_id.in_(ids)
    )
    return {row[0]: row[1] for row in session.execute(query)}


def add_records(
    session: Session,
    meeting_id: uuid.UUID,
    entries: list[tuple[uuid.UUID, str]],
    recorded_by: uuid.UUID,
    recorded_at: datetime,
) -> None:
    session.add_all(
        AttendanceRecord(
            meeting_id=meeting_id,
            member_id=member_id,
            status=status,
            recorded_by=recorded_by,
            recorded_at=recorded_at,
        )
        for member_id, status in entries
    )
    session.flush()


def record_for(
    session: Session, meeting_id: uuid.UUID, member_id: uuid.UUID
) -> AttendanceRecord | None:
    query = (
        select(AttendanceRecord)
        .where(AttendanceRecord.meeting_id == meeting_id, AttendanceRecord.member_id == member_id)
        .with_for_update()
    )
    return session.scalar(query)


def add_adjustment(
    session: Session,
    record_id: uuid.UUID,
    old: str,
    new: str,
    reason: str,
    changed_by: uuid.UUID,
    changed_at: datetime,
) -> None:
    session.add(
        AttendanceAdjustment(
            record_id=record_id,
            old_status=old,
            new_status=new,
            reason=reason,
            changed_by=changed_by,
            changed_at=changed_at,
        )
    )
    session.flush()


def _year_records(start: datetime, end: datetime):
    return (
        select(
            AttendanceRecord.member_id.label("member_id"), AttendanceRecord.status.label("status")
        )
        .join(Meeting, Meeting.id == AttendanceRecord.meeting_id)
        .where(
            Meeting.status == "scheduled",
            Meeting.starts_at >= start,
            Meeting.starts_at < end,
        )
        .subquery()
    )


def member_counts(
    session: Session,
    start: datetime,
    end: datetime,
    search: str | None,
    below: int | None,
    limit: int,
    offset: int,
) -> tuple[list[tuple[Member, int, int, int]], int]:
    year = _year_records(start, end)
    present = func.count().filter(year.c.status == "present")
    excused = func.count().filter(year.c.status == "excused")
    absent = func.count().filter(year.c.status == "absent")
    where = [Member.status == "active"]
    if search:
        pattern = _like(search.lower())
        where.append(
            func.lower(Member.first_name + " " + Member.last_name).like(pattern, escape="\\")
            | func.lower(Member.member_no).like(pattern, escape="\\")
        )
    grouped: Select = (
        select(Member, present, excused, absent)
        .outerjoin(year, year.c.member_id == Member.id)
        .where(*where)
        .group_by(Member.id)
    )
    if below is not None:
        grouped = grouped.having(present < below)
    page = (
        grouped.order_by(func.lower(Member.last_name), func.lower(Member.first_name), Member.id)
        .limit(limit)
        .offset(offset)
    )
    total = session.scalar(select(func.count()).select_from(grouped.subquery())) or 0
    return [(row[0], row[1], row[2], row[3]) for row in session.execute(page)], total


def member_history(
    session: Session, member_id: uuid.UUID, start: datetime, end: datetime
) -> list[tuple[Meeting, str | None]]:
    """Every meeting held that year (cancelled ones left out) with the member's status, if any."""
    query = (
        select(Meeting, AttendanceRecord.status)
        .outerjoin(
            AttendanceRecord,
            and_(
                AttendanceRecord.meeting_id == Meeting.id, AttendanceRecord.member_id == member_id
            ),
        )
        .where(
            Meeting.status == "scheduled",
            Meeting.starts_at >= start,
            Meeting.starts_at < end,
            Meeting.starts_at <= func.now(),
        )
        .order_by(Meeting.starts_at.desc(), Meeting.id)
    )
    return [(row[0], row[1]) for row in session.execute(query)]


def member_adjustments(
    session: Session, member_id: uuid.UUID, start: datetime, end: datetime
) -> list[tuple[AttendanceAdjustment, Meeting]]:
    query = (
        select(AttendanceAdjustment, Meeting)
        .join(AttendanceRecord, AttendanceRecord.id == AttendanceAdjustment.record_id)
        .join(Meeting, Meeting.id == AttendanceRecord.meeting_id)
        .where(
            AttendanceRecord.member_id == member_id,
            Meeting.starts_at >= start,
            Meeting.starts_at < end,
        )
        .order_by(AttendanceAdjustment.changed_at.desc(), AttendanceAdjustment.id)
    )
    return [(row[0], row[1]) for row in session.execute(query)]
