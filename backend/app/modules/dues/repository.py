import uuid
from collections import defaultdict
from collections.abc import Iterable, Sequence
from datetime import date

from sqlalchemy import ColumnElement, and_, exists, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session, aliased

from app.modules.dues.models import Obligation, Payment, PaymentLine
from app.modules.members.models import Member

# Searching works as it does for members.
MAX_PENDING = 200


def _like(text: str) -> str:
    escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def _not_reversed(payment=Payment) -> ColumnElement[bool]:
    """A payment that no approved reversal has taken back."""
    reversal = aliased(Payment)
    return ~exists().where(
        reversal.reverses_id == payment.id,
        reversal.kind == "reversal",
        reversal.status == "approved",
    )


def counted_lines(status: str):
    """Payment lines of payments in this status that still stand (not reversed)."""
    return (
        select(Payment.member_id, PaymentLine.charge, PaymentLine.amount_cents)
        .join(PaymentLine, PaymentLine.payment_id == Payment.id)
        .where(Payment.kind == "payment", Payment.status == status, _not_reversed())
    )


def owed_by_charge(session: Session, member_ids: Iterable[uuid.UUID]) -> dict:
    rows = session.execute(
        select(Obligation.member_id, Obligation.charge, func.sum(Obligation.amount_cents))
        .where(Obligation.member_id.in_(list(member_ids)))
        .group_by(Obligation.member_id, Obligation.charge)
    ).all()
    return {(member, charge): int(total) for member, charge, total in rows}


def paid_by_charge(session: Session, member_ids: Iterable[uuid.UUID], status: str) -> dict:
    lines = counted_lines(status).where(Payment.member_id.in_(list(member_ids))).subquery()
    rows = session.execute(
        select(lines.c.member_id, lines.c.charge, func.sum(lines.c.amount_cents)).group_by(
            lines.c.member_id, lines.c.charge
        )
    ).all()
    return {(member, charge): int(total) for member, charge, total in rows}


def dues_years(session: Session, member_id: uuid.UUID) -> list[tuple[int, int]]:
    """(year, owed) for every year of dues, oldest first."""
    rows = session.execute(
        select(Obligation.year, Obligation.amount_cents)
        .where(Obligation.member_id == member_id, Obligation.charge == "dues")
        .order_by(Obligation.year)
    ).all()
    return [(int(year), int(amount)) for year, amount in rows]


def page(
    session: Session, search: str | None, owing: bool, limit: int, offset: int
) -> tuple[list[Member], int]:
    where: list[ColumnElement[bool]] = []
    if search:
        pattern = _like(search.lower())
        where.append(
            or_(
                func.lower(Member.first_name + " " + Member.last_name).like(pattern, escape="\\"),
                func.lower(Member.email).like(pattern, escape="\\"),
                func.lower(Member.member_no).like(pattern, escape="\\"),
            )
        )
    if owing:
        # Owes something under any one charge: dues paid ahead do not cover the Superfund.
        paid_lines = counted_lines("approved").subquery()

        def unpaid(charge: str) -> ColumnElement[bool]:
            owed = (
                select(func.coalesce(func.sum(Obligation.amount_cents), 0))
                .where(Obligation.member_id == Member.id, Obligation.charge == charge)
                .scalar_subquery()
            )
            paid = (
                select(func.coalesce(func.sum(paid_lines.c.amount_cents), 0))
                .where(paid_lines.c.member_id == Member.id, paid_lines.c.charge == charge)
                .scalar_subquery()
            )
            return owed - paid > 0

        where.append(or_(unpaid("registration"), unpaid("superfund"), unpaid("dues")))
    query = (
        select(Member)
        .where(*where)
        .order_by(func.lower(Member.last_name), func.lower(Member.first_name), Member.id)
        .limit(limit)
        .offset(offset)
    )
    count = select(func.count()).select_from(Member).where(*where)
    return list(session.scalars(query)), session.scalar(count) or 0


def add_obligation(
    session: Session,
    member_id: uuid.UUID,
    charge: str,
    amount_cents: int,
    created_by: uuid.UUID,
    year: int | None = None,
) -> None:
    session.add(
        Obligation(
            member_id=member_id,
            charge=charge,
            year=year,
            amount_cents=amount_cents,
            created_by=created_by,
        )
    )


