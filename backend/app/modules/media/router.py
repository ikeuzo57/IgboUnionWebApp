import uuid
from collections.abc import Callable
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response, status
from sqlalchemy.orm import Session

from app.db import get_session
from app.limits import SizeLimitedRoute, size_limited
from app.modules.auth.dependencies import CurrentUser, current_user
from app.modules.media import processing, service
from app.modules.media.schemas import (
    ALT_MAX,
    MediaImage,
    MediaImagePage,
    MediaImageUpdate,
    Purpose,
    one_plain_line,
)
from app.storage import StorageUnavailable, SupabaseStorage, get_storage

PREFIX = "/media/images"
# The photo plus the little that surrounds it in the request.
MAX_BODY_BYTES = 12 * 1024 * 1024 + 64 * 1024
RETRY_KEY = r"^[A-Za-z0-9_-]{8,64}$"

router = APIRouter(
    tags=["media"],
    responses={401: {"description": "Not signed in"}, 403: {"description": "Not allowed"}},
)
reads = APIRouter(prefix=PREFIX)
# Reading has no request body, so only the routes that change something limit its size.
changes = APIRouter(prefix=PREFIX, route_class=SizeLimitedRoute)
uploads = APIRouter(prefix=PREFIX, route_class=size_limited(MAX_BODY_BYTES))

Signed = Annotated[CurrentUser, Depends(current_user)]
Database = Annotated[Session, Depends(get_session)]
Storage = Annotated[SupabaseStorage | None, Depends(get_storage)]

UPLOAD_ERRORS = {
    404: {"description": "No such member"},
    409: {
        "description": "The retry key was used for a different photo, or is still being worked on"
    },
    413: {"description": "Too large"},
    415: {"description": "Not a JPEG, PNG or WebP picture"},
    422: {"description": "Not accepted"},
    429: {"description": "Too many photos waiting; try again shortly"},
    503: {"description": "Busy or storage unavailable; try again shortly"},
}
NOT_FOUND = {404: {"description": "No such picture, or not one this person may see"}}
CHANGE_ERRORS = {**NOT_FOUND, 409: {"description": "In use"}, 422: {"description": "Not accepted"}}


def get_limits(request: Request) -> service.Limits:
    return request.app.state.media


Limits = Annotated[service.Limits, Depends(get_limits)]


def answer(work: Callable[[], object]):
    try:
        return work()
    except service.NotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Not found") from None
    except service.Forbidden:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Forbidden") from None
    except service.Conflict:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Conflict") from None
    except service.NotAccepted:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Not accepted") from None
    except service.TooMany as many:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many pictures for now",
            headers={"Retry-After": str(many.retry_after)},
        ) from None
    except processing.TooLarge:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, detail="Too large") from None
    except processing.Unsupported:
        raise HTTPException(
            status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, detail="Not a picture that can be used"
        ) from None
    except processing.Refused:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Not a picture that can be used"
        ) from None
    except processing.Busy as busy:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS
            if busy.queue_full
            else status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Busy, try again shortly",
            headers={"Retry-After": str(busy.retry_after)},
        ) from None
    except StorageUnavailable:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Pictures cannot be stored right now",
            headers={"Retry-After": "30"},
        ) from None


def upload_gate(
    purpose: Annotated[Purpose, Query()], user: Signed, session: Database
) -> CurrentUser:
    """Before the photo is read: someone who could not upload it is turned away, and the database
    connection is let go, so a slow upload does not hold one."""
    if not service.may_upload(session, user, purpose):
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Forbidden")
    session.commit()
    return user


Uploader = Annotated[CurrentUser, Depends(upload_gate)]


async def raw_body(request: Request, _user: Uploader) -> bytes:
    """The body, counted as it arrives, so a request that lies about its size is still stopped."""
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > MAX_BODY_BYTES:
            raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, detail="Too large")
    return bytes(body)


@uploads.post(
    "",
    response_model=MediaImage,
    status_code=status.HTTP_201_CREATED,
    responses={
        **UPLOAD_ERRORS,
        200: {"description": "A retry: the picture the first request made", "model": MediaImage},
    },
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"application/octet-stream": {"schema": {"format": "binary"}}},
        }
    },
)
def upload(
    purpose: Annotated[Purpose, Query()],
    retry_key: Annotated[str, Header(alias="Idempotency-Key", pattern=RETRY_KEY)],
    # The body is read only for someone who may upload (see upload_gate).
    user: Uploader,
    data: Annotated[bytes, Depends(raw_body)],
    session: Database,
    storage: Storage,
    limits: Limits,
    response: Response,
    alt_text: Annotated[str | None, Query(max_length=ALT_MAX)] = None,
    decorative: bool = False,
    focal_x: Annotated[float | None, Query(ge=0, le=1)] = None,
    focal_y: Annotated[float | None, Query(ge=0, le=1)] = None,
    member_id: uuid.UUID | None = None,
):
    try:
        description = one_plain_line(alt_text)
    except ValueError:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Not accepted") from None
    if (focal_x is None) != (focal_y is None):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Not accepted")
    params = service.UploadParams(purpose, description, decorative, focal_x, focal_y, member_id)
    image, created = answer(
        lambda: service.upload(session, storage, limits, user, params, data, retry_key)
    )
    response.status_code = status.HTTP_201_CREATED if created else status.HTTP_200_OK
    return image


@reads.get("", response_model=MediaImagePage)
def list_images(
    user: Signed,
    session: Database,
    purpose: Annotated[Purpose | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 24,
    offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
):
    return answer(lambda: service.list_images(session, user, purpose, limit, offset))


@reads.get("/{image_id}", response_model=MediaImage, responses=NOT_FOUND)
def read_image(image_id: uuid.UUID, user: Signed, session: Database):
    return answer(lambda: service.read(session, user, image_id))


@reads.get(
    "/{image_id}/variants/{variant_id}",
    response_class=Response,
    responses={
        200: {"content": {"image/webp": {"schema": {"format": "binary"}}}},
        **NOT_FOUND,
        503: {"description": "Storage unavailable"},
    },
)
def read_variant(
    image_id: uuid.UUID, variant_id: uuid.UUID, user: Signed, session: Database, storage: Storage
):
    data, media_type = answer(
        lambda: service.read_variant(session, storage, user, image_id, variant_id)
    )
    # Private: only the person who may see it, and never kept by a shared cache.
    return Response(
        content=data,
        media_type=media_type,
        headers={
            "Cache-Control": "private, no-store",
            "Vary": "Authorization",
            "X-Content-Type-Options": "nosniff",
            "Cross-Origin-Resource-Policy": "same-origin",
        },
    )


# Changes are POSTs, like the rest of the officers' API: the size check needs a declared body.
@changes.post("/{image_id}", response_model=MediaImage, responses=CHANGE_ERRORS)
def update_image(image_id: uuid.UUID, data: MediaImageUpdate, user: Signed, session: Database):
    return answer(lambda: service.update(session, user, image_id, data))


@changes.post("/{image_id}/delete", status_code=204, responses=CHANGE_ERRORS)
def delete_image(image_id: uuid.UUID, user: Signed, session: Database, storage: Storage):
    answer(lambda: service.delete(session, storage, user, image_id))


router.include_router(reads)
router.include_router(changes)
router.include_router(uploads)
