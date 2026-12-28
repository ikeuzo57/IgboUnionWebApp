"""User roles: requests to give, take away or hand over an office, and who decided them.

Revision ID: 0017
Revises: 0016
Create Date: 2026-12-27

A request changes nothing until a second person confirms it. A request is never deleted and only
moves once, from pending to confirmed, rejected, cancelled or expired; the database refuses every
other change. Downgrading drops the table, so while any request exists it refuses to run unless
ALLOW_ROLE_CHANGES_DROP=yes is set (a test database only). Running it on UAT or production needs
the owner's go-ahead.
"""

import os

import sqlalchemy as sa
from alembic import op

revision: str = "0017"
down_revision: str | None = "0016"
branch_labels: str | None = None
depends_on: str | None = None

SCHEMA = "app"

KEEP_HISTORY_FUNCTION = """
CREATE FUNCTION app.role_changes_keep_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    -- A request moves once, out of pending, and only its outcome fields change.
    IF TG_OP = 'UPDATE' AND OLD.status = 'pending' AND NEW.status <> 'pending'
        AND (to_jsonb(NEW) - 'status' - 'decided_by' - 'decided_at' - 'decision_note')
          = (to_jsonb(OLD) - 'status' - 'decided_by' - 'decided_at' - 'decision_note') THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Role change requests are never changed or deleted' USING ERRCODE = '42501';
END
$$
"""


def upgrade() -> None:
    op.create_table(
        "role_changes",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("role", sa.String(30), nullable=False),
        # The person who gains the office (grant, hand over) or loses it (revoke).
        sa.Column("target_user_id", sa.Uuid(), nullable=False),
        # The person who gives it up in a hand over; null otherwise.
        sa.Column("from_user_id", sa.Uuid(), nullable=True),
        # Why. For officers only: never in the audit log.
        sa.Column("reason", sa.String(500), nullable=False),
        sa.Column("status", sa.String(10), server_default="pending", nullable=False),
        sa.Column("requested_by", sa.Uuid(), nullable=False),
        sa.Column(
            "requested_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("decided_by", sa.Uuid(), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("decision_note", sa.String(500), nullable=True),
        sa.CheckConstraint(
            "kind IN ('grant', 'revoke', 'handover')", name=op.f("ck_role_changes_kind")
        ),
        sa.CheckConstraint(
            "status IN ('pending', 'confirmed', 'rejected', 'cancelled', 'expired')",
            name=op.f("ck_role_changes_status"),
        ),
        sa.CheckConstraint(
            "(kind = 'handover') = (from_user_id IS NOT NULL)",
            name=op.f("ck_role_changes_from_with_handover"),
        ),
        sa.CheckConstraint(
            "from_user_id IS NULL OR from_user_id <> target_user_id",
            name=op.f("ck_role_changes_handover_two_people"),
        ),
        # Nobody asks for a change involving themselves.
        sa.CheckConstraint(
            "requested_by <> target_user_id"
            " AND (from_user_id IS NULL OR requested_by <> from_user_id)",
            name=op.f("ck_role_changes_requester_not_involved"),
        ),
        sa.CheckConstraint(
            "(status = 'pending') = (decided_at IS NULL)",
            name=op.f("ck_role_changes_decided_with_status"),
        ),
        sa.CheckConstraint(
            "status NOT IN ('confirmed', 'rejected') OR decided_by IS NOT NULL",
            name=op.f("ck_role_changes_decider_named"),
        ),
        # Whoever confirms or rejects is a different person from the requester and from anyone
        # the change is about.
        sa.CheckConstraint(
            "status NOT IN ('confirmed', 'rejected') OR (decided_by <> requested_by"
            " AND decided_by <> target_user_id"
            " AND (from_user_id IS NULL OR decided_by <> from_user_id))",
            name=op.f("ck_role_changes_decider_not_involved"),
        ),
        sa.ForeignKeyConstraint(
            ["role"], [f"{SCHEMA}.roles.name"], name=op.f("fk_role_changes_role_roles")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_role_changes")),
        schema=SCHEMA,
    )
    op.create_index(
        op.f("ix_app_role_changes_requested_at"), "role_changes", ["requested_at"], schema=SCHEMA
    )
    # The same change cannot wait twice.
    op.create_index(
        "uq_role_changes_pending",
        "role_changes",
        ["kind", "role", "target_user_id"],
        unique=True,
        schema=SCHEMA,
        postgresql_where=sa.text("status = 'pending'"),
    )
    op.execute(KEEP_HISTORY_FUNCTION)
    op.execute(
        "CREATE TRIGGER role_changes_keep_history BEFORE UPDATE OR DELETE ON app.role_changes"
        " FOR EACH ROW EXECUTE FUNCTION app.role_changes_keep_history()"
    )
    op.execute(
        "CREATE TRIGGER role_changes_no_truncate BEFORE TRUNCATE ON app.role_changes"
        " FOR EACH STATEMENT EXECUTE FUNCTION app.role_changes_keep_history()"
    )


def downgrade() -> None:
    held = op.get_bind().execute(sa.text("SELECT count(*) FROM app.role_changes")).scalar()
    if held and os.environ.get("ALLOW_ROLE_CHANGES_DROP") != "yes":
        raise RuntimeError(
            "Downgrading 0017 deletes every role change request. "
            "Set ALLOW_ROLE_CHANGES_DROP=yes on a test database to continue."
        )
    op.drop_table("role_changes", schema=SCHEMA)
    op.execute("DROP FUNCTION app.role_changes_keep_history()")
