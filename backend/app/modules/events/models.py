import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    String,
    Table,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import SCHEMA, Base


class EventStatus(StrEnum):
    DRAFT = "draft"
    PUBLISHED = "published"
    CANCELLED = "cancelled"
    COMPLETED = "completed"


PUBLIC_STATUSES = (EventStatus.PUBLISHED, EventStatus.COMPLETED)

event_category_links = Table(
    "event_category_links",
    Base.metadata,
    Column("event_id", ForeignKey(f"{SCHEMA}.events.id", ondelete="CASCADE"), primary_key=True),
    Column("category_id", ForeignKey(f"{SCHEMA}.event_categories.id"), primary_key=True),
    Index(None, "category_id"),
)


class EventCategory(Base):
    __tablename__ = "event_categories"

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    code: Mapped[str] = mapped_column(String(50), unique=True)
    name: Mapped[str] = mapped_column(String(100))
    sort_order: Mapped[int]


class Event(Base):
    __tablename__ = "events"
    __table_args__ = (
        CheckConstraint(
            "status IN ('draft', 'published', 'cancelled', 'completed')", name="status"
        ),
        CheckConstraint("ends_at >= starts_at", name="ends_after_start"),
        Index(None, "starts_at"),
        Index(None, "image_asset_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text)
    location: Mapped[str] = mapped_column(String(200))
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # The old one-file picture. Kept so pictures chosen before the image library still show; a
    # picture from the library (image_asset_id) takes over, and this is cleared.
    image_path: Mapped[str | None] = mapped_column(String(500))
    image_asset_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey(f"{SCHEMA}.media_assets.id")
    )
    # New events are drafts, so nothing is public by accident.
    status: Mapped[str] = mapped_column(String(20), server_default=EventStatus.DRAFT)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    categories: Mapped[list[EventCategory]] = relationship(
        secondary=event_category_links, order_by=EventCategory.sort_order
    )
