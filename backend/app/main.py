from fastapi import APIRouter, FastAPI

from app.config import Settings

API_PREFIX = "/api/v1"

router = APIRouter(prefix=API_PREFIX)


@router.get("/health", tags=["health"])
def health() -> dict[str, str]:
    return {"status": "ok"}


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()
    docs_enabled = settings.app_env != "production"
    app = FastAPI(
        title="Igbo Union API",
        docs_url=f"{API_PREFIX}/docs" if docs_enabled else None,
        openapi_url=f"{API_PREFIX}/openapi.json" if docs_enabled else None,
        redoc_url=None,
    )
    app.include_router(router)
    return app


app = create_app()
