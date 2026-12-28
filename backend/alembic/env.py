from logging.config import fileConfig

from alembic import context
from sqlalchemy.schema import CreateSchema

from app.config import Settings
from app.db import SCHEMA, Base, create_db_engine, require_tls_outside_local
from app.modules.attendance import models as attendance_models  # noqa: F401 - registers the tables
from app.modules.auth import models as auth_models  # noqa: F401 - registers the tables
from app.modules.contact import models as contact_models  # noqa: F401 - registers the tables
from app.modules.dues import models as dues_models  # noqa: F401 - registers the tables
from app.modules.events import models as events_models  # noqa: F401 - registers the tables
from app.modules.gallery import models as gallery_models  # noqa: F401 - registers the tables
from app.modules.media import models as media_models  # noqa: F401 - registers the tables
from app.modules.members import models as members_models  # noqa: F401 - registers the tables
from app.modules.new_membership import models as new_membership_models  # noqa: F401 - registers the tables
from app.modules.roles import models as roles_models  # noqa: F401 - registers the tables
from app.modules.sponsors import models as sponsors_models  # noqa: F401 - registers the tables
from app.modules.stats import models as stats_models  # noqa: F401 - registers the tables

# Tests switch this off so Alembic does not replace pytest's log handlers.
if context.config.config_file_name and context.config.attributes.get("configure_logger", True):
    fileConfig(context.config.config_file_name, disable_existing_loggers=False)


def include_name(name: str | None, type_: str, parent_names: dict) -> bool:
    # Leave Supabase-owned schemas (auth, storage, public) alone.
    return type_ != "schema" or name == SCHEMA


def run_migrations() -> None:
    settings = Settings()
    # The migration role may change tables; the API role may not, so Alembic prefers its own URL.
    url = settings.migration_database_url or settings.database_url
    if url is None:
        raise SystemExit("DATABASE_URL is not set")
    require_tls_outside_local(url.get_secret_value(), settings.app_env)
    engine = create_db_engine(url.get_secret_value())
    with engine.connect() as connection:
        # Must exist before Alembic can create its version table inside it. On Supabase the
        # schema is created by the owner in the runbook, because the migration role has no
        # right to create schemas; CREATE SCHEMA IF NOT EXISTS would still be refused.
        if not connection.dialect.has_schema(connection, SCHEMA):
            connection.execute(CreateSchema(SCHEMA))
        # Always end the transaction the check above started. If it stayed open, Alembic
        # would join it instead of committing, and every migration would be rolled back.
        connection.commit()
        context.configure(
            connection=connection,
            target_metadata=Base.metadata,
            version_table_schema=SCHEMA,
            include_schemas=True,
            include_name=include_name,
            compare_type=True,
        )
        with context.begin_transaction():
            context.run_migrations()
    engine.dispose()


if context.is_offline_mode():
    raise SystemExit("Offline SQL mode is not supported")
run_migrations()
