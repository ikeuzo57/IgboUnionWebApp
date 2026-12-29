import uuid
from collections.abc import Callable
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db import get_session
from app.limits import SizeLimitedRoute
from app.modules.auth.dependencies import CurrentUser, require_any_permission, require_permission
from app.modules.media import publication
from app.modules.sponsors import repository, service
from app.modules.sponsors.schemas import (
    AdminSponsorDetail,
    AdminSponsorList,
    LogoIn,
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
    except StorageUnavailable:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, detail="Logos cannot be stored right now"
        ) from None


@router.get("/sponsors", response_model=list[SponsorOut])
def list_sponsors(session: Database):
    sponsors = repository.showing(session, service.today())
    logos = publication.public_pictures(
        session, {sponsor.logo_asset_id for sponsor in sponsors if sponsor.logo_asset_id}
    )
    return [
        SponsorOut.model_validate(sponsor).model_copy(
            update={"logo": logos.get(sponsor.logo_asset_id)}
        )
        for sponsor in sponsors
    ]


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
    sponsor_id: uuid.UUID,
    data: SponsorVersionIn,
    user: Manager,
    session: Database,
    storage: Storage,
):
    return answer(
        lambda: service.set_published(session, storage, user, sponsor_id, data.version, True)
    )


@changes.post("/{sponsor_id}/hide", response_model=SponsorSaved, responses=CHANGE_ERRORS)
def hide_sponsor(
    sponsor_id: uuid.UUID,
    data: SponsorVersionIn,
    user: Manager,
    session: Database,
    storage: Storage,
):
    return answer(
        lambda: service.set_published(session, storage, user, sponsor_id, data.version, False)
    )


@changes.post("/{sponsor_id}/logo", response_model=SponsorSaved, responses=CHANGE_ERRORS)
def set_sponsor_logo(
    sponsor_id: uuid.UUID, data: LogoIn, user: Manager, session: Database, storage: Storage
):
    return answer(
        lambda: service.attach_logo(session, storage, user, sponsor_id, data.version, data.asset_id)
    )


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
