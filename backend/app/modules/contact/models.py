import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, Index, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class ContactStatus(StrEnum):
    NEW = "new"
    READ = "read"
    ARCHIVED = "archived"


class ContactMessage(Base):
    """A message from the public Contact form. Personal data: readable only through FastAPI.

    No IP address is stored. Rows are never deleted automatically; retention is an open
    leadership decision (docs/BACKLOG.md).
    """

    __tablename__ = "contact_messages"
    __table_args__ = (
        CheckConstraint("status IN ('new', 'read', 'archived')", name="status"),
        # The throttle counts recent messages per email address.
        Index(None, "email", "created_at"),
        Index(None, "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(100))
    # Stored lower-cased so the throttle cannot be dodged by changing the case.
    email: Mapped[str] = mapped_column(String(254))
    subject: Mapped[str] = mapped_column(String(150))
    message: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), server_default="new")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
