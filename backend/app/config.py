from typing import Literal

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # Defaults to the safest value so a missing variable never exposes API docs.
    app_env: Literal["local", "uat", "production"] = "production"
