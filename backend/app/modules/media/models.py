import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db import SCHEMA, Base

RELATIVE_KEY = "{col} ~ '^[a-z0-9][a-z0-9_./-]*$' AND {col} !~ '[.][.]'"


class MediaVariant(Base):
    """One size of a picture, kept in private storage until the owning module publishes it."""

    __tablename__ = "media_variants"
    __table_args__ = (
        CheckConstraint("format IN ('webp')", name="format"),
        CheckConstraint("width > 0 AND height > 0 AND bytes > 0", name="size_positive"),
        CheckConstraint(RELATIVE_KEY.format(col="private_key"), name="private_key_relative"),
        CheckConstraint(
            "public_key IS NULL OR (" + RELATIVE_KEY.format(col="public_key") + ")",
            name="public_key_relative",
        ),
        UniqueConstraint("asset_id", "format", "width"),
        Index(None, "asset_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    asset_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey(f"{SCHEMA}.media_assets.id", ondelete="CASCADE")
    )
    format: Mapped[str] = mapped_column(String(10), server_default="webp")
    width: Mapped[int] = mapped_column(Integer)
    height: Mapped[int] = mapped_column(Integer)
    bytes: Mapped[int] = mapped_column(Integer)
    private_key: Mapped[str] = mapped_column(String(200), unique=True)
    # Set only when the owning module publishes this size (IMG-003).
    public_key: Mapped[str | None] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class MediaUploadKey(Base):
    """A retry key: the same person sending the same key again gets the first result back."""

    __tablename__ = "media_upload_keys"
    __table_args__ = (Index(None, "created_at"),)

    actor_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    operation: Mapped[str] = mapped_column(String(20), primary_key=True)
    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    # What the first request was. A retry with the same key must match it.
    fingerprint: Mapped[str] = mapped_column(String(64))
    asset_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey(f"{SCHEMA}.media_assets.id", ondelete="CASCADE")
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
