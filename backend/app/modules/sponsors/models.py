import uuid
from datetime import date, datetime

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Index, String, false, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db import SCHEMA, Base


class Sponsor(Base):
    """A business or sponsor the Home page features. Shown only while published and in date."""

    __tablename__ = "sponsors"
    __table_args__ = (
        CheckConstraint(
            "ends_on IS NULL OR starts_on IS NULL OR ends_on >= starts_on",
            name="ends_after_start",
        ),
        CheckConstraint(
            "website_url IS NULL OR website_url LIKE 'https://%'", name="website_is_https"
        ),
        Index(None, "logo_asset_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(100))
    tagline: Mapped[str | None] = mapped_column(String(150))
    website_url: Mapped[str | None] = mapped_column(String(300))
    # A relative storage key, "sponsor-logos/<random>.<ext>".
    logo_path: Mapped[str | None] = mapped_column(String(200))
    # A logo from the image library; it takes over from logo_path (the old one-file logo), which
    # is then cleared.
    logo_asset_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey(f"{SCHEMA}.media_assets.id"))
    # New entries are not shown until someone publishes them.
    is_published: Mapped[bool] = mapped_column(server_default=false())
    # Lower numbers come first.
    sort_order: Mapped[int] = mapped_column(server_default="100")
    # The first and last day shown, in St. Louis. Either may be open.
    starts_on: Mapped[date | None] = mapped_column(Date)
    ends_on: Mapped[date | None] = mapped_column(Date)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
