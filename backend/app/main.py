import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import APIRouter, Depends, FastAPI, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import create_db_engine, get_session

API_PREFIX = "/api/v1"

logger = logging.getLogger(__name__)

router = APIRouter(prefix=API_PREFIX)


@router.get("/health", tags=["health"])
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/health/ready", tags=["health"], responses={503: {"description": "Not ready"}})
def ready(session: Annotated[Session, Depends(get_session)]) -> dict[str, str]:
    try:
        session.execute(text("SELECT 1"))
    except SQLAlchemyError as error:
        # Type only: driver messages name the database host and user.
        logger.warning("Database readiness check failed: %s", type(error).__name__)
        raise HTTPException(status_code=503, detail="Service unavailable") from None
    return {"status": "ok"}


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    yield
    if app.state.engine is not None:
        app.state.engine.dispose()


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()
    docs_enabled = settings.app_env != "production"
    app = FastAPI(
        title="Igbo Union API",
        docs_url=f"{API_PREFIX}/docs" if docs_enabled else None,
        openapi_url=f"{API_PREFIX}/openapi.json" if docs_enabled else None,
        redoc_url=None,
        lifespan=lifespan,
    )
    url = settings.database_url
    app.state.engine = create_db_engine(url.get_secret_value()) if url else None
    app.include_router(router)
    return app


app = create_app()
