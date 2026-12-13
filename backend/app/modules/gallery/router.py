import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.db import get_session
from app.modules.gallery import repository
from app.modules.gallery.models import GalleryCategory
from app.modules.gallery.schemas import GalleryDetail, GalleryPage

router = APIRouter(tags=["gallery"])

DbSession = Annotated[Session, Depends(get_session)]


@router.get("/galleries", response_model=GalleryPage)
def list_galleries(
    session: DbSession,
    category: GalleryCategory | None = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 12,
    offset: Annotated[int, Query(ge=0, le=10_000)] = 0,
):
    items, total = repository.find_public_galleries(
        session, now=datetime.now(UTC), category=category, limit=limit, offset=offset
    )
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.get(
    "/galleries/{gallery_id}",
    response_model=GalleryDetail,
    responses={404: {"description": "Not found"}},
)
def get_gallery(session: DbSession, gallery_id: uuid.UUID):
    gallery = repository.get_public_gallery(session, gallery_id, now=datetime.now(UTC))
    if gallery is None:
        # Same answer for missing and unpublished albums, so drafts cannot be probed.
        raise HTTPException(status_code=404, detail="Gallery not found")
    return gallery
