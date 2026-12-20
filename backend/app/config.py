from typing import Literal

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # Defaults to the safest value so a missing variable never exposes API docs.
    app_env: Literal["local", "uat", "production"] = "production"
    # Holds a password, so it is a secret. Without it the API starts but is not ready.
    database_url: SecretStr | None = None
    # Used only by Alembic, with a database role that may change tables. Without it Alembic uses
    # DATABASE_URL. The API role in DATABASE_URL should not be able to create or drop tables.
    migration_database_url: SecretStr | None = None
    # The public Supabase project address, such as https://<project-ref>.supabase.co. It is not a
    # secret. Sign-in tokens are checked against the signing keys it publishes. Without it, every
    # request that needs a signed-in user is refused with 503.
    supabase_url: str | None = None
    # The project's secret (service_role) key, used only to store and remove pictures. It grants
    # full access to the project: never give it to the web app. Without it uploads answer 503.
    supabase_secret_key: SecretStr | None = None

    @field_validator("supabase_url")
    @classmethod
    def supabase_url_must_be_https(cls, value: str | None) -> str | None:
        # An empty value (an unset variable passed through Compose) means "not configured".
        if not value:
            return None
        if not value.startswith("https://"):
            raise ValueError("SUPABASE_URL must start with https://")
        return value
