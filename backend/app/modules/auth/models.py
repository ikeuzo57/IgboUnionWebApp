import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, ForeignKey, Index, String, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class Role(Base):
    """A named bundle of permissions. Seeded by a migration; the API never edits it."""

    __tablename__ = "roles"

    name: Mapped[str] = mapped_column(String(30), primary_key=True)
    description: Mapped[str] = mapped_column(String(200))


class Permission(Base):
    """One kind of action, such as managing dues. Seeded by a migration."""

    __tablename__ = "permissions"

    name: Mapped[str] = mapped_column(String(60), primary_key=True)
    description: Mapped[str] = mapped_column(String(200))


class RolePermission(Base):
    __tablename__ = "role_permissions"

    role: Mapped[str] = mapped_column(
        ForeignKey("roles.name", ondelete="CASCADE"), primary_key=True
    )
    permission: Mapped[str] = mapped_column(
        ForeignKey("permissions.name", ondelete="CASCADE"), primary_key=True
    )


class UserRole(Base):
    """Which roles a signed-in person holds. `auth_user_id` is the Supabase Auth user id.

    There is no foreign key to `auth.users`: that table belongs to Supabase and does not exist
    in a local database. Personal details stay in Supabase Auth and are never copied here.
    """

    __tablename__ = "user_roles"

    auth_user_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    role: Mapped[str] = mapped_column(ForeignKey("roles.name"), primary_key=True)
    # Null when the grant came from the command-line step, which has no signed-in user.
    assigned_by: Mapped[uuid.UUID | None]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AuditLog(Base):
    """Append-only record of sensitive actions. Holds ids and names, never personal details.

    A database trigger (migration 0007) refuses UPDATE, DELETE and TRUNCATE.
    """

    __tablename__ = "audit_logs"
    __table_args__ = (Index(None, "occurred_at"), Index(None, "target_type", "target_id"))

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    # Null for the command-line step and for system actions.
    actor_id: Mapped[uuid.UUID | None]
    actor_kind: Mapped[str] = mapped_column(String(10))
    action: Mapped[str] = mapped_column(String(60))
    target_type: Mapped[str] = mapped_column(String(40))
    target_id: Mapped[str] = mapped_column(String(64))
    detail: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    request_id: Mapped[str | None] = mapped_column(String(64))
