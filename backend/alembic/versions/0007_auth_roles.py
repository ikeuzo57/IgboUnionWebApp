"""Roles, permissions, user roles and the append-only audit log.

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-18

Downgrading drops the tables, so every role grant is lost. It refuses to run while the audit
log holds entries, unless ALLOW_AUDIT_LOG_DROP=yes is set, so the trail is never lost by accident.
"""

import os

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0007"
down_revision: str | None = "0006"
branch_labels: str | None = None
depends_on: str | None = None

SCHEMA = "app"

ROLES = {
    "MEMBER": "A member. Reaches only their own pages; holds no permission.",
    "TREASURER": "Treasurer and Financial Secretary: member finances, dues, member approval.",
    "SECRETARY": "Secretary and Assistant Secretary: attendance, Union documents, content.",
    "CONTENT_MANAGER": "A delegate who manages site content only. Held by no office yet.",
    "EXECUTIVE": "President and Vice President: read everything, approve as a backup.",
    "ADMIN": "Reserved. Held by no office; its permissions are decided later.",
    "SUPER_ADMIN": "Tech: roles, settings and the audit log. No business writes.",
    "ROLE_CONFIRMER": "Confirms role changes and reads the audit log.",
}

PERMISSIONS = {
    "view.all": "Read every area. Never changes anything.",
    "members.read": "Read the member list.",
    "members.approve": "Approve new members.",
    "dues.manage": "Enter and manage members' dues.",
    "finance.records.manage": "Enter the monthly financial records.",
    "approvals.backup": "Approve in place of the Treasurer or Financial Secretary. Never enters.",
    "attendance.manage": "Record meeting attendance.",
    "documents.manage": "Manage Union documents such as minutes and the constitution.",
    "content.manage": "Manage events, gallery, sponsors, site images and news.",
    "roles.manage": "Grant and revoke roles.",
    "roles.confirm": "Confirm another person's role grant or revoke.",
    "settings.manage": "Change system settings.",
    "audit.read": "Read the audit log.",
}

ROLE_PERMISSIONS = {
    "MEMBER": [],
    "TREASURER": ["members.read", "members.approve", "dues.manage", "finance.records.manage"],
    "SECRETARY": ["members.read", "attendance.manage", "documents.manage", "content.manage"],
    "CONTENT_MANAGER": ["content.manage"],
    "EXECUTIVE": ["view.all", "approvals.backup"],
    "ADMIN": [],
    "SUPER_ADMIN": ["roles.manage", "roles.confirm", "settings.manage", "audit.read"],
    "ROLE_CONFIRMER": ["roles.confirm", "audit.read"],
}


