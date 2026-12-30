"""Dues: what members owe, the payments recorded for them, and a second officer's approval.

Balances are always worked out from the records, never stored. Nothing is edited or deleted: a
mistake is a reversal. Every action is audited in the same transaction with ids and fixed words
only: amounts, references and reasons live in the dues records.
"""

import uuid
from datetime import UTC, date, datetime

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.modules.auth.dependencies import CurrentUser
from app.modules.auth.service import record_audit
from app.modules.dues import rates, repository
from app.modules.dues.models import Payment
from app.modules.dues.schemas import (
    ApprovalItem,
    ApprovalList,
    ApprovalPaymentIn,
    ChargeBalance,
    DuesBalance,
    DuesMember,
    DuesPage,
    DuesRow,
    GenerateOut,
    MemberDues,
    PaymentLineOut,
    PaymentOut,
    PaymentSaved,
    RecordPaymentIn,
    SkippedMember,
    YearRow,
)
from app.modules.events.service import LOCAL_ZONE
from app.modules.members import repository as members
from app.modules.members.models import Member

READ_PERMISSIONS = ("dues.manage", "view.all")
MANAGE_PERMISSION = "dues.manage"
DECIDE_PERMISSIONS = ("dues.manage", "approvals.backup")

CHARGES = ("registration", "superfund", "dues")
CAPS = {"registration": rates.REGISTRATION_CENTS, "superfund": rates.SUPERFUND_CENTS}


class NotFound(Exception):  # noqa: N818
    pass


class Conflict(Exception):  # noqa: N818
    """Someone else got there first, or it is no longer in a state to change."""


class OwnEntry(Exception):  # noqa: N818
    """Nobody approves a payment they entered."""


class ExceedsBalance(Exception):  # noqa: N818
    """More registration or Superfund than is still owed."""


class PossibleDuplicate(Exception):  # noqa: N818
    pass


class BadDate(Exception):  # noqa: N818
    pass


class BadYear(Exception):  # noqa: N818
    pass


def today() -> date:
    """The Union's date, not the server's."""
    return datetime.now(LOCAL_ZONE).date()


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
        action=f"dues.{action}",
        target_type=target_type,
        target_id=target_id,
        detail=detail,
    )


def _backup(user: CurrentUser) -> dict:
    # The President or Vice President deciding in place of the Treasurer or Financial Secretary.
    return {} if MANAGE_PERMISSION in user.permissions else {"backup": True}


def _charge_balance(owed: int, paid: int, pending: int) -> ChargeBalance:
    return ChargeBalance(
        owed_cents=owed, paid_cents=paid, pending_cents=pending, balance_cents=max(owed - paid, 0)
    )


def _dues_balance(years: list[tuple[int, int]], paid: int, pending: int) -> DuesBalance:
    """Dues paid go to the oldest unpaid year first; what is left over is credit."""
    rows: list[YearRow] = []
    remaining = paid
    for year, owed in years:
        applied = min(remaining, owed)
        remaining -= applied
        rows.append(
            YearRow(year=year, owed_cents=owed, paid_cents=applied, balance_cents=owed - applied)
        )
    owed_total = sum(owed for _, owed in years)
    balance = sum(row.balance_cents for row in rows)
    carried = sum(row.balance_cents for row in rows[:-1])
    return DuesBalance(
        owed_cents=owed_total,
        paid_cents=paid,
        pending_cents=pending,
        balance_cents=balance,
        carried_forward_cents=carried,
        credit_cents=remaining,
        years=rows,
    )


def _outstanding(session: Session, member_id: uuid.UUID, charge: str) -> int:
    """Registration or Superfund still unpaid, counting payments waiting for approval."""
    owed = repository.owed_by_charge(session, [member_id]).get((member_id, charge), 0)
    paid = repository.paid_by_charge(session, [member_id], "approved").get((member_id, charge), 0)
    waiting = repository.paid_by_charge(session, [member_id], "pending").get((member_id, charge), 0)
    return owed - paid - waiting


def _member_summary(member: Member) -> DuesMember:
    return DuesMember(
        id=member.id,
        member_no=member.member_no,
        first_name=member.first_name,
        last_name=member.last_name,
        status=member.status,  # type: ignore[arg-type]
        marital_status=member.marital_status,  # type: ignore[arg-type]
    )


