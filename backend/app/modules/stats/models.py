from datetime import datetime
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class StatKey(StrEnum):
    """Counts shown on the Home page that no module can calculate yet.

    Each is replaced by a live count as the module that owns it is built (members,
    newsletters, programs, sponsors). Events this year is already calculated from events.
    """

    MEMBERS = "members"
    NEWSLETTERS = "newsletters"
    PROGRAMS = "programs"
    SPONSORS = "sponsors"


class SiteStat(Base):
    __tablename__ = "site_stats"
    __table_args__ = (
        CheckConstraint("key IN ('members', 'newsletters', 'programs', 'sponsors')", name="key"),
        CheckConstraint("value >= 0", name="value_not_negative"),
    )

    key: Mapped[str] = mapped_column(String(30), primary_key=True)
    value: Mapped[int]
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
