import uuid
from collections.abc import Callable
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import AwareDatetime
from sqlalchemy.orm import Session

from app.db import get_session
from app.images import MAX_UPLOAD_BYTES, BadImage
from app.limits import SizeLimitedRoute, size_limited
from app.modules.auth.dependencies import CurrentUser, require_any_permission, require_permission
from app.modules.sponsors import repository, service
from app.modules.sponsors.schemas import (
    AdminSponsorDetail,
    AdminSponsorList,
    SponsorIn,
    SponsorOut,
    SponsorSaved,
    SponsorUpdateIn,
    SponsorVersionIn,
)
from app.storage import StorageUnavailable, SupabaseStorage, get_storage

router = APIRouter(tags=["sponsors"])
reads = APIRouter(prefix="/admin/sponsors")
changes = APIRouter(prefix="/admin/sponsors", route_class=SizeLimitedRoute)
uploads = APIRouter(prefix="/admin/sponsors", route_class=size_limited(MAX_UPLOAD_BYTES))

Reader = Annotated[CurrentUser, Depends(require_any_permission(*service.READ_PERMISSIONS))]
Manager = Annotated[CurrentUser, Depends(require_permission(service.MANAGE_PERMISSION))]
Database = Annotated[Session, Depends(get_session)]
Storage = Annotated[SupabaseStorage | None, Depends(get_storage)]

SIGN_IN_ERRORS = {401: {"description": "Not signed in"}, 403: {"description": "Not allowed"}}
NOT_FOUND = {**SIGN_IN_ERRORS, 404: {"description": "No such sponsor"}}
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
            status.HTTP_503_SERVICE_UNAVAILABLE, detail="Logos cannot be stored right now"
        ) from None


@router.get("/sponsors", response_model=list[SponsorOut])
def list_sponsors(session: Database):
    return repository.showing(session, service.today())


@reads.get("", response_model=AdminSponsorList, responses=SIGN_IN_ERRORS)
def list_all(_user: Reader, session: Database):
    return service.list_all(session)


@reads.get("/{sponsor_id}", response_model=AdminSponsorDetail, responses=NOT_FOUND)
def read_sponsor(sponsor_id: uuid.UUID, user: Reader, session: Database):
    return answer(lambda: service.read(session, user, sponsor_id))


@changes.post(
    "",
    response_model=SponsorSaved,
    status_code=status.HTTP_201_CREATED,
    responses=SIGN_IN_ERRORS,
)
def create_sponsor(data: SponsorIn, user: Manager, session: Database):
    return service.create(session, user, data)


@changes.post("/{sponsor_id}", response_model=SponsorSaved, responses=CHANGE_ERRORS)
def update_sponsor(sponsor_id: uuid.UUID, data: SponsorUpdateIn, user: Manager, session: Database):
    return answer(lambda: service.update(session, user, sponsor_id, data))


@changes.post("/{sponsor_id}/publish", response_model=SponsorSaved, responses=CHANGE_ERRORS)
def publish_sponsor(
    sponsor_id: uuid.UUID, data: SponsorVersionIn, user: Manager, session: Database
):
    return answer(lambda: service.set_published(session, user, sponsor_id, data.version, True))


@changes.post("/{sponsor_id}/hide", response_model=SponsorSaved, responses=CHANGE_ERRORS)
def hide_sponsor(sponsor_id: uuid.UUID, data: SponsorVersionIn, user: Manager, session: Database):
    return answer(lambda: service.set_published(session, user, sponsor_id, data.version, False))


async def raw_body(request: Request) -> bytes:
    return await request.body()


@uploads.post(
    "/{sponsor_id}/logo",
    response_model=SponsorSaved,
    responses={**CHANGE_ERRORS, 413: {"description": "Too large"}},
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"application/octet-stream": {"schema": {"format": "binary"}}},
        }
    },
)
def set_sponsor_logo(
    sponsor_id: uuid.UUID,
    version: AwareDatetime,
    # Listed after the permission check, so nobody else's file is even read.
    user: Manager,
    data: Annotated[bytes, Depends(raw_body)],
    session: Database,
    storage: Storage,
):
    return answer(lambda: service.set_logo(session, storage, user, sponsor_id, version, data))


@changes.post("/{sponsor_id}/logo/delete", response_model=SponsorSaved, responses=CHANGE_ERRORS)
def remove_sponsor_logo(
    sponsor_id: uuid.UUID,
    data: SponsorVersionIn,
    user: Manager,
    session: Database,
    storage: Storage,
):
    return answer(lambda: service.remove_logo(session, storage, user, sponsor_id, data.version))


router.include_router(reads)
router.include_router(changes)
router.include_router(uploads)
