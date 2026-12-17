from typing import Literal

from pydantic import SecretStr
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # Defaults to the safest value so a missing variable never exposes API docs.
    app_env: Literal["local", "uat", "production"] = "production"
    # Holds a password, so it is a secret. Without it the API starts but is not ready.
    database_url: SecretStr | None = None
    # Used only by Alembic, with a database role that may change tables. Without it Alembic uses
    # DATABASE_URL. The API role in DATABASE_URL should not be able to create or drop tables.
    migration_database_url: SecretStr | None = None
