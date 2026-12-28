import uuid
from collections.abc import Callable
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.db import get_session
from app.images import MAX_UPLOAD_BYTES, BadImage
from app.limits import SizeLimitedRoute, size_limited
from app.modules.auth.dependencies import CurrentUser, require_any_permission, require_permission
from app.modules.gallery import admin_service as service
from app.modules.gallery.admin_schemas import (
    ALT_MAX,
    CAPTION_MAX,
    AdminGalleryDetail,
    AdminGalleryPage,
    AdminPhoto,
    EventChoices,
    GalleryIn,
    GallerySaved,
    GalleryUpdateIn,
    ListStatus,
    MoveIn,
    PhotoSaved,
    PhotoUpdateIn,
    VersionIn,
)
from app.storage import StorageUnavailable, SupabaseStorage, get_storage
from app.validation import has_hidden_characters

AUTH_ERRORS = {401: {"description": "Not signed in"}, 403: {"description": "Not allowed"}}
PREFIX = "/admin/galleries"
router = APIRouter(tags=["gallery-management"], responses=AUTH_ERRORS)
reads = APIRouter(prefix=PREFIX)
# Reading has no request body, so only the routes that change something limit its size.
changes = APIRouter(prefix=PREFIX, route_class=SizeLimitedRoute)
uploads = APIRouter(prefix=PREFIX, route_class=size_limited(MAX_UPLOAD_BYTES))

Reader = Annotated[CurrentUser, Depends(require_any_permission(*service.READ_PERMISSIONS))]
Manager = Annotated[CurrentUser, Depends(require_permission(service.MANAGE_PERMISSION))]
Database = Annotated[Session, Depends(get_session)]
Storage = Annotated[SupabaseStorage | None, Depends(get_storage)]

PAGE_SIZE = 20
MAX_PAGE_SIZE = 50
MAX_OFFSET = 10_000

NOT_FOUND = {404: {"description": "No such album or photo"}}
CHANGE_ERRORS = {**NOT_FOUND, 409: {"description": "Changed by someone else, or not allowed now"}}


def answer(change: Callable[[], object]):
    try:
        return change()
    except service.NotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Not found") from None
    except service.Conflict, service.Full:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Changed meanwhile") from None
    except service.NotReady, service.BadEvent, service.LastPhoto:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Not accepted") from None
    except BadImage:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Not a picture that can be used"
        ) from None
    except StorageUnavailable:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, detail="Photos cannot be stored right now"
        ) from None


@reads.get("", response_model=AdminGalleryPage)
def list_albums(
    _user: Reader,
    session: Database,
    status_filter: Annotated[ListStatus, Query(alias="status")] = "all",
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = PAGE_SIZE,
    offset: Annotated[int, Query(ge=0, le=MAX_OFFSET)] = 0,
):
    return service.list_albums(
        session, None if status_filter == "all" else status_filter, limit, offset
    )


@reads.get("/events", response_model=EventChoices)
def event_choices(_user: Reader, session: Database):
    return service.event_choices(session)


@reads.get("/{gallery_id}", response_model=AdminGalleryDetail, responses=NOT_FOUND)
def read_album(gallery_id: uuid.UUID, user: Reader, session: Database):
    return answer(lambda: service.read(session, user, gallery_id))


@changes.post(
    "",
    response_model=GallerySaved,
    status_code=status.HTTP_201_CREATED,
    responses={422: {"description": "Not accepted"}},
)
def create_album(data: GalleryIn, user: Manager, session: Database):
    return answer(lambda: service.create(session, user, data))


@changes.post("/{gallery_id}", response_model=GallerySaved, responses=CHANGE_ERRORS)
def update_album(gallery_id: uuid.UUID, data: GalleryUpdateIn, user: Manager, session: Database):
    return answer(lambda: service.update(session, user, gallery_id, data))


@changes.post("/{gallery_id}/publish", response_model=GallerySaved, responses=CHANGE_ERRORS)
def publish_album(gallery_id: uuid.UUID, data: VersionIn, user: Manager, session: Database):
    return answer(lambda: service.publish(session, user, gallery_id, data.version))


@changes.post("/{gallery_id}/unpublish", response_model=GallerySaved, responses=CHANGE_ERRORS)
def unpublish_album(gallery_id: uuid.UUID, data: VersionIn, user: Manager, session: Database):
    return answer(lambda: service.unpublish(session, user, gallery_id, data.version))


@changes.post("/{gallery_id}/delete", response_model=GallerySaved, responses=CHANGE_ERRORS)
def delete_album(
    gallery_id: uuid.UUID, data: VersionIn, user: Manager, session: Database, storage: Storage
):
    return answer(lambda: service.delete(session, storage, user, gallery_id, data.version))


async def raw_body(request: Request) -> bytes:
    return await request.body()


@uploads.post(
    "/{gallery_id}/photos",
    response_model=PhotoSaved,
    status_code=status.HTTP_201_CREATED,
    responses={**CHANGE_ERRORS, 413: {"description": "Too large"}},
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"application/octet-stream": {"schema": {"format": "binary"}}},
        }
    },
)
def add_photo(
    gallery_id: uuid.UUID,
    alt_text: Annotated[str, Query(min_length=1, max_length=ALT_MAX)],
    # Listed after the permission check, so nobody else's file is even read.
    user: Manager,
    data: Annotated[bytes, Depends(raw_body)],
    session: Database,
    storage: Storage,
    caption: Annotated[str | None, Query(max_length=CAPTION_MAX)] = None,
):
    clean = _text(alt_text), _text(caption or "") or None
    # A caption that is not plain text is refused, as when a photo is edited, not dropped.
    if not clean[0] or (caption and caption.strip() and clean[1] is None):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Not accepted")
    return answer(
        lambda: service.add_photo(session, storage, user, gallery_id, clean[0], clean[1], data)
    )


def _text(value: str) -> str:
    """A description or caption as one plain line, or empty when it is not."""
    value = value.strip()
    if "\n" in value or "\r" in value or has_hidden_characters(value):
        return ""
    return value


@changes.post("/{gallery_id}/photos/{asset_id}", response_model=AdminPhoto, responses=CHANGE_ERRORS)
def update_photo(
    gallery_id: uuid.UUID,
    asset_id: uuid.UUID,
    data: PhotoUpdateIn,
    user: Manager,
    session: Database,
):
    return answer(lambda: service.update_photo(session, user, gallery_id, asset_id, data))


@changes.post("/{gallery_id}/photos/{asset_id}/move", status_code=204, responses=CHANGE_ERRORS)
def move_photo(
    gallery_id: uuid.UUID, asset_id: uuid.UUID, data: MoveIn, user: Manager, session: Database
):
    answer(lambda: service.move_photo(session, user, gallery_id, asset_id, data.direction))


@changes.post("/{gallery_id}/photos/{asset_id}/delete", status_code=204, responses=CHANGE_ERRORS)
def remove_photo(
    gallery_id: uuid.UUID, asset_id: uuid.UUID, user: Manager, session: Database, storage: Storage
):
    answer(lambda: service.remove_photo(session, storage, user, gallery_id, asset_id))


router.include_router(reads)
router.include_router(changes)
router.include_router(uploads)
