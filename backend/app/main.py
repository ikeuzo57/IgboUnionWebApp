import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import OperationalError, SQLAlchemyError
from sqlalchemy.exc import TimeoutError as PoolTimeoutError
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import create_db_engine, get_session, require_tls_outside_local
from app.modules.attendance.router import router as attendance_router
from app.modules.audit.router import router as audit_router
from app.modules.auth.router import router as auth_router
from app.modules.auth.tokens import TokenVerifier
from app.modules.contact.router import router as contact_router
from app.modules.dashboard.router import router as dashboard_router
from app.modules.dues.router import router as dues_router
from app.modules.events.admin_router import router as event_admin_router
from app.modules.events.router import router as events_router
from app.modules.gallery.admin_router import router as gallery_admin_router
from app.modules.gallery.router import router as gallery_router
from app.modules.media import processing
from app.modules.media import service as media_service
from app.modules.media.router import router as media_router
from app.modules.members.router import router as members_router
from app.modules.messages.router import router as messages_router
from app.modules.new_membership.review_router import router as review_router
from app.modules.new_membership.router import router as new_membership_router
from app.modules.portal.router import router as portal_router
from app.modules.roles.router import router as roles_router
from app.modules.sponsors.router import router as sponsors_router
from app.modules.stats.router import router as stats_router
from app.storage import SupabaseStorage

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


async def keep_admin_private(request: Request, call_next):
    """No cache may keep an officer's answers or a private picture, refusals included."""
    response = await call_next(request)
    if request.url.path.startswith(
        (f"{API_PREFIX}/admin/", f"{API_PREFIX}/media/", f"{API_PREFIX}/me/")
    ):
        response.headers["Cache-Control"] = "private, no-store"
        response.headers["Vary"] = "Authorization"
    return response


def database_unavailable(request: Request, error: Exception) -> JSONResponse:
    logger.warning("Database unavailable: %s", type(error).__name__)
    return JSONResponse(status_code=503, content={"detail": "Service unavailable"})


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    yield
    if app.state.engine is not None:
        app.state.engine.dispose()


async def invalid_request(_request: Request, error: RequestValidationError) -> JSONResponse:
    """The default 422 body, minus the `input` and `ctx` FastAPI adds.

    Those echo back what the visitor sent, such as a birthday or a message. Where the
    problem is and why is all the form needs.
    """
    problems = [
        {"type": item["type"], "loc": list(item["loc"]), "msg": item["msg"]}
        for item in error.errors()
    ]
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, content={"detail": problems}
    )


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
    if settings.migration_database_url and settings.app_env != "local":
        # It belongs to the migration job only. An API that holds it could change tables.
        raise ValueError("MIGRATION_DATABASE_URL must not be set for the API outside local")
    url = settings.database_url
    if url:
        require_tls_outside_local(url.get_secret_value(), settings.app_env)
    app.state.engine = create_db_engine(url.get_secret_value()) if url else None
    app.state.token_verifier = (
        TokenVerifier.for_project(settings.supabase_url) if settings.supabase_url else None
    )
    app.middleware("http")(keep_admin_private)
    secret = settings.supabase_secret_key
    app.state.storage = (
        SupabaseStorage(settings.supabase_url, secret.get_secret_value())
        if settings.supabase_url and secret and secret.get_secret_value()
        else None
    )
    # How many photos are worked on at once, and the largest accepted (see Settings).
    app.state.media = media_service.Limits(
        settings.media_max_upload_bytes, processing.Gate(settings.media_processing_slots)
    )
    app.include_router(router)
    app.include_router(auth_router, prefix=API_PREFIX)
    app.include_router(events_router, prefix=API_PREFIX)
    app.include_router(stats_router, prefix=API_PREFIX)
    app.include_router(gallery_router, prefix=API_PREFIX)
    app.include_router(contact_router, prefix=API_PREFIX)
    app.include_router(messages_router, prefix=API_PREFIX)
    app.include_router(members_router, prefix=API_PREFIX)
    app.include_router(dues_router, prefix=API_PREFIX)
    app.include_router(attendance_router, prefix=API_PREFIX)
    app.include_router(roles_router, prefix=API_PREFIX)
    app.include_router(media_router, prefix=API_PREFIX)
    app.include_router(portal_router, prefix=API_PREFIX)
    app.include_router(dashboard_router, prefix=API_PREFIX)
    app.include_router(gallery_admin_router, prefix=API_PREFIX)
    app.include_router(audit_router, prefix=API_PREFIX)
    app.include_router(new_membership_router, prefix=API_PREFIX)
    app.include_router(review_router, prefix=API_PREFIX)
    app.include_router(sponsors_router, prefix=API_PREFIX)
    app.include_router(event_admin_router, prefix=API_PREFIX)
    app.add_exception_handler(RequestValidationError, invalid_request)
    app.add_exception_handler(OperationalError, database_unavailable)
    # Raised when every pooled connection is busy.
    app.add_exception_handler(PoolTimeoutError, database_unavailable)
    return app


app = create_app()
