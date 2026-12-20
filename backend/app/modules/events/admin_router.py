import uuid
from collections.abc import Callable
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import AwareDatetime
from sqlalchemy.orm import Session

from app.db import get_session
from app.images import MAX_UPLOAD_BYTES, BadImage
from app.limits import SizeLimitedRoute, size_limited
from app.modules.auth.dependencies import (
    CurrentUser,
    require_any_permission,
    require_permission,
)
from app.modules.events import admin_service as service
from app.modules.events.admin_schemas import (
    AdminEventDetail,
    AdminEventPage,
    AdminView,
    EventIn,
    EventSaved,
    EventUpdateIn,
    VersionIn,
)
from app.storage import StorageUnavailable, SupabaseStorage, get_storage

PAGE_SIZE = 20
MAX_PAGE_SIZE = 50

router = APIRouter(
    tags=["event management"],
    responses={401: {"description": "Not signed in"}, 403: {"description": "Not allowed"}},
)
reads = APIRouter(prefix="/admin/events")
# Only changes carry a body, so only they limit its size.
changes = APIRouter(prefix="/admin/events", route_class=SizeLimitedRoute)
uploads = APIRouter(prefix="/admin/events", route_class=size_limited(MAX_UPLOAD_BYTES))

Reader = Annotated[CurrentUser, Depends(require_any_permission(*service.READ_PERMISSIONS))]
Manager = Annotated[CurrentUser, Depends(require_permission(service.MANAGE_PERMISSION))]
Database = Annotated[Session, Depends(get_session)]
Storage = Annotated[SupabaseStorage | None, Depends(get_storage)]

NOT_FOUND = {404: {"description": "No such event"}}
CHANGE_ERRORS = {**NOT_FOUND, 409: {"description": "Changed by someone else"}}


def answer(change: Callable[[], object]):
    try:
        return change()
    except service.NotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Not found") from None
    except service.Conflict:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Changed meanwhile") from None
    except BadImage:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Not a picture that can be used"
        ) from None
    except StorageUnavailable:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, detail="Pictures cannot be stored right now"
        ) from None
    except service.UnknownCategory:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Unknown category"
        ) from None


@reads.get("", response_model=AdminEventPage)
def list_events(
    _user: Reader,
    session: Database,
    view: AdminView = "upcoming",
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = PAGE_SIZE,
    offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
):
    return service.list_events(session, view, limit, offset)


@reads.get("/{event_id}", response_model=AdminEventDetail, responses=NOT_FOUND)
def read_event(event_id: uuid.UUID, user: Reader, session: Database):
    return answer(lambda: service.read(session, user, event_id))


@changes.post("", response_model=EventSaved, status_code=status.HTTP_201_CREATED)
def create_event(data: EventIn, user: Manager, session: Database):
    return answer(lambda: service.create(session, user, data))


@changes.post("/{event_id}", response_model=EventSaved, responses=CHANGE_ERRORS)
def update_event(event_id: uuid.UUID, data: EventUpdateIn, user: Manager, session: Database):
    return answer(lambda: service.update(session, user, event_id, data))


@changes.post("/{event_id}/publish", response_model=EventSaved, responses=CHANGE_ERRORS)
def publish_event(event_id: uuid.UUID, data: VersionIn, user: Manager, session: Database):
    return answer(lambda: service.publish(session, user, event_id, data.version))


@changes.post("/{event_id}/cancel", response_model=EventSaved, responses=CHANGE_ERRORS)
def cancel_event(event_id: uuid.UUID, data: VersionIn, user: Manager, session: Database):
    return answer(lambda: service.cancel(session, user, event_id, data.version))


@changes.post("/{event_id}/delete", response_model=EventSaved, responses=CHANGE_ERRORS)
def delete_event(
    event_id: uuid.UUID, data: VersionIn, user: Manager, session: Database, storage: Storage
):
    return answer(lambda: service.delete(session, storage, user, event_id, data.version))


async def raw_body(request: Request) -> bytes:
    return await request.body()


@uploads.post(
    "/{event_id}/image",
    response_model=EventSaved,
    responses={**CHANGE_ERRORS, 413: {"description": "Too large"}},
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"application/octet-stream": {"schema": {"format": "binary"}}},
        }
    },
)
def set_event_image(
    event_id: uuid.UUID,
    version: AwareDatetime,
    # Listed after the permission check, so nobody else's file is even read.
    user: Manager,
    data: Annotated[bytes, Depends(raw_body)],
    session: Database,
    storage: Storage,
):
    return answer(lambda: service.set_image(session, storage, user, event_id, version, data))


@changes.post("/{event_id}/image/delete", response_model=EventSaved, responses=CHANGE_ERRORS)
def remove_event_image(
    event_id: uuid.UUID, data: VersionIn, user: Manager, session: Database, storage: Storage
):
    return answer(lambda: service.remove_image(session, storage, user, event_id, data.version))


router.include_router(reads)
router.include_router(changes)
router.include_router(uploads)
