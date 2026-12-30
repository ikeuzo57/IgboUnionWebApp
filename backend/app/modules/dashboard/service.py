"""The Executive Dashboard: what leadership reads at a glance. Everything is a total or a short
line. The Union's days and months are St. Louis ones, whatever the server's clock says."""

from datetime import UTC, date, datetime, time, timedelta

from sqlalchemy.orm import Session

from app.modules.dashboard import repository
from app.modules.dashboard.schemas import (
    Activity,
    AttendanceCard,
    BestMeeting,
    Dashboard,
    DuesCard,
    GrowthPoint,
    MembersCard,
    Range,
)
from app.modules.events.service import LOCAL_ZONE

FIRST_DAY = date(2000, 1, 1)
MAX_SPAN_DAYS = 3660
# The range may end at most a year ahead (a year's end is a sensible end for "this year").
MAX_DAYS_AHEAD = 366
MAX_MONTHS = 60
BEST_MEETINGS = 5
ACTIVITIES = 10
# What was charged, and what waits for approval, is shown only when at least this many members are
# in it: the total for one or two people shows what they owe.
MIN_PEOPLE = 5


class BadRange(Exception):  # noqa: N818
    pass


def _midnight(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=LOCAL_ZONE)


def _next_month(day: date) -> date:
    return date(day.year + day.month // 12, day.month % 12 + 1, 1)


def _person(first: str, last: str) -> str:
    """First name and last initial, as the prototype shows ("John N.")."""
    return f"{first} {last[:1].upper()}." if last else first


def _percent(part: int, whole: int) -> int | None:
    return round(part * 100 / whole) if whole > 0 else None


def build(
    session: Session, start: date | None, end: date | None, now: datetime | None = None
) -> Dashboard:
    now = now or datetime.now(UTC)
    today = now.astimezone(LOCAL_ZONE).date()
    start = start or date(today.year, 1, 1)
    end = end or today
    if (
        start < FIRST_DAY
        or end < start
        or (end - start).days > MAX_SPAN_DAYS
        or (end - today).days > MAX_DAYS_AHEAD
    ):
        raise BadRange
    first, after = _midnight(start), _midnight(end + timedelta(days=1))

    this_month = date(today.year, today.month, 1)
    members = MembersCard(
        active=repository.active_members(session),
        joined_this_month=repository.joined_between(
            session, _midnight(this_month), _midnight(_next_month(this_month))
        ),
    )

    paid = repository.collected(session, "approved", start, end)
    waiting = repository.collected(session, "pending", start, end)
    charged, charged_people = repository.charged(session, first, after)
    waiting_people = repository.people_waiting(session, start, end)
    # A total for one to four members would show what they owe, so it is left out.
    small = 0 < charged_people < MIN_PEOPLE
    dues = DuesCard(
        collected_cents=paid,
        charged_cents=None if small else charged,
        pending_cents=None if small else max(charged - paid, 0),
        percent_collected=None if small or charged == 0 else min(100, _percent(paid, charged) or 0),
        awaiting_approval_cents=None if 0 < waiting_people < MIN_PEOPLE else waiting,
        hidden_small_group=small,
    )

    marked, present = repository.marks(session, first, after, now)
    attendance = AttendanceCard(
        rate_percent=_percent(present, marked),
        meetings=repository.meetings_held(session, first, after, now),
        marked=marked,
        present=present,
    )

    # Members who had joined by each month's end, from one grouped count; the latest 60 months.
    this_month_end = _midnight(_next_month(date(today.year, today.month, 1)))
    joined = repository.joined_per_month(session, this_month_end)
    growth: list[GrowthPoint] = []
    running, index = 0, 0
    month = date(start.year, start.month, 1)
    while month <= min(end, today):
        label = f"{month:%Y-%m}"
        while index < len(joined) and joined[index][0] <= label:
            running += joined[index][1]
            index += 1
        growth.append(GrowthPoint(month=label, members=running))
        month = _next_month(month)
    growth = growth[-MAX_MONTHS:]

    best = [
        BestMeeting(title=meeting.title, starts_at=meeting.starts_at, present=n)
        for meeting, n in repository.best_meetings(session, first, after, now, BEST_MEETINGS)
    ]

    return Dashboard(
        range=Range(start=start, end=end),
        members=members,
        dues=dues,
        attendance=attendance,
        events_held=repository.events_held(session, first, after, now),
        sponsors_showing=repository.sponsors_showing(session, today),
        growth=growth,
        best_meetings=best,
        activities=_activities(session, now),
    )


def _activities(session: Session, now: datetime) -> list[Activity]:
    """The latest ten things that happened, whatever the date range: a range that could be stepped
    day by day would turn named payments into a member's payment history."""
    found: list[Activity] = []
    for when, name, last, cents in repository.recent_payments(session, ACTIVITIES):
        found.append(
            Activity(
                kind="dues_payment", occurred_at=when, name=_person(name, last), amount_cents=cents
            )
        )
    for when, name, last in repository.recent_members(session, ACTIVITIES):
        found.append(Activity(kind="new_member", occurred_at=when, name=_person(name, last)))
    for when, title in repository.recent_registers(session, now, ACTIVITIES):
        found.append(Activity(kind="attendance", occurred_at=when, title=title))
    for when, kind, title in repository.recent_publications(session, ACTIVITIES):
        found.append(Activity(kind=kind, occurred_at=when, title=title))
    found.sort(key=lambda item: item.occurred_at, reverse=True)
    return found[:ACTIVITIES]
