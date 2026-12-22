"""Members: one record for each approved application.

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-22

Applications that were already approved get a member record. Downgrading drops the table and
every member record, so while any member exists it refuses to run unless ALLOW_MEMBERS_DROP=yes
is set (a test database only). Running this on UAT or production needs the owner's go-ahead.
"""

import os

import sqlalchemy as sa
from alembic import op

revision: str = "0013"
down_revision: str | None = "0012"
branch_labels: str | None = None
depends_on: str | None = None

SCHEMA = "app"

# "IU-2026-0001": the year of joining in St. Louis, then a counter that never restarts. The
# number is padded to four digits but never cut, so the ten-thousandth member is "10000".
FORMAT_FUNCTION = """
CREATE FUNCTION app.format_member_no(counter bigint, joined timestamptz) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
    SELECT 'IU-' || to_char(joined AT TIME ZONE 'America/Chicago', 'YYYY') || '-'
        || lpad(counter::text, greatest(4, length(counter::text)), '0')
$$
"""
NEXT_FUNCTION = """
CREATE FUNCTION app.next_member_no(joined timestamptz DEFAULT now()) RETURNS text
LANGUAGE sql VOLATILE AS $$
    SELECT app.format_member_no(nextval('app.member_no_seq'), joined)
$$
"""
MEMBER_NO = "app.next_member_no()"

DAY_FITS_MONTH = (
    "birth_day BETWEEN 1 AND CASE WHEN birth_month = 2 THEN 29"
    " WHEN birth_month IN (4, 6, 9, 11) THEN 30 ELSE 31 END"
)


def upgrade() -> None:
    op.execute("CREATE SEQUENCE app.member_no_seq")
    op.execute(FORMAT_FUNCTION)
    op.execute(NEXT_FUNCTION)
    op.create_table(
        "members",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("application_id", sa.Uuid(), nullable=False),
        sa.Column("member_no", sa.String(20), server_default=sa.text(MEMBER_NO), nullable=False),
        sa.Column("first_name", sa.String(100), nullable=False),
        sa.Column("last_name", sa.String(100), nullable=False),
        sa.Column("email", sa.String(254), nullable=False),
        sa.Column("phone", sa.String(25), nullable=False),
        sa.Column("marital_status", sa.String(10), nullable=True),
        sa.Column("birth_month", sa.SmallInteger(), nullable=False),
        sa.Column("birth_day", sa.SmallInteger(), nullable=False),
        sa.Column("status", sa.String(10), server_default="active", nullable=False),
        sa.Column("auth_user_id", sa.Uuid(), nullable=True),
        sa.Column(
            "joined_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint("status IN ('active', 'inactive')", name=op.f("ck_members_status")),
        sa.CheckConstraint(
            "marital_status IS NULL OR marital_status IN ('single', 'married')",
            name=op.f("ck_members_marital_status"),
        ),
        sa.CheckConstraint("birth_month BETWEEN 1 AND 12", name=op.f("ck_members_birth_month")),
        sa.CheckConstraint(DAY_FITS_MONTH, name=op.f("ck_members_birth_day_fits_month")),
        sa.ForeignKeyConstraint(
            ["application_id"],
            [f"{SCHEMA}.new_membership.id"],
            name=op.f("fk_members_application_id_new_membership"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_members")),
        sa.UniqueConstraint("application_id", name=op.f("uq_members_application_id")),
        sa.UniqueConstraint("member_no", name=op.f("uq_members_member_no")),
        sa.UniqueConstraint("auth_user_id", name=op.f("uq_members_auth_user_id")),
        schema=SCHEMA,
    )
    op.create_index(op.f("ix_app_members_status"), "members", ["status"], schema=SCHEMA)
    # Why a status or marital status was changed. For officers only: it is not in the audit log.
    op.create_table(
        "member_changes",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("member_id", sa.Uuid(), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("note", sa.String(500), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "kind IN ('status', 'marital_status')", name=op.f("ck_member_changes_kind")
        ),
        sa.ForeignKeyConstraint(
            ["member_id"],
            [f"{SCHEMA}.members.id"],
            name=op.f("fk_member_changes_member_id_members"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_member_changes")),
        schema=SCHEMA,
    )
    op.create_index(
        op.f("ix_app_member_changes_member_id"), "member_changes", ["member_id"], schema=SCHEMA
    )
    # Applications approved before members existed, in the order they were decided, numbered by
    # the year they were decided.
    op.execute(
        "INSERT INTO app.members (id, application_id, member_no, first_name, last_name, email,"
        " phone, marital_status, birth_month, birth_day, joined_at)"
        " SELECT gen_random_uuid(), id, app.next_member_no(joined),"
        " first_name, last_name, email, phone, marital_status, birth_month, birth_day, joined"
        " FROM (SELECT *, COALESCE(decided_at, created_at) AS joined FROM app.new_membership"
        " WHERE status = 'approved' ORDER BY COALESCE(decided_at, created_at), id) AS approved"
    )


def downgrade() -> None:
    held = op.get_bind().execute(sa.text("SELECT count(*) FROM app.members")).scalar()
    if held and os.environ.get("ALLOW_MEMBERS_DROP") != "yes":
        raise RuntimeError(
            "Downgrading 0013 deletes every member record. "
            "Set ALLOW_MEMBERS_DROP=yes on a test database to continue."
        )
    op.drop_table("member_changes", schema=SCHEMA)
    op.drop_table("members", schema=SCHEMA)
    op.execute("DROP FUNCTION app.next_member_no(timestamptz)")
    op.execute("DROP FUNCTION app.format_member_no(bigint, timestamptz)")
    op.execute("DROP SEQUENCE app.member_no_seq")
