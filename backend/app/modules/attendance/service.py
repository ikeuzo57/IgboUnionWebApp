"""Officers keeping the Union's meetings and the register of who came.

Every list, read and change is audited in the same transaction. Audit entries hold ids and fixed
words only: never a title, a place, a name, a reason or a search word.
"""

import uuid
from datetime import UTC, date, datetime

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.modules.attendance import repository
from app.modules.attendance.models import Meeting
from app.modules.attendance.rates import MEETINGS_PER_YEAR
from app.modules.attendance.schemas import (
    FIRST_YEAR,
    LAST_YEAR,
    AttendanceAdjustmentOut,
    AttendanceCounts,
    AttendedMeeting,
    CorrectionSaved,
    MeetingDetail,
    MeetingIn,
    MeetingList,
    MeetingSummary,
    MemberAttendance,
    MemberCountsPage,
    MemberCountsRow,
    RegisterIn,
    RegisterRow,
    RegisterSaved,
)
from app.modules.auth.dependencies import CurrentUser
from app.modules.auth.service import record_audit
from app.modules.events.service import LOCAL_ZONE
from app.modules.members import repository as members

READ_PERMISSIONS = ("attendance.manage", "view.all")
MANAGE_PERMISSION = "attendance.manage"


class NotFound(Exception):  # noqa: N818
    pass


class Conflict(Exception):  # noqa: N818
    """The record is no longer as the officer saw it, or this is not allowed now."""


class BadYear(Exception):  # noqa: N818
    pass


def _now() -> datetime:
    return datetime.now(UTC)


def current_year() -> int:
    return datetime.now(LOCAL_ZONE).year


def year_window(year: int | None) -> tuple[int, datetime, datetime]:
    year = current_year() if year is None else year
    if not FIRST_YEAR <= year <= LAST_YEAR:
        raise BadYear
    start = datetime.combine(date(year, 1, 1), datetime.min.time(), tzinfo=LOCAL_ZONE)
    end = datetime.combine(date(year + 1, 1, 1), datetime.min.time(), tzinfo=LOCAL_ZONE)
    return year, start, end


def _audit(
    session: Session,
    user: CurrentUser,
    action: str,
    target_type: str,
    target_id: str,
    detail: dict | None = None,
) -> None:
    record_audit(
        session,
        actor_id=user.id,
        actor_kind="user",
        action=f"attendance.{action}",
        target_type=target_type,
        target_id=target_id,
        detail=detail,
    )


def _started(meeting: Meeting) -> bool:
    return meeting.starts_at <= _now()


def list_meetings(session: Session, user: CurrentUser, year: int | None) -> MeetingList:
    year, start, end = year_window(year)
    rows = repository.meetings_in(session, start, end)
    result = MeetingList(
        year=year,
        items=[
            MeetingSummary(
                id=meeting.id,
                title=meeting.title,
                starts_at=meeting.starts_at,
                place=meeting.place,
                status=meeting.status,  # type: ignore[arg-type]
                marked=marked,
                counts=AttendanceCounts(present=present, excused=excused, absent=absent),
            )
            for meeting, marked, present, excused, absent in rows
        ],
    )
    _audit(
        session,
        user,
        "meeting.list",
        "meeting_list",
        str(year),
        {"ids": [str(meeting.id) for meeting, *_ in rows]},
    )
    session.commit()
    return result


def create_meeting(session: Session, user: CurrentUser, data: MeetingIn) -> MeetingSummary:
    meeting = repository.create_meeting(session, data.title, data.starts_at, data.place, user.id)
    _audit(session, user, "meeting.create", "meeting", str(meeting.id))
    result = MeetingSummary(
        id=meeting.id,
        title=meeting.title,
        starts_at=meeting.starts_at,
        place=meeting.place,
        status="scheduled",
        marked=0,
        counts=AttendanceCounts(present=0, excused=0, absent=0),
    )
    session.commit()
    return result


