from calendar import monthrange
from datetime import datetime
from enum import StrEnum
from zoneinfo import ZoneInfo

# "This month" and "this year" mean the Union's local calendar, not UTC.
LOCAL_ZONE = ZoneInfo("America/Chicago")


class Period(StrEnum):
    ALL = "all"
    THIS_MONTH = "this_month"
    NEXT_THREE_MONTHS = "next_3_months"
    THIS_YEAR = "this_year"


def add_months(value: datetime, months: int) -> datetime:
    index = value.month - 1 + months
    year, month = value.year + index // 12, index % 12 + 1
    return value.replace(year=year, month=month, day=min(value.day, monthrange(year, month)[1]))


def period_window(period: Period, now: datetime) -> tuple[datetime, datetime] | None:
    """The [start, end) range an event must overlap, or None for no restriction."""
    today = now.astimezone(LOCAL_ZONE).replace(hour=0, minute=0, second=0, microsecond=0)
    match period:
        case Period.ALL:
            return None
        case Period.THIS_MONTH:
            start = today.replace(day=1)
            return start, add_months(start, 1)
        case Period.NEXT_THREE_MONTHS:
            return today, add_months(today, 3)
        case Period.THIS_YEAR:
            start = today.replace(month=1, day=1)
            return start, start.replace(year=start.year + 1)
