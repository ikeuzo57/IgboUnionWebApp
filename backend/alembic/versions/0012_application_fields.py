"""Marital status, and the birthday as month and day only.

Revision ID: 0012
Revises: 0011
Create Date: 2026-12-22

Upgrading keeps each applicant's month and day and DROPS THE YEAR of birth for good, so it is
never stored. Downgrading adds a date column back with a placeholder year (2000) and loses
every marital status and 18+ confirmation, so while any application exists it refuses to run unless
ALLOW_APPLICATION_FIELDS_DOWNGRADE=yes is set (a test database only). Database backups keep the
old dates until they expire. Running this on UAT or production needs the owner's go-ahead.
"""

import os

import sqlalchemy as sa
from alembic import op

revision: str = "0012"
down_revision: str | None = "0011"
branch_labels: str | None = None
depends_on: str | None = None

SCHEMA = "app"
TABLE = "new_membership"

# February allows the 29th (a birthday on a leap day is real); April, June, September and
# November have 30 days.
DAY_FITS_MONTH = (
    "birth_day BETWEEN 1 AND CASE WHEN birth_month = 2 THEN 29"
    " WHEN birth_month IN (4, 6, 9, 11) THEN 30 ELSE 31 END"
)


def upgrade() -> None:
    op.add_column(TABLE, sa.Column("marital_status", sa.String(10), nullable=True), schema=SCHEMA)
    op.add_column(TABLE, sa.Column("birth_month", sa.SmallInteger(), nullable=True), schema=SCHEMA)
    op.add_column(TABLE, sa.Column("birth_day", sa.SmallInteger(), nullable=True), schema=SCHEMA)
    # When the applicant said they were 18 or older. Null for applications made before it was asked.
    op.add_column(
        TABLE,
        sa.Column("adult_confirmed_at", sa.DateTime(timezone=True), nullable=True),
        schema=SCHEMA,
    )
    op.execute(
        "UPDATE app.new_membership SET birth_month = EXTRACT(MONTH FROM date_of_birth),"
        " birth_day = EXTRACT(DAY FROM date_of_birth)"
    )
    op.alter_column(TABLE, "birth_month", nullable=False, schema=SCHEMA)
    op.alter_column(TABLE, "birth_day", nullable=False, schema=SCHEMA)
    op.create_check_constraint(
        op.f("ck_new_membership_marital_status"),
        TABLE,
        "marital_status IS NULL OR marital_status IN ('single', 'married')",
        schema=SCHEMA,
    )
    op.create_check_constraint(
        op.f("ck_new_membership_birth_month"), TABLE, "birth_month BETWEEN 1 AND 12", schema=SCHEMA
    )
    op.create_check_constraint(
        op.f("ck_new_membership_birth_day_fits_month"), TABLE, DAY_FITS_MONTH, schema=SCHEMA
    )
    # Blanked first, so the old values are not left behind in the table's pages.
    op.alter_column(TABLE, "date_of_birth", nullable=True, schema=SCHEMA)
    op.execute("UPDATE app.new_membership SET date_of_birth = NULL")
    op.drop_column(TABLE, "date_of_birth", schema=SCHEMA)


def downgrade() -> None:
    # An empty table loses nothing; otherwise it must be asked for on purpose.
    held = op.get_bind().execute(sa.text("SELECT count(*) FROM app.new_membership")).scalar()
    if held and os.environ.get("ALLOW_APPLICATION_FIELDS_DOWNGRADE") != "yes":
        raise RuntimeError(
            "Downgrading 0012 invents a year of birth and loses marital status for every "
            "application. Set ALLOW_APPLICATION_FIELDS_DOWNGRADE=yes on a test database to "
            "continue."
        )
    op.add_column(TABLE, sa.Column("date_of_birth", sa.Date(), nullable=True), schema=SCHEMA)
    # 2000 was a leap year, so every stored month and day is a valid date there.
    op.execute(
        "UPDATE app.new_membership SET date_of_birth = make_date(2000, birth_month, birth_day)"
    )
    op.alter_column(TABLE, "date_of_birth", nullable=False, schema=SCHEMA)
    op.drop_constraint(op.f("ck_new_membership_birth_day_fits_month"), TABLE, schema=SCHEMA)
    op.drop_constraint(op.f("ck_new_membership_birth_month"), TABLE, schema=SCHEMA)
    op.drop_constraint(op.f("ck_new_membership_marital_status"), TABLE, schema=SCHEMA)
    op.drop_column(TABLE, "adult_confirmed_at", schema=SCHEMA)
    op.drop_column(TABLE, "birth_day", schema=SCHEMA)
    op.drop_column(TABLE, "birth_month", schema=SCHEMA)
    op.drop_column(TABLE, "marital_status", schema=SCHEMA)
