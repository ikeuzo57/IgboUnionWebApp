import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class Kind(StrEnum):
    GRANT = "grant"
    REVOKE = "revoke"
    HANDOVER = "handover"


class Status(StrEnum):
    PENDING = "pending"
    CONFIRMED = "confirmed"
    REJECTED = "rejected"
    CANCELLED = "cancelled"
    EXPIRED = "expired"


class RoleChange(Base):
    """A request to give, take away or hand over an office. Nothing happens until it is confirmed.

    Never deleted. It moves once, out of pending, and a database trigger refuses anything else.
    """

    __tablename__ = "role_changes"
    __table_args__ = (
        CheckConstraint("kind IN ('grant', 'revoke', 'handover')", name="kind"),
        CheckConstraint(
            "status IN ('pending', 'confirmed', 'rejected', 'cancelled', 'expired')",
            name="status",
        ),
        CheckConstraint(
            "(kind = 'handover') = (from_user_id IS NOT NULL)", name="from_with_handover"
        ),
        CheckConstraint(
            "from_user_id IS NULL OR from_user_id <> target_user_id", name="handover_two_people"
        ),
        CheckConstraint(
            "requested_by <> target_user_id"
            " AND (from_user_id IS NULL OR requested_by <> from_user_id)",
            name="requester_not_involved",
        ),
        CheckConstraint("(status = 'pending') = (decided_at IS NULL)", name="decided_with_status"),
        CheckConstraint(
            "status NOT IN ('confirmed', 'rejected') OR decided_by IS NOT NULL",
            name="decider_named",
        ),
        CheckConstraint(
            "status NOT IN ('confirmed', 'rejected') OR (decided_by <> requested_by"
            " AND decided_by <> target_user_id"
            " AND (from_user_id IS NULL OR decided_by <> from_user_id))",
            name="decider_not_involved",
        ),
        Index(None, "requested_at"),
        Index(
            "uq_role_changes_pending",
            "kind",
            "role",
            "target_user_id",
            unique=True,
            postgresql_where=text("status = 'pending'"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    kind: Mapped[str] = mapped_column(String(10))
    role: Mapped[str] = mapped_column(ForeignKey("roles.name"))
    target_user_id: Mapped[uuid.UUID]
    from_user_id: Mapped[uuid.UUID | None]
    # Why. For officers only: kept apart from the audit log, which never holds free text.
    reason: Mapped[str] = mapped_column(String(500))
    status: Mapped[str] = mapped_column(String(10), server_default="pending")
    requested_by: Mapped[uuid.UUID]
    requested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    decided_by: Mapped[uuid.UUID | None]
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    decision_note: Mapped[str | None] = mapped_column(String(500))
