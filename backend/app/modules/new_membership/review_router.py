import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.db import get_session
from app.limits import SizeLimitedRoute
from app.modules.auth.dependencies import CurrentUser, require_any_permission
from app.modules.dues.schemas import ApprovalPaymentIn
from app.modules.dues.service import BadDate, ExceedsBalance
from app.modules.new_membership import review_service as service
from app.modules.new_membership.review_schemas import (
    ApplicationDetail,
    ApplicationPage,
    DecisionOut,
    ListView,
    RejectIn,
)

PAGE_SIZE = 20
MAX_PAGE_SIZE = 50


# Reading has no request body, so only the decision routes limit its size.
router = APIRouter(
    prefix="/admin/applications",
    tags=["application review"],
    responses={401: {"description": "Not signed in"}, 403: {"description": "Not allowed"}},
)
decisions = APIRouter(route_class=SizeLimitedRoute)

Reader = Annotated[CurrentUser, Depends(require_any_permission(*service.READ_PERMISSIONS))]
Decider = Annotated[CurrentUser, Depends(require_any_permission(*service.DECIDE_PERMISSIONS))]
Database = Annotated[Session, Depends(get_session)]

NOT_FOUND = {404: {"description": "No such application"}}
DECISION_ERRORS = {**NOT_FOUND, 409: {"description": "Already decided"}}


def refusal(error: Exception) -> HTTPException:
    if isinstance(error, service.NotFound):
        return HTTPException(status.HTTP_404_NOT_FOUND, detail="Not found")
    if isinstance(error, service.OwnApplication):
        return HTTPException(status.HTTP_403_FORBIDDEN, detail="Forbidden")
    return HTTPException(status.HTTP_409_CONFLICT, detail="Already decided")


@router.get("", response_model=ApplicationPage)
def list_applications(
    user: Reader,
    session: Database,
    view: ListView = "pending",
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = PAGE_SIZE,
    offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
):
    return service.list_applications(session, user, view, limit, offset)


@router.get("/{application_id}", response_model=ApplicationDetail, responses=NOT_FOUND)
def read_application(application_id: uuid.UUID, user: Reader, session: Database):
    try:
        return service.read(session, user, application_id)
    except service.NotFound as error:
        raise refusal(error) from None


@decisions.post("/{application_id}/approve", response_model=DecisionOut, responses=DECISION_ERRORS)
def approve(application_id: uuid.UUID, data: ApprovalPaymentIn, user: Decider, session: Database):
    try:
        return DecisionOut(status=service.approve(session, user, application_id, data))
    except (service.NotFound, service.OwnApplication, service.AlreadyDecided) as error:
        raise refusal(error) from None
    except BadDate, ExceedsBalance:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="The payment is not accepted"
        ) from None


@decisions.post("/{application_id}/reject", response_model=DecisionOut, responses=DECISION_ERRORS)
def reject(application_id: uuid.UUID, data: RejectIn, user: Decider, session: Database):
    try:
        return DecisionOut(
            status=service.reject(session, user, application_id, data.reason, data.seen_status)
        )
    except (service.NotFound, service.OwnApplication, service.AlreadyDecided) as error:
        raise refusal(error) from None


router.include_router(decisions)
