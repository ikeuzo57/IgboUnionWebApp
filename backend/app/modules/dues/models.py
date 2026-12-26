import uuid
from datetime import date, datetime
from enum import StrEnum

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    UniqueConstraint,
    false,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class Charge(StrEnum):
    REGISTRATION = "registration"
    SUPERFUND = "superfund"
    DUES = "dues"


class PaymentStatus(StrEnum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


class PaymentKind(StrEnum):
    PAYMENT = "payment"
    REVERSAL = "reversal"


METHODS = ("cash", "check", "zelle", "bank_transfer", "other")


class Obligation(Base):
    """What a member owes. Never edited or deleted."""

    __tablename__ = "dues_obligations"
    __table_args__ = (
        CheckConstraint("charge IN ('registration', 'superfund', 'dues')", name="charge"),
        CheckConstraint("amount_cents > 0", name="amount_positive"),
        CheckConstraint("(charge = 'dues') = (year IS NOT NULL)", name="year_for_dues"),
        # One of each charge for a member, and one dues obligation for each year.
        Index(
            "uq_dues_obligations_member_charge_year",
            "member_id",
            "charge",
            text("COALESCE(year, 0)"),
            unique=True,
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    member_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("members.id"))
    charge: Mapped[str] = mapped_column(String(20))
    year: Mapped[int | None] = mapped_column(SmallInteger)
    amount_cents: Mapped[int] = mapped_column(Integer)
    created_by: Mapped[uuid.UUID]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Payment(Base):
    """A payment an officer recorded, or the reversal of one. Never edited or deleted."""

    __tablename__ = "dues_payments"
    __table_args__ = (
        CheckConstraint("kind IN ('payment', 'reversal')", name="kind"),
        CheckConstraint("status IN ('pending', 'approved', 'rejected')", name="status"),
        CheckConstraint(
            "(kind = 'reversal') = (reverses_id IS NOT NULL)", name="reverses_for_reversals"
        ),
        CheckConstraint("kind = 'reversal' OR method IS NOT NULL", name="method_for_payments"),
        CheckConstraint(
            "status <> 'approved' OR at_approval OR decided_by IS NULL OR decided_by <> created_by",
            name="approver_not_creator",
        ),
        CheckConstraint(
            "method IS NULL OR method IN ('cash', 'check', 'zelle', 'bank_transfer', 'other')",
            name="method",
        ),
        Index(None, "member_id"),
        Index(None, "status"),
        # A payment is taken back at most once (a rejected attempt does not count).
        Index(
            "uq_dues_payments_one_live_reversal",
            "reverses_id",
            unique=True,
            postgresql_where=text("kind = 'reversal' AND status IN ('pending', 'approved')"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    member_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("members.id"))
    kind: Mapped[str] = mapped_column(String(10))
    reverses_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("dues_payments.id"))
    status: Mapped[str] = mapped_column(String(10))
    received_on: Mapped[date] = mapped_column(Date)
    method: Mapped[str | None] = mapped_column(String(20))
    reference: Mapped[str | None] = mapped_column(String(60))
    # Why a reversal was asked for. For officers only: never in the audit log.
    reason: Mapped[str | None] = mapped_column(String(500))
    # Why a payment or reversal was rejected, kept apart so it never overwrites the reason above.
    decision_reason: Mapped[str | None] = mapped_column(String(500))
    # The payment taken in the approval step counts at once (owner decision).
    at_approval: Mapped[bool] = mapped_column(Boolean, server_default=false())
    created_by: Mapped[uuid.UUID]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    decided_by: Mapped[uuid.UUID | None]
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class PaymentLine(Base):
    """Which charge each part of a payment went to."""

    __tablename__ = "dues_payment_lines"
    __table_args__ = (
        CheckConstraint("charge IN ('registration', 'superfund', 'dues')", name="charge"),
        CheckConstraint("amount_cents > 0", name="amount_positive"),
        UniqueConstraint("payment_id", "charge"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    payment_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("dues_payments.id"))
    charge: Mapped[str] = mapped_column(String(20))
    amount_cents: Mapped[int] = mapped_column(Integer)
