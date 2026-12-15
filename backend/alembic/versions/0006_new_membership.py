"""Membership applications from the public form.

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-14

Downgrading drops the table and every stored application.
"""

import sqlalchemy as sa
from alembic import op

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels: str | None = None
depends_on: str | None = None

SCHEMA = "app"


def upgrade() -> None:
    op.create_table(
        "new_membership",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("first_name", sa.String(100), nullable=False),
        sa.Column("last_name", sa.String(100), nullable=False),
        sa.Column("email", sa.String(254), nullable=False),
        sa.Column("phone", sa.String(25), nullable=False),
        sa.Column("date_of_birth", sa.Date(), nullable=False),
        sa.Column("heard_about", sa.String(30), nullable=False),
        sa.Column("heard_about_note", sa.String(200), nullable=True),
        sa.Column("status", sa.String(20), server_default="submitted", nullable=False),
        sa.Column("privacy_notice_accepted_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("privacy_notice_version", sa.String(30), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "status IN ('submitted', 'in_review', 'needs_info', 'approved', 'rejected',"
            " 'withdrawn')",
            name=op.f("ck_new_membership_status"),
        ),
        sa.CheckConstraint(
            "heard_about IN ('member', 'event', 'social_media', 'community_group', 'other')",
            name=op.f("ck_new_membership_heard_about"),
        ),
        sa.PrimaryKeyConstraint("id", name="pk_new_membership"),
        schema=SCHEMA,
    )
    op.create_index(
        "uq_new_membership_open_email",
        "new_membership",
        ["email"],
        unique=True,
        schema=SCHEMA,
        postgresql_where=sa.text("status NOT IN ('rejected', 'withdrawn')"),
    )
    op.create_index(
        "ix_app_new_membership_created_at",
        "new_membership",
        ["created_at"],
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.drop_table("new_membership", schema=SCHEMA)
