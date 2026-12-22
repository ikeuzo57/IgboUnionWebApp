import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, Index, SmallInteger, String, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class NewMembershipStatus(StrEnum):
    SUBMITTED = "submitted"
    IN_REVIEW = "in_review"
    NEEDS_INFO = "needs_info"
    APPROVED = "approved"
    REJECTED = "rejected"
    WITHDRAWN = "withdrawn"


# Statuses after which the same email address may apply again.
CLOSED_STATUSES = (NewMembershipStatus.REJECTED, NewMembershipStatus.WITHDRAWN)

MARITAL_STATUSES = ("single", "married")
HEARD_ABOUT = ("member", "event", "social_media", "community_group", "other")


class NewMembership(Base):
    """A request to join the Union. Personal data: readable only through FastAPI.

    No IP address and no address of residence is stored. Rows are never deleted
    automatically; retention is an open decision (docs/BACKLOG.md).
    """

    __tablename__ = "new_membership"
    __table_args__ = (
        CheckConstraint(
            "status IN ('submitted', 'in_review', 'needs_info', 'approved', 'rejected',"
            " 'withdrawn')",
            name="status",
        ),
        CheckConstraint(
            "heard_about IN ('member', 'event', 'social_media', 'community_group', 'other')",
            name="heard_about",
        ),
        # Null only for applications made before the question was asked.
        CheckConstraint(
            "marital_status IS NULL OR marital_status IN ('single', 'married')",
            name="marital_status",
        ),
        CheckConstraint("birth_month BETWEEN 1 AND 12", name="birth_month"),
        # February allows the 29th; April, June, September and November have 30 days.
        CheckConstraint(
            "birth_day BETWEEN 1 AND CASE WHEN birth_month = 2 THEN 29"
            " WHEN birth_month IN (4, 6, 9, 11) THEN 30 ELSE 31 END",
            name="birth_day_fits_month",
        ),
        # One application per email address unless the earlier one was rejected or withdrawn.
        Index(
            "uq_new_membership_open_email",
            "email",
            unique=True,
            postgresql_where=text("status NOT IN ('rejected', 'withdrawn')"),
        ),
        Index(None, "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    first_name: Mapped[str] = mapped_column(String(100))
    last_name: Mapped[str] = mapped_column(String(100))
    # Stored lower-cased so the one-open-application rule cannot be dodged by changing case.
    email: Mapped[str] = mapped_column(String(254))
    phone: Mapped[str] = mapped_column(String(25))
    marital_status: Mapped[str | None] = mapped_column(String(10))
    # The birthday only. The year of birth is never asked for or stored.
    birth_month: Mapped[int] = mapped_column(SmallInteger)
    birth_day: Mapped[int] = mapped_column(SmallInteger)
    # When the applicant said they were 18 or older. Null for applications made before it was asked.
    adult_confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    heard_about: Mapped[str] = mapped_column(String(30))
    heard_about_note: Mapped[str | None] = mapped_column(String(200))
    status: Mapped[str] = mapped_column(String(20), server_default="submitted")
    privacy_notice_accepted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # Which wording was accepted. Set by the server, never by the applicant.
    privacy_notice_version: Mapped[str] = mapped_column(String(30))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Set when an officer approves or rejects. The note is for officers only.
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    decided_by: Mapped[uuid.UUID | None]
    decision_note: Mapped[str | None] = mapped_column(String(500))
