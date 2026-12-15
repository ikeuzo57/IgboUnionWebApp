from logging.config import fileConfig

from alembic import context
from sqlalchemy.schema import CreateSchema

from app.config import Settings
from app.db import SCHEMA, Base, create_db_engine
from app.modules.contact import models as contact_models  # noqa: F401 - registers the tables
from app.modules.events import models as events_models  # noqa: F401 - registers the tables
from app.modules.gallery import models as gallery_models  # noqa: F401 - registers the tables
from app.modules.new_membership import models as new_membership_models  # noqa: F401 - registers the tables
from app.modules.stats import models as stats_models  # noqa: F401 - registers the tables

# Tests switch this off so Alembic does not replace pytest's log handlers.
if context.config.config_file_name and context.config.attributes.get("configure_logger", True):
    fileConfig(context.config.config_file_name, disable_existing_loggers=False)


def include_name(name: str | None, type_: str, parent_names: dict) -> bool:
    # Leave Supabase-owned schemas (auth, storage, public) alone.
    return type_ != "schema" or name == SCHEMA


def run_migrations() -> None:
    url = Settings().database_url
    if url is None:
        raise SystemExit("DATABASE_URL is not set")
    engine = create_db_engine(url.get_secret_value())
    with engine.connect() as connection:
        # Must exist before Alembic can create its version table inside it.
        connection.execute(CreateSchema(SCHEMA, if_not_exists=True))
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
