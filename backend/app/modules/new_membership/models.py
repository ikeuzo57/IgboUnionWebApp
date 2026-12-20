import uuid
from datetime import date, datetime
from enum import StrEnum

from sqlalchemy import CheckConstraint, Date, DateTime, Index, String, func, text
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
    date_of_birth: Mapped[date] = mapped_column(Date)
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