def add_obligation_if_missing(
    session: Session,
    member_id: uuid.UUID,
    charge: str,
    amount_cents: int,
    created_by: uuid.UUID,
    year: int | None,
) -> bool:
    """Add it unless the member already has that charge (for that year). True if it was added."""
    statement = (
        pg_insert(Obligation)
        .values(
            id=uuid.uuid4(),
            member_id=member_id,
            charge=charge,
            year=year,
            amount_cents=amount_cents,
            created_by=created_by,
        )
        .on_conflict_do_nothing()
        .returning(Obligation.id)
    )
    return session.execute(statement).first() is not None


def add_payment(session: Session, payment: Payment, lines: dict[str, int]) -> Payment:
    session.add(payment)
    session.flush()
    for charge, amount in lines.items():
        if amount > 0:
            session.add(PaymentLine(payment_id=payment.id, charge=charge, amount_cents=amount))
    session.flush()
    return payment


def get_payment(session: Session, payment_id: uuid.UUID) -> Payment | None:
    return session.get(Payment, payment_id)


def lock_payment(session: Session, payment_id: uuid.UUID) -> Payment | None:
    return session.get(Payment, payment_id, with_for_update=True, populate_existing=True)


def lines_of(
    session: Session, payment_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, list[PaymentLine]]:
    grouped: dict[uuid.UUID, list[PaymentLine]] = defaultdict(list)
    if payment_ids:
        for line in session.scalars(
            select(PaymentLine).where(PaymentLine.payment_id.in_(payment_ids))
        ):
            grouped[line.payment_id].append(line)
    return grouped


def payments_of(session: Session, member_id: uuid.UUID) -> list[Payment]:
    query = (
        select(Payment)
        .where(Payment.member_id == member_id)
        .order_by(Payment.created_at.desc(), Payment.id)
    )
    return list(session.scalars(query))


def pending(session: Session) -> list[tuple[Payment, Member]]:
    query = (
        select(Payment, Member)
        .join(Member, Member.id == Payment.member_id)
        .where(Payment.status == "pending")
        .order_by(Payment.created_at, Payment.id)
        .limit(MAX_PENDING)
    )
    return [(payment, member) for payment, member in session.execute(query)]


def decide(
    session: Session, payment_id: uuid.UUID, status: str, decided_by: uuid.UUID, reason: str | None
) -> bool:
    """Decide a pending payment, once: of two officers acting at once only the first succeeds."""
    statement = (
        update(Payment)
        .where(Payment.id == payment_id, Payment.status == "pending")
        .values(status=status, decided_by=decided_by, decided_at=func.now(), decision_reason=reason)
        .returning(Payment.id)
        .execution_options(synchronize_session="fetch")
    )
    return session.execute(statement).first() is not None


def line_amount(session: Session, payment_id: uuid.UUID, charge: str) -> int:
    return (
        session.scalar(
            select(PaymentLine.amount_cents).where(
                PaymentLine.payment_id == payment_id, PaymentLine.charge == charge
            )
        )
        or 0
    )


def possible_duplicate(
    session: Session,
    member_id: uuid.UUID,
    total_cents: int,
    reference: str | None,
    received_on: date,
) -> bool:
    """A payment of the same total, with the same reference or on the same day, still standing."""
    totals = (
        select(Payment.id)
        .join(PaymentLine, PaymentLine.payment_id == Payment.id)
        .where(
            Payment.member_id == member_id,
            Payment.kind == "payment",
            Payment.status.in_(("pending", "approved")),
            _not_reversed(),
            or_(
                Payment.received_on == received_on,
                and_(reference is not None, Payment.reference == reference),
            ),
        )
        .group_by(Payment.id)
        .having(func.sum(PaymentLine.amount_cents) == total_cents)
    )
    return session.scalar(select(exists(totals))) or False


def active_members(session: Session) -> list[Member]:
    query = select(Member).where(Member.status == "active").order_by(Member.joined_at, Member.id)
    return list(session.scalars(query))
