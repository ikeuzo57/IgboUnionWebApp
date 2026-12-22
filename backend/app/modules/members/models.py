import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    SmallInteger,
    String,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class MemberStatus(StrEnum):
    ACTIVE = "active"
    INACTIVE = "inactive"


class Member(Base):
    """A person the Union has accepted. Personal data: readable only through FastAPI.

    One record for each approved application. A member is never deleted: leaving makes them
    inactive. No year of birth exists anywhere.
    """

    __tablename__ = "members"
    __table_args__ = (
        CheckConstraint("status IN ('active', 'inactive')", name="status"),
        CheckConstraint(
            "marital_status IS NULL OR marital_status IN ('single', 'married')",
            name="marital_status",
        ),
        CheckConstraint("birth_month BETWEEN 1 AND 12", name="birth_month"),
        CheckConstraint(
            "birth_day BETWEEN 1 AND CASE WHEN birth_month = 2 THEN 29"
            " WHEN birth_month IN (4, 6, 9, 11) THEN 30 ELSE 31 END",
            name="birth_day_fits_month",
        ),
        Index(None, "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    application_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("new_membership.id"), unique=True)
    # "IU-2026-0001", made by the database from a sequence so two approvals cannot clash.
    member_no: Mapped[str] = mapped_column(
        String(20),
        unique=True,
        server_default=text("app.next_member_no()"),
    )
    first_name: Mapped[str] = mapped_column(String(100))
    last_name: Mapped[str] = mapped_column(String(100))
    email: Mapped[str] = mapped_column(String(254))
    phone: Mapped[str] = mapped_column(String(25))
    # Null until an officer sets it, for members whose application never asked.
    marital_status: Mapped[str | None] = mapped_column(String(10))
    birth_month: Mapped[int] = mapped_column(SmallInteger)
    birth_day: Mapped[int] = mapped_column(SmallInteger)
    status: Mapped[str] = mapped_column(String(10), server_default="active")
    # Set when the person accepts their invitation (MEM-006). Null until then.
    auth_user_id: Mapped[uuid.UUID | None] = mapped_column(unique=True)
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class MemberChange(Base):
    """Why an officer changed a member's status or marital status. For officers only.

    Kept apart from the audit log, which never holds free text.
    """

    __tablename__ = "member_changes"
    __table_args__ = (
        CheckConstraint("kind IN ('status', 'marital_status')", name="kind"),
        Index(None, "member_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    member_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("members.id"))
    actor_id: Mapped[uuid.UUID]
    kind: Mapped[str] = mapped_column(String(20))
    note: Mapped[str] = mapped_column(String(500))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