def list_members(
    session: Session, user: CurrentUser, search: str | None, owing: bool, limit: int, offset: int
) -> DuesPage:
    rows, total = repository.page(session, search, owing, limit, offset)
    ids = [row.id for row in rows]
    owed = repository.owed_by_charge(session, ids)
    paid = repository.paid_by_charge(session, ids, "approved")
    waiting = repository.paid_by_charge(session, ids, "pending")
    items = []
    for member in rows:

        def figures(charge: str, member_id=member.id) -> tuple[int, int, int]:
            key = (member_id, charge)
            return owed.get(key, 0), paid.get(key, 0), waiting.get(key, 0)

        reg, sup, dues = figures("registration"), figures("superfund"), figures("dues")
        balances = [max(o - p, 0) for o, p, _ in (reg, sup, dues)]
        credit = max(dues[1] - dues[0], 0)
        items.append(
            DuesRow(
                **_member_summary(member).model_dump(),
                registration_balance_cents=balances[0],
                superfund_balance_cents=balances[1],
                dues_balance_cents=balances[2],
                total_balance_cents=sum(balances),
                credit_cents=credit,
                pending_cents=reg[2] + sup[2] + dues[2],
            )
        )
    result = DuesPage(items=items, total=total, limit=limit, offset=offset)
    # The search words are not recorded: they may be a name or an address.
    detail: dict = {"ids": [str(member.id) for member in rows]}
    if search:
        detail["searched"] = True
    _audit(session, user, "list", "dues_list", "members", detail)
    session.commit()
    return result


def _payment_out(
    payment: Payment,
    lines: list,
    all_payments: list[Payment],
    originals: dict[uuid.UUID, int],
    user: CurrentUser,
) -> PaymentOut:
    reversals = [p for p in all_payments if p.kind == "reversal" and p.reverses_id == payment.id]
    reversed_ = any(r.status == "approved" for r in reversals)
    reversal_pending = any(r.status == "pending" for r in reversals)
    total = sum(line.amount_cents for line in lines) or originals.get(payment.reverses_id, 0)
    mine = payment.created_by == user.id
    can_decide = (
        payment.status == "pending"
        and not mine
        and bool(user.permissions & set(DECIDE_PERMISSIONS))
    )
    return PaymentOut(
        id=payment.id,
        kind=payment.kind,  # type: ignore[arg-type]
        status=payment.status,  # type: ignore[arg-type]
        received_on=payment.received_on,
        method=payment.method,  # type: ignore[arg-type]
        reference=payment.reference,
        reason=payment.reason,
        decision_reason=payment.decision_reason,
        at_approval=payment.at_approval,
        total_cents=total,
        lines=[
            PaymentLineOut(charge=line.charge, amount_cents=line.amount_cents) for line in lines
        ],  # type: ignore[arg-type]
        created_at=payment.created_at,
        decided_at=payment.decided_at,
        reverses_id=payment.reverses_id,
        reversed=reversed_,
        reversal_pending=reversal_pending,
        entered_by_me=mine,
        can_decide=can_decide,
        can_reverse=(
            payment.kind == "payment"
            and payment.status == "approved"
            and not reversed_
            and not reversal_pending
            and MANAGE_PERMISSION in user.permissions
        ),
    )


def member_balances(
    session: Session, member_id: uuid.UUID
) -> tuple[ChargeBalance, ChargeBalance, DuesBalance]:
    """What one member owes and has paid: registration, Superfund and yearly dues. Read only; the
    officer screens and the member's own page both use it, so they always agree."""
    owed = repository.owed_by_charge(session, [member_id])
    paid = repository.paid_by_charge(session, [member_id], "approved")
    waiting = repository.paid_by_charge(session, [member_id], "pending")

    def figures(charge: str) -> tuple[int, int, int]:
        key = (member_id, charge)
        return owed.get(key, 0), paid.get(key, 0), waiting.get(key, 0)

    registration = _charge_balance(*figures("registration"))
    superfund = _charge_balance(*figures("superfund"))
    _, dues_paid, dues_waiting = figures("dues")
    dues = _dues_balance(repository.dues_years(session, member_id), dues_paid, dues_waiting)
    return registration, superfund, dues


def read(session: Session, user: CurrentUser, member_id: uuid.UUID) -> MemberDues:
    member = members.get(session, member_id)
    if member is None:
        raise NotFound
    registration, superfund, dues = member_balances(session, member_id)

    payments = repository.payments_of(session, member_id)
    lines = repository.lines_of(session, [p.id for p in payments])
    originals = {p.id: sum(line.amount_cents for line in lines[p.id]) for p in payments}
    result = MemberDues(
        member=_member_summary(member),
        registration=registration,
        superfund=superfund,
        dues=dues,
        total_balance_cents=(
            registration.balance_cents + superfund.balance_cents + dues.balance_cents
        ),
        payments=[_payment_out(p, lines[p.id], payments, originals, user) for p in payments],
        can_record=MANAGE_PERMISSION in user.permissions,
    )
    _audit(session, user, "read", "member", str(member_id))
    session.commit()
    return result


