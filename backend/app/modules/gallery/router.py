import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.db import get_session
from app.modules.gallery import repository
from app.modules.gallery.models import GalleryCategory
from app.modules.gallery.schemas import GalleryDetail, GalleryPage
from app.modules.media import publication

router = APIRouter(tags=["gallery"])

DbSession = Annotated[Session, Depends(get_session)]


def _fill(session: Session, photos: list[tuple[dict, str]]) -> None:
    """Give photos from the image library their public sizes and a description (the album's title
    stands in when nobody wrote one), with one query for all of them. Older photos are left as
    they are. Each photo comes with the title of the album it is shown for."""
    library = [(photo, title) for photo, title in photos if photo.get("library")]
    pictures = publication.public_pictures(session, {photo["id"] for photo, _ in library})
    for photo, title in library:
        picture = pictures.get(photo["id"])
        photo["sizes"] = picture.sizes if picture else []
        if not photo["decorative"] and not photo["alt_text"]:
            photo["alt_text"] = f"Photo from {title}"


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
    _fill(session, [(item["cover"], item["title"]) for item in items if item["cover"] is not None])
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
    _fill(session, [(photo, gallery["title"]) for photo in gallery["photos"]])
    return gallery
