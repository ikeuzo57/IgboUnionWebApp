from typing import Literal

from pydantic import SecretStr
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # Defaults to the safest value so a missing variable never exposes API docs.
    app_env: Literal["local", "uat", "production"] = "production"
    # Holds a password, so it is a secret. Without it the API starts but is not ready.
    database_url: SecretStr | None = None