def check_date(received_on: date) -> None:
    if received_on > today():
        raise BadDate


def record_payment(
    session: Session, user: CurrentUser, member_id: uuid.UUID, data: RecordPaymentIn
) -> PaymentSaved:
    # Held while the amounts are checked, so two entries at once cannot both pass the caps.
    member = members.lock(session, member_id)
    if member is None:
        raise NotFound
    check_date(data.received_on)
    amounts = {
        "registration": data.registration_cents,
        "superfund": data.superfund_cents,
        "dues": data.dues_cents,
    }
    # Registration and the Superfund are fixed sums: nobody pays more than is still owed.
    for charge in CAPS:
        if amounts[charge] > max(_outstanding(session, member_id, charge), 0):
            raise ExceedsBalance
    total = sum(amounts.values())
    duplicate = repository.possible_duplicate(
        session, member_id, total, data.reference, data.received_on
    )
    if duplicate and not data.allow_duplicate:
        session.rollback()
        raise PossibleDuplicate
    payment = repository.add_payment(
        session,
        Payment(
            member_id=member_id,
            kind="payment",
            status="pending",
            received_on=data.received_on,
            method=data.method,
            reference=data.reference,
            created_by=user.id,
            created_at=datetime.now(UTC),
        ),
        amounts,
    )
    saved = PaymentSaved(id=payment.id, status="pending")
    detail = {"member": str(member_id), **({"duplicate_override": True} if duplicate else {})}
    _audit(session, user, "payment.record", "dues_payment", str(payment.id), detail)
    session.commit()
    return saved


def validate_approval(data: ApprovalPaymentIn) -> None:
    """Checked before the application is changed: the date. Dues have no cap here: members pay once
    or in round batches, so what is paid beyond this year's dues is credit for the years after (the
    Superfund is capped at its fixed $100 by the request itself)."""
    check_date(data.received_on)


def record_at_approval(
    session: Session, user: CurrentUser, member: Member, data: ApprovalPaymentIn
) -> uuid.UUID:
    """The member's charges and the payment taken in the approval step, counted at once."""
    check_date(data.received_on)
    joined = member.joined_at.astimezone(LOCAL_ZONE)
    repository.add_obligation(session, member.id, "registration", rates.REGISTRATION_CENTS, user.id)
    repository.add_obligation(session, member.id, "superfund", rates.SUPERFUND_CENTS, user.id)
    if member.marital_status in rates.MARITAL_STATUSES:
        # From the month they join to December; the rate is fixed from now on.
        amount = rates.dues_for_year(member.marital_status, joined.month)
        repository.add_obligation(session, member.id, "dues", amount, user.id, year=joined.year)
    now = datetime.now(UTC)
    payment = repository.add_payment(
        session,
        Payment(
            member_id=member.id,
            kind="payment",
            status="approved",
            received_on=data.received_on,
            method=data.method,
            reference=data.reference,
            at_approval=True,
            created_by=user.id,
            created_at=now,
            decided_by=user.id,
            decided_at=now,
        ),
        {
            "registration": rates.REGISTRATION_CENTS,
            "superfund": data.superfund_cents,
            "dues": data.dues_cents,
        },
    )
    _audit(
        session,
        user,
        "payment.record",
        "dues_payment",
        str(payment.id),
        {"member": str(member.id), "at_approval": True, **_backup(user)},
    )
    return payment.id


