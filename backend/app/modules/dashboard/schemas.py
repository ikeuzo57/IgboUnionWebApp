"""The Executive Dashboard's answer: totals and short lines only. It never holds a member's balance,
what a member owes, or a member's payment history."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel


class Range(BaseModel):
    start: date
    end: date


class MembersCard(BaseModel):
    # Members who are active today, and how many joined this month. Both are "as of today".
    active: int
    joined_this_month: int


class DuesCard(BaseModel):
    # Approved payments received in the range that still stand (not reversed), all charges together.
    collected_cents: int
    # What the Union charged in the range: registration, Superfund and dues. Left out (null) when
    # fewer than MIN_PEOPLE members were charged in the range: the total of one or two people
    # shows what they owe.
    charged_cents: int | None
    # Charged and not yet covered by what was collected in the range (never below zero); left out
    # with the charged total.
    pending_cents: int | None
    # Collected over charged, capped at 100; null when nothing was charged or it is left out.
    percent_collected: int | None
    # Recorded in the range but still waiting for a second officer; not counted as collected. Left
    # out (null) when fewer than MIN_PEOPLE members have one waiting.
    awaiting_approval_cents: int | None
    # Whether charged, pending and the percentage were left out because the group was too small.
    hidden_small_group: bool


class AttendanceCard(BaseModel):
    # Of the marked entries at meetings held in the range, the share that were Present; null when
    # no entry was marked.
    rate_percent: int | None
    meetings: int
    marked: int
    present: int


class GrowthPoint(BaseModel):
    # "2026-03": the month, and how many members had joined by its end.
    month: str
    members: int


class BestMeeting(BaseModel):
    title: str
    starts_at: datetime
    present: int


ActivityKind = Literal["dues_payment", "new_member", "attendance", "event", "album", "sponsor"]


class Activity(BaseModel):
    kind: ActivityKind
    occurred_at: datetime
    # First name and last initial of the member, for a dues payment and a new member.
    name: str | None = None
    # What was paid, for a dues payment. Never what is owed.
    amount_cents: int | None = None
    # The meeting, event, album or sponsor.
    title: str | None = None


class Dashboard(BaseModel):
    range: Range
    members: MembersCard
    dues: DuesCard
    attendance: AttendanceCard
    events_held: int
    sponsors_showing: int
    growth: list[GrowthPoint]
    best_meetings: list[BestMeeting]
    activities: list[Activity]