def _detail(session: Session, meeting: Meeting) -> MeetingDetail:
    present, excused, absent = repository.meeting_counts(session, meeting.id)
    rows = repository.register(session, meeting.id)
    scheduled = meeting.status == "scheduled"
    return MeetingDetail(
        id=meeting.id,
        title=meeting.title,
        starts_at=meeting.starts_at,
        place=meeting.place,
        status=meeting.status,  # type: ignore[arg-type]
        cancel_reason=meeting.cancel_reason,
        can_take_register=scheduled and _started(meeting),
        can_edit=scheduled and present + excused + absent == 0,
        counts=AttendanceCounts(present=present, excused=excused, absent=absent),
        entries=[
            RegisterRow(
                member_id=member.id,
                member_no=member.member_no,
                first_name=member.first_name,
                last_name=member.last_name,
                member_status=member.status,  # type: ignore[arg-type]
                status=status,  # type: ignore[arg-type]
            )
            for member, status in rows
        ],
    )


def read_meeting(session: Session, user: CurrentUser, meeting_id: uuid.UUID) -> MeetingDetail:
    meeting = repository.get_meeting(session, meeting_id)
    if meeting is None:
        raise NotFound
    result = _detail(session, meeting)
    _audit(
        session,
        user,
        "meeting.read",
        "meeting",
        str(meeting_id),
        {"members": len(result.entries)},
    )
    session.commit()
    return result


def update_meeting(
    session: Session, user: CurrentUser, meeting_id: uuid.UUID, data: MeetingIn
) -> MeetingDetail:
    meeting = repository.lock_meeting(session, meeting_id)
    if meeting is None:
        raise NotFound
    if meeting.status != "scheduled" or repository.has_records(session, meeting_id):
        session.rollback()
        raise Conflict
    changed = [
        name
        for name, value in (
            ("title", data.title),
            ("starts_at", data.starts_at),
            ("place", data.place),
        )
        if getattr(meeting, name) != value
    ]
    meeting.title = data.title
    meeting.starts_at = data.starts_at
    meeting.place = data.place
    session.flush()
    # Which fields, by their fixed names: never what they held.
    _audit(session, user, "meeting.update", "meeting", str(meeting_id), {"changed": changed})
    result = _detail(session, meeting)
    session.commit()
    return result


def cancel_meeting(
    session: Session, user: CurrentUser, meeting_id: uuid.UUID, reason: str
) -> MeetingDetail:
    meeting = repository.lock_meeting(session, meeting_id)
    if meeting is None:
        raise NotFound
    if meeting.status != "scheduled" or repository.has_records(session, meeting_id):
        session.rollback()
        raise Conflict
    meeting.status = "cancelled"
    meeting.cancel_reason = reason
    session.flush()
    _audit(session, user, "meeting.cancel", "meeting", str(meeting_id))
    result = _detail(session, meeting)
    session.commit()
    return result


def save_register(
    session: Session, user: CurrentUser, meeting_id: uuid.UUID, data: RegisterIn
) -> RegisterSaved:
    """Save the statuses of members not yet marked. Changing a saved status is a correction."""
    meeting = repository.lock_meeting(session, meeting_id)
    if meeting is None:
        raise NotFound
    if meeting.status != "scheduled" or not _started(meeting):
        session.rollback()
        raise Conflict
    ids = [entry.member_id for entry in data.entries]
    found = repository.members_by_id(session, ids)
    if len(found) != len(ids):
        session.rollback()
        raise NotFound
    saved = repository.existing_statuses(session, meeting_id, ids)
    new: list[tuple[uuid.UUID, str]] = []
    for entry in data.entries:
        if entry.member_id in saved:
            # Already marked: the same status changes nothing; another one needs a correction.
            if saved[entry.member_id] != entry.status:
                session.rollback()
                raise Conflict
            continue
        if found[entry.member_id].status != "active":
            session.rollback()
            raise Conflict
        new.append((entry.member_id, entry.status))
    if new:
        try:
            repository.add_records(session, meeting_id, new, user.id, _now())
        except IntegrityError:
            # Someone marked the same member at the same moment.
            session.rollback()
            raise Conflict from None
    _audit(
        session,
        user,
        "register",
        "meeting",
        str(meeting_id),
        {"saved": len(new), "unchanged": len(ids) - len(new)},
    )
    session.commit()
    return RegisterSaved(saved=len(new), unchanged=len(ids) - len(new))