def _decide(
    session: Session, user: CurrentUser, payment_id: uuid.UUID, status: str, reason: str | None
) -> PaymentSaved:
    payment = repository.lock_payment(session, payment_id)
    if payment is None:
        raise NotFound
    if payment.status != "pending":
        session.rollback()
        raise Conflict
    # Held, so approvals for one member are decided one at a time.
    members.lock(session, payment.member_id)
    # Approving is a second pair of eyes; a creator may still withdraw their own entry.
    if status == "approved" and payment.created_by == user.id:
        session.rollback()
        raise OwnEntry
    if payment.kind == "reversal":
        original = repository.get_payment(session, payment.reverses_id)
        if status == "approved" and (original is None or original.status != "approved"):
            session.rollback()
            raise Conflict
    if payment.kind == "payment" and status == "approved":
        # Registration and the Superfund are fixed sums: it must still fit when it is approved.
        owed = repository.owed_by_charge(session, [payment.member_id])
        paid = repository.paid_by_charge(session, [payment.member_id], "approved")
        for charge in CAPS:
            key = (payment.member_id, charge)
            line = repository.line_amount(session, payment_id, charge)
            if line > owed.get(key, 0) - paid.get(key, 0):
                session.rollback()
                raise Conflict
    if not repository.decide(session, payment_id, status, user.id, reason or payment.reason):
        session.rollback()
        raise Conflict
    name = "reversal" if payment.kind == "reversal" else "payment"
    action = "approve" if status == "approved" else "reject"
    _audit(
        session,
        user,
        f"{name}.{action}",
        "dues_payment",
        str(payment_id),
        {"member": str(payment.member_id), **(_backup(user) if status == "approved" else {})},
    )
    session.commit()
    return PaymentSaved(id=payment_id, status=status)  # type: ignore[arg-type]


def approve(session: Session, user: CurrentUser, payment_id: uuid.UUID) -> PaymentSaved:
    return _decide(session, user, payment_id, "approved", None)


def reject(session: Session, user: CurrentUser, payment_id: uuid.UUID, reason: str) -> PaymentSaved:
    return _decide(session, user, payment_id, "rejected", reason)


def reverse(
    session: Session, user: CurrentUser, payment_id: uuid.UUID, reason: str
) -> PaymentSaved:
    original = repository.lock_payment(session, payment_id)
    if original is None:
        raise NotFound
    if original.kind != "payment" or original.status != "approved":
        session.rollback()
        raise Conflict
    reversal = Payment(
        member_id=original.member_id,
        kind="reversal",
        reverses_id=original.id,
        status="pending",
        received_on=today(),
        reason=reason,
        created_by=user.id,
        created_at=datetime.now(UTC),
    )
    try:
        with session.begin_nested():
            repository.add_payment(session, reversal, {})
    except IntegrityError:
        # Already taken back, or waiting to be.
        session.rollback()
        raise Conflict from None
    saved = PaymentSaved(id=reversal.id, status="pending")
    _audit(
        session,
        user,
        "payment.reverse",
        "dues_payment",
        str(original.id),
        {"member": str(original.member_id)},
    )
    session.commit()
    return saved


def approvals(session: Session, user: CurrentUser) -> ApprovalList:
    rows = repository.pending(session)
    lines = repository.lines_of(
        session, [p.id for p, _ in rows] + [p.reverses_id for p, _ in rows if p.reverses_id]
    )
    allowed = bool(user.permissions & set(DECIDE_PERMISSIONS))
    items = []
    for payment, member in rows:
        source = payment.reverses_id or payment.id
        items.append(
            ApprovalItem(
                id=payment.id,
                kind=payment.kind,  # type: ignore[arg-type]
                member_id=member.id,
                member_no=member.member_no,
                first_name=member.first_name,
                last_name=member.last_name,
                received_on=payment.received_on,
                method=payment.method,  # type: ignore[arg-type]
                total_cents=sum(line.amount_cents for line in lines[source]),
                reason=payment.reason,
                created_at=payment.created_at,
                entered_by_me=payment.created_by == user.id,
                can_decide=allowed and payment.created_by != user.id,
            )
        )
    _audit(
        session, user, "approvals", "dues_list", "pending", {"ids": [str(p.id) for p, _ in rows]}
    )
    session.commit()
    return ApprovalList(items=items)


def generate(session: Session, user: CurrentUser, year: int) -> GenerateOut:
    # This year or the next: a year added by mistake cannot be taken back.
    if not today().year <= year <= today().year + 1:
        raise BadYear
    created = 0
    skipped: list[SkippedMember] = []
    for member in repository.active_members(session):
        joined = member.joined_at.astimezone(LOCAL_ZONE)
        if joined.year > year:
            continue  # not a member yet that year
        if member.marital_status not in rates.MARITAL_STATUSES:
            skipped.append(
                SkippedMember(
                    member_id=member.id, first_name=member.first_name, last_name=member.last_name
                )
            )
            continue
        first_month = joined.month if joined.year == year else 1
        amount = rates.dues_for_year(member.marital_status, first_month)
        if repository.add_obligation_if_missing(session, member.id, "dues", amount, user.id, year):
            created += 1
    _audit(
        session,
        user,
        "generate",
        "dues_year",
        str(year),
        {"created": created, "skipped": len(skipped)},
    )
    session.commit()
    return GenerateOut(year=year, created=created, skipped_no_marital_status=skipped)