def upgrade() -> None:
    roles = op.create_table(
        "roles",
        sa.Column("name", sa.String(30), nullable=False),
        sa.Column("description", sa.String(200), nullable=False),
        sa.PrimaryKeyConstraint("name", name="pk_roles"),
        schema=SCHEMA,
    )
    permissions = op.create_table(
        "permissions",
        sa.Column("name", sa.String(60), nullable=False),
        sa.Column("description", sa.String(200), nullable=False),
        sa.PrimaryKeyConstraint("name", name="pk_permissions"),
        schema=SCHEMA,
    )
    role_permissions = op.create_table(
        "role_permissions",
        sa.Column("role", sa.String(30), nullable=False),
        sa.Column("permission", sa.String(60), nullable=False),
        sa.ForeignKeyConstraint(
            ["role"],
            [f"{SCHEMA}.roles.name"],
            name="fk_role_permissions_role_roles",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["permission"],
            [f"{SCHEMA}.permissions.name"],
            name="fk_role_permissions_permission_permissions",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("role", "permission", name="pk_role_permissions"),
        schema=SCHEMA,
    )
    op.create_table(
        "user_roles",
        sa.Column("auth_user_id", sa.Uuid(), nullable=False),
        sa.Column("role", sa.String(30), nullable=False),
        sa.Column("assigned_by", sa.Uuid(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["role"], [f"{SCHEMA}.roles.name"], name="fk_user_roles_role_roles"
        ),
        sa.PrimaryKeyConstraint("auth_user_id", "role", name="pk_user_roles"),
        schema=SCHEMA,
    )
    op.create_table(
        "audit_logs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "occurred_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("actor_id", sa.Uuid(), nullable=True),
        sa.Column("actor_kind", sa.String(10), nullable=False),
        sa.Column("action", sa.String(60), nullable=False),
        sa.Column("target_type", sa.String(40), nullable=False),
        sa.Column("target_id", sa.String(64), nullable=False),
        sa.Column("detail", postgresql.JSONB(), nullable=True),
        sa.Column("request_id", sa.String(64), nullable=True),
        sa.PrimaryKeyConstraint("id", name="pk_audit_logs"),
        schema=SCHEMA,
    )
    op.create_index("ix_app_audit_logs_occurred_at", "audit_logs", ["occurred_at"], schema=SCHEMA)
    op.create_index(
        "ix_app_audit_logs_target_type_app_audit_logs_target_id",
        "audit_logs",
        ["target_type", "target_id"],
        schema=SCHEMA,
    )

    op.bulk_insert(roles, [{"name": n, "description": d} for n, d in ROLES.items()])
    op.bulk_insert(permissions, [{"name": n, "description": d} for n, d in PERMISSIONS.items()])
    op.bulk_insert(
        role_permissions,
        [{"role": r, "permission": p} for r, ps in ROLE_PERMISSIONS.items() for p in ps],
    )

    # The audit log can only grow. This holds for every role, including the table's owner,
    # unless someone deliberately drops the trigger, which is itself a visible change.
    op.execute(
        """
        CREATE FUNCTION app.audit_logs_are_append_only() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
            RAISE EXCEPTION 'audit_logs is append-only';
        END;
        $$
        """
    )
    # The time is the database's, whatever the caller sends, so entries cannot be back-dated.
    op.execute(
        """
        CREATE FUNCTION app.audit_logs_stamp_time() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
            NEW.occurred_at := now();
            RETURN NEW;
        END;
        $$
        """
    )
    op.execute(
        """
        CREATE TRIGGER audit_logs_stamp_time
        BEFORE INSERT ON app.audit_logs
        FOR EACH ROW EXECUTE FUNCTION app.audit_logs_stamp_time()
        """
    )
    op.execute(
        """
        CREATE TRIGGER audit_logs_append_only
        BEFORE UPDATE OR DELETE ON app.audit_logs
        FOR EACH ROW EXECUTE FUNCTION app.audit_logs_are_append_only()
        """
    )
    op.execute(
        """
        CREATE TRIGGER audit_logs_no_truncate
        BEFORE TRUNCATE ON app.audit_logs
        FOR EACH STATEMENT EXECUTE FUNCTION app.audit_logs_are_append_only()
        """
    )

    # On Supabase the API role gets data access to new tables by default. At run time it may
    # add audit entries and change who holds a role, but it must not rewrite what a role can do
    # (that changes only through a reviewed migration) or alter the audit log. A local database
    # has no such role, so this does nothing there.
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'igbo_api') THEN
                REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON
                    app.roles, app.permissions, app.role_permissions
                    FROM igbo_api;
                REVOKE UPDATE, DELETE, TRUNCATE ON app.audit_logs FROM igbo_api;
            END IF;
        END
        $$
        """
    )


def downgrade() -> None:
    has_entries = op.get_bind().execute(sa.text("SELECT EXISTS (SELECT 1 FROM app.audit_logs)"))
    if has_entries.scalar() and os.environ.get("ALLOW_AUDIT_LOG_DROP") != "yes":
        raise RuntimeError(
            "Refusing to downgrade: it would delete the audit log. Export it first, "
            "then set ALLOW_AUDIT_LOG_DROP=yes."
        )
    op.drop_table("audit_logs", schema=SCHEMA)
    op.execute("DROP FUNCTION app.audit_logs_are_append_only()")
    op.execute("DROP FUNCTION app.audit_logs_stamp_time()")
    op.drop_table("user_roles", schema=SCHEMA)
    op.drop_table("role_permissions", schema=SCHEMA)
    op.drop_table("permissions", schema=SCHEMA)
    op.drop_table("roles", schema=SCHEMA)
