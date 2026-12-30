"""What a signed-in member may see about themselves. Nothing here names another member, an officer,
or why a payment was rejected or a correction made."""

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel

from app.modules.attendance.schemas import AttendedMeeting
from app.modules.dues.schemas import ChargeBalance, PaymentLineOut, YearRow

DuesStatus = Literal["current", "due", "none"]


class MyMember(BaseModel):
    member_no: str
    first_name: str
    last_name: str
    status: Literal["active", "inactive"]
    joined_at: datetime


class MyDuesSummary(BaseModel):
    # current: nothing owed; due: something is owed; none: nothing has been charged yet.
    status: DuesStatus
    # Registration, Superfund and dues still owed, together.
    balance_cents: int
    # Recorded but not yet approved by a second officer.
    pending_cents: int
    # Dues paid ahead of what is owed so far.
    credit_cents: int
    # The latest year of dues charged, when nothing is owed ("Paid up for 2026").
    paid_up_year: int | None


class MyPayment(BaseModel):
    id: uuid.UUID
    received_on: date
    method: str | None
    total_cents: int
    lines: list[PaymentLineOut]
    # Waiting for a second officer, or counted.
    status: Literal["pending", "approved"]
    # Taken back by an approved reversal.
    reversed: bool


class MyDues(MyDuesSummary):
    registration: ChargeBalance
    superfund: ChargeBalance
    dues: ChargeBalance
    years: list[YearRow]
    payments: list[MyPayment]


class MyAttendanceSummary(BaseModel):
    year: int
    # How many meetings the Union holds a year; attendance is counted out of this.
    per_year: int
    present: int
    excused: int
    absent: int


class MyAttendance(MyAttendanceSummary):
    # The meetings held so far that year, newest first, with the member's status (none if they
    # were not marked).
    meetings: list[AttendedMeeting]


class MyDashboard(BaseModel):
    member: MyMember
    dues: MyDuesSummary
    recent_payments: list[MyPayment]
    attendance: MyAttendanceSummary
