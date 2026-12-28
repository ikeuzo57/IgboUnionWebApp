import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    false,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import SCHEMA, Base
from app.modules.members.models import Member  # noqa: F401 - the table owner_member_id points at


class GalleryCategory(StrEnum):
    EVENTS = "events"
    CULTURAL = "cultural"
    COMMUNITY_SERVICE = "community-service"
    YOUTH = "youth"
    MEETINGS = "meetings"


class GalleryStatus(StrEnum):
    DRAFT = "draft"
    PUBLISHED = "published"


class MediaAsset(Base):
    """A stored file. Gallery photos use it now; newsletter PDFs and sponsor logos reuse it."""

    __tablename__ = "media_assets"
    __table_args__ = (
        # A relative key inside the bucket: never a URL, an absolute path or a parent reference.
        CheckConstraint(
            "storage_key ~ '^[a-z0-9][a-z0-9_./-]*$' AND storage_key !~ '[.][.]'",
            name="storage_key_relative",
        ),
        CheckConstraint(
            "thumb_key IS NULL OR"
            " (thumb_key ~ '^[a-z0-9][a-z0-9_./-]*$' AND thumb_key !~ '[.][.]')",
            name="thumb_key_relative",
        ),
        CheckConstraint("mime_type ~ '^[a-z]+/[a-z0-9.+-]+$'", name="mime_type_format"),
        CheckConstraint("size_bytes >= 0", name="size_not_negative"),
        CheckConstraint(
            "purpose IS NULL OR purpose IN"
            " ('hero', 'event', 'gallery', 'board', 'avatar', 'sponsor')",
            name="purpose",
        ),
        CheckConstraint("status IN ('pending', 'ready', 'failed', 'archived')", name="status"),
        CheckConstraint(
            "purpose IS NULL OR (purpose = 'avatar') = (owner_member_id IS NOT NULL)",
            name="owner_only_for_avatar",
        ),
        CheckConstraint(
            "(focal_x IS NULL) = (focal_y IS NULL)"
            " AND (focal_x IS NULL OR (focal_x BETWEEN 0 AND 1 AND focal_y BETWEEN 0 AND 1))",
            name="focal_point",
        ),
        CheckConstraint("NOT decorative OR alt_text IS NULL", name="decorative_has_no_alt"),
        Index(None, "owner_member_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    storage_key: Mapped[str] = mapped_column(String(200), unique=True)
    # The small copy a grid of photos loads; null for files that have none.
    thumb_key: Mapped[str | None] = mapped_column(String(200))
    mime_type: Mapped[str] = mapped_column(String(100))
    size_bytes: Mapped[int] = mapped_column(Integer)
    # Public images should carry alt text; the upload task will require it.
    alt_text: Mapped[str | None] = mapped_column(String(300))
    width: Mapped[int | None]
    height: Mapped[int | None]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Set by the image module (IMG-001). Pictures made before it have no purpose, and the module
    # never reads, changes or removes those.
    purpose: Mapped[str | None] = mapped_column(String(10))
    status: Mapped[str] = mapped_column(String(10), server_default="ready")
    checksum: Mapped[str | None] = mapped_column(String(64))
    uploaded_by: Mapped[uuid.UUID | None]
    # Only for a member's own photo.
    owner_member_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey(f"{SCHEMA}.members.id"))
    decorative: Mapped[bool] = mapped_column(server_default=false())
    focal_x: Mapped[float | None]
    focal_y: Mapped[float | None]
    released_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class GalleryItem(Base):
    __tablename__ = "gallery_items"
    __table_args__ = (Index(None, "media_asset_id"),)

    gallery_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey(f"{SCHEMA}.galleries.id", ondelete="CASCADE"), primary_key=True
    )
    media_asset_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey(f"{SCHEMA}.media_assets.id"), primary_key=True
    )
    caption: Mapped[str | None] = mapped_column(String(300))
    sort_order: Mapped[int]

    asset: Mapped[MediaAsset] = relationship()


class Gallery(Base):
    __tablename__ = "galleries"
    __table_args__ = (
        CheckConstraint(
            "category IN ('events', 'cultural', 'community-service', 'youth', 'meetings')",
            name="category",
        ),
        CheckConstraint("status IN ('draft', 'published')", name="status"),
        CheckConstraint(
            "status <> 'published' OR published_at IS NOT NULL", name="published_has_date"
        ),
        Index(None, "category", "published_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    title: Mapped[str] = mapped_column(String(200))
    category: Mapped[str] = mapped_column(String(30))
    event_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey(f"{SCHEMA}.events.id", ondelete="SET NULL")
    )
    # New albums are drafts, so nothing is public by accident.
    status: Mapped[str] = mapped_column(String(20), server_default=GalleryStatus.DRAFT)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
