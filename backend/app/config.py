from typing import Literal

from pydantic import Field, SecretStr, field_validator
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
    # The image module (IMG-001). How many photos are processed at once: the planned server has one
    # CPU and 2 GB, and a large photo takes a few hundred MB while it is decoded, so the default is
    # one. A larger server can raise it. The largest photo accepted, in bytes (12 MiB at most).
    media_processing_slots: int = Field(default=1, ge=1, le=4)
    media_max_upload_bytes: int = Field(default=12 * 1024 * 1024, ge=1, le=12 * 1024 * 1024)

    @field_validator("supabase_url")
    @classmethod
    def supabase_url_must_be_https(cls, value: str | None) -> str | None:
        # An empty value (an unset variable passed through Compose) means "not configured".
        if not value:
            return None
        if not value.startswith("https://"):
            raise ValueError("SUPABASE_URL must start with https://")
        return value
