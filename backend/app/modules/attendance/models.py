import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base

STATUSES = ("present", "absent", "excused")


class Meeting(Base):
    """A meeting of the Union. Never deleted: a mistaken one is cancelled with a reason."""

    __tablename__ = "meetings"
    __table_args__ = (
        CheckConstraint("status IN ('scheduled', 'cancelled')", name="status"),
        CheckConstraint(
            "(status = 'cancelled') = (cancel_reason IS NOT NULL)", name="cancel_reason_with_status"
        ),
        Index(None, "starts_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    title: Mapped[str] = mapped_column(String(120))
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    place: Mapped[str] = mapped_column(String(120))
    status: Mapped[str] = mapped_column(String(10), server_default="scheduled")
    # For officers only: never in the audit log.
    cancel_reason: Mapped[str | None] = mapped_column(String(500))
    created_by: Mapped[uuid.UUID]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AttendanceRecord(Base):
    """One member at one meeting. The status changes only through an adjustment."""

    __tablename__ = "attendance_records"
    __table_args__ = (
        CheckConstraint("status IN ('present', 'absent', 'excused')", name="status"),
        UniqueConstraint("meeting_id", "member_id"),
        Index(None, "member_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    meeting_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("meetings.id"))
    member_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("members.id"))
    status: Mapped[str] = mapped_column(String(10))
    recorded_by: Mapped[uuid.UUID]
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class AttendanceAdjustment(Base):
    """Why a saved status was changed. For officers only: never in the audit log."""

    __tablename__ = "attendance_adjustments"
    __table_args__ = (
        CheckConstraint(
            "old_status IN ('present', 'absent', 'excused')"
            " AND new_status IN ('present', 'absent', 'excused') AND old_status <> new_status",
            name="statuses",
        ),
        Index(None, "record_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    record_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("attendance_records.id"))
    old_status: Mapped[str] = mapped_column(String(10))
    new_status: Mapped[str] = mapped_column(String(10))
    reason: Mapped[str] = mapped_column(String(500))
    changed_by: Mapped[uuid.UUID]
    changed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