def correct(
    session: Session,
    user: CurrentUser,
    meeting_id: uuid.UUID,
    member_id: uuid.UUID,
    seen: str,
    new: str,
    reason: str,
) -> CorrectionSaved:
    meeting = repository.lock_meeting(session, meeting_id)
    if meeting is None:
        raise NotFound
    record = repository.record_for(session, meeting_id, member_id)
    if record is None:
        session.rollback()
        raise NotFound
    if meeting.status != "scheduled" or seen == new:
        session.rollback()
        raise Conflict
    # Held by the lock above, so the status cannot change between this check and the adjustment.
    # The database applies the adjustment to the record itself.
    if record.status != seen:
        session.rollback()
        raise Conflict
    repository.add_adjustment(session, record.id, seen, new, reason, user.id, _now())
    # Only the two statuses: the reason is for officers.
    _audit(
        session,
        user,
        "correct",
        "meeting",
        str(meeting_id),
        {"member": str(member_id), "from": seen, "to": new},
    )
    session.commit()
    return CorrectionSaved(status=new)  # type: ignore[arg-type]


def list_members(
    session: Session,
    user: CurrentUser,
    year: int | None,
    search: str | None,
    below: int | None,
    limit: int,
    offset: int,
) -> MemberCountsPage:
    year, start, end = year_window(year)
    rows, total = repository.member_counts(session, start, end, search, below, limit, offset)
    result = MemberCountsPage(
        year=year,
        per_year=MEETINGS_PER_YEAR,
        items=[
            MemberCountsRow(
                id=member.id,
                member_no=member.member_no,
                first_name=member.first_name,
                last_name=member.last_name,
                present=present,
                excused=excused,
                absent=absent,
            )
            for member, present, excused, absent in rows
        ],
        total=total,
        limit=limit,
        offset=offset,
    )
    detail: dict = {"ids": [str(row.id) for row in result.items]}
    if search:
        detail["searched"] = True
    if below is not None:
        detail["filtered"] = True
    _audit(session, user, "list", "attendance_list", str(year), detail)
    session.commit()
    return result


def read_member(
    session: Session, user: CurrentUser, member_id: uuid.UUID, year: int | None
) -> MemberAttendance:
    year, start, end = year_window(year)
    member = members.get(session, member_id)
    if member is None:
        raise NotFound
    history = repository.member_history(session, member_id, start, end)
    statuses = [status for _, status in history]
    result = MemberAttendance(
        year=year,
        per_year=MEETINGS_PER_YEAR,
        member_id=member.id,
        member_no=member.member_no,
        first_name=member.first_name,
        last_name=member.last_name,
        member_status=member.status,  # type: ignore[arg-type]
        present=statuses.count("present"),
        excused=statuses.count("excused"),
        absent=statuses.count("absent"),
        meetings=[
            AttendedMeeting(
                meeting_id=meeting.id,
                title=meeting.title,
                starts_at=meeting.starts_at,
                status=status,  # type: ignore[arg-type]
            )
            for meeting, status in history
        ],
        adjustments=[
            AttendanceAdjustmentOut(
                meeting_id=meeting.id,
                title=meeting.title,
                old_status=adjustment.old_status,  # type: ignore[arg-type]
                new_status=adjustment.new_status,  # type: ignore[arg-type]
                reason=adjustment.reason,
                changed_at=adjustment.changed_at,
            )
            for adjustment, meeting in repository.member_adjustments(session, member_id, start, end)
        ],
    )
    _audit(session, user, "read", "member", str(member_id), {"year": year})
    session.commit()
    return result
