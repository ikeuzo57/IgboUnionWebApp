"""A member's own record, dues and attendance. Every answer starts from the signed-in account: the
member is found through members.auth_user_id, and no id from the request is ever used to pick a
member, so nobody can ask for another member's data."""

import uuid

from sqlalchemy.orm import Session

from app.modules.attendance import repository as attendance_repository
from app.modules.attendance.rates import MEETINGS_PER_YEAR
from app.modules.attendance.schemas import AttendedMeeting
from app.modules.attendance.service import BadYear, year_window
from app.modules.auth.dependencies import CurrentUser
from app.modules.dues import repository as dues_repository
from app.modules.dues.schemas import ChargeBalance, DuesBalance, PaymentLineOut
from app.modules.dues.service import member_balances
from app.modules.members.models import Member
from app.modules.portal.repository import member_for_user
from app.modules.portal.schemas import (
    MyAttendance,
    MyAttendanceSummary,
    MyDashboard,
    MyDues,
    MyDuesSummary,
    MyMember,
    MyPayment,
)

__all__ = ["BadYear", "Inactive", "NotAMember", "attendance", "dashboard", "dues"]

RECENT_PAYMENTS = 3


class NotAMember(Exception):  # noqa: N818
    """This sign-in is not linked to a member record."""


class Inactive(Exception):  # noqa: N818
    """The member has left, so the portal is closed to them."""


def own_member(session: Session, user: CurrentUser) -> Member:
    member = member_for_user(session, user.id)
    if member is None:
        raise NotAMember
    if member.status != "active":
        raise Inactive
    return member


def _summary(
    registration: ChargeBalance, superfund: ChargeBalance, dues_: DuesBalance
) -> MyDuesSummary:
    balance = registration.balance_cents + superfund.balance_cents + dues_.balance_cents
    charged = registration.owed_cents + superfund.owed_cents + dues_.owed_cents
    pending = registration.pending_cents + superfund.pending_cents + dues_.pending_cents
    if charged == 0:
        status = "none"
    else:
        status = "current" if balance == 0 else "due"
    return MyDuesSummary(
        status=status,  # type: ignore[arg-type]
        balance_cents=balance,
        pending_cents=pending,
        credit_cents=dues_.credit_cents,
        paid_up_year=dues_.years[-1].year if status == "current" and dues_.years else None,
    )


def _payments(session: Session, member_id: uuid.UUID) -> list[MyPayment]:
    """The member's own payments: counted ones and ones waiting for approval. A rejected attempt, a
    reversal entry and every reason an officer wrote are left out."""
    every = dues_repository.payments_of(session, member_id)
    lines = dues_repository.lines_of(session, [p.id for p in every])
    reversed_ids = {p.reverses_id for p in every if p.kind == "reversal" and p.status == "approved"}
    return [
        MyPayment(
            id=payment.id,
            received_on=payment.received_on,
            method=payment.method,
            total_cents=sum(line.amount_cents for line in lines[payment.id]),
            lines=[
                PaymentLineOut(charge=line.charge, amount_cents=line.amount_cents)  # type: ignore[arg-type]
                for line in lines[payment.id]
            ],
            status=payment.status,  # type: ignore[arg-type]
            reversed=payment.id in reversed_ids,
        )
        for payment in every
        if payment.kind == "payment" and payment.status in ("approved", "pending")
    ]


def _counts(statuses: list[str | None]) -> tuple[int, int, int]:
    return statuses.count("present"), statuses.count("excused"), statuses.count("absent")


def _meetings(session: Session, member_id: uuid.UUID, year: int | None):
    year, start, end = year_window(year)
    history = attendance_repository.member_history(session, member_id, start, end)
    return year, [(meeting, status) for meeting, status in history]


def dashboard(session: Session, user: CurrentUser) -> MyDashboard:
    member = own_member(session, user)
    registration, superfund, dues_ = member_balances(session, member.id)
    year, history = _meetings(session, member.id, None)
    present, excused, absent = _counts([status for _, status in history])
    return MyDashboard(
        member=MyMember(
            member_no=member.member_no,
            first_name=member.first_name,
            last_name=member.last_name,
            status=member.status,  # type: ignore[arg-type]
            joined_at=member.joined_at,
        ),
        dues=_summary(registration, superfund, dues_),
        recent_payments=_payments(session, member.id)[:RECENT_PAYMENTS],
        attendance=MyAttendanceSummary(
            year=year, per_year=MEETINGS_PER_YEAR, present=present, excused=excused, absent=absent
        ),
    )


def dues(session: Session, user: CurrentUser) -> MyDues:
    member = own_member(session, user)
    registration, superfund, dues_ = member_balances(session, member.id)
    return MyDues(
        **_summary(registration, superfund, dues_).model_dump(),
        registration=registration,
        superfund=superfund,
        dues=dues_,
        years=dues_.years,
        payments=_payments(session, member.id),
    )


def attendance(session: Session, user: CurrentUser, year: int | None) -> MyAttendance:
    member = own_member(session, user)
    year, history = _meetings(session, member.id, year)
    present, excused, absent = _counts([status for _, status in history])
    return MyAttendance(
        year=year,
        per_year=MEETINGS_PER_YEAR,
        present=present,
        excused=excused,
        absent=absent,
        meetings=[
            AttendedMeeting(
                meeting_id=meeting.id,
                title=meeting.title,
                starts_at=meeting.starts_at,
                status=status,  # type: ignore[arg-type]
            )
            for meeting, status in history
        ],
    )
