import uuid
from collections.abc import Callable
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.db import get_session
from app.limits import SizeLimitedRoute
from app.modules.auth.dependencies import CurrentUser, require_any_permission, require_permission
from app.modules.dues import service
from app.modules.dues.schemas import (
    ApprovalList,
    DuesPage,
    GenerateIn,
    GenerateOut,
    MemberDues,
    PaymentSaved,
    ReasonIn,
    RecordPaymentIn,
)

PAGE_SIZE = 20
MAX_PAGE_SIZE = 50
SEARCH_MAX = 100
MAX_OFFSET = 10_000

router = APIRouter(
    prefix="/admin/dues",
    tags=["dues"],
    responses={401: {"description": "Not signed in"}, 403: {"description": "Not allowed"}},
)
# Reading has no request body, so only the routes that change something limit its size.
changes = APIRouter(route_class=SizeLimitedRoute)

Reader = Annotated[CurrentUser, Depends(require_any_permission(*service.READ_PERMISSIONS))]
Manager = Annotated[CurrentUser, Depends(require_permission(service.MANAGE_PERMISSION))]
Decider = Annotated[CurrentUser, Depends(require_any_permission(*service.DECIDE_PERMISSIONS))]
Database = Annotated[Session, Depends(get_session)]

NOT_FOUND = {404: {"description": "No such member or payment"}}
CHANGE_ERRORS = {**NOT_FOUND, 409: {"description": "Changed by someone else, or not allowed now"}}


def answer(change: Callable[[], object]):
    try:
        return change()
    except service.NotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Not found") from None
    except service.OwnEntry:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Forbidden") from None
    except service.ExceedsBalance, service.BadDate, service.BadYear:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Not accepted") from None
    except service.Conflict, service.PossibleDuplicate:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Conflict") from None


@router.get("/members", response_model=DuesPage)
def list_members(
    user: Reader,
    session: Database,
    q: Annotated[str | None, Query(max_length=SEARCH_MAX)] = None,
    owing: bool = False,
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = PAGE_SIZE,
    offset: Annotated[int, Query(ge=0, le=MAX_OFFSET)] = 0,
):
    return service.list_members(session, user, (q or "").strip() or None, owing, limit, offset)


@router.get("/members/{member_id}", response_model=MemberDues, responses=NOT_FOUND)
def read_member(member_id: uuid.UUID, user: Reader, session: Database):
    return answer(lambda: service.read(session, user, member_id))


@router.get("/approvals", response_model=ApprovalList)
def approvals(user: Reader, session: Database):
    return service.approvals(session, user)


@changes.post(
    "/members/{member_id}/payments",
    response_model=PaymentSaved,
    status_code=status.HTTP_201_CREATED,
    responses={**CHANGE_ERRORS, 422: {"description": "More than is owed, or a bad date"}},
)
def record_payment(member_id: uuid.UUID, data: RecordPaymentIn, user: Manager, session: Database):
    return answer(lambda: service.record_payment(session, user, member_id, data))


@changes.post(
    "/payments/{payment_id}/approve", response_model=PaymentSaved, responses=CHANGE_ERRORS
)
def approve_payment(payment_id: uuid.UUID, user: Decider, session: Database):
    return answer(lambda: service.approve(session, user, payment_id))


@changes.post("/payments/{payment_id}/reject", response_model=PaymentSaved, responses=CHANGE_ERRORS)
def reject_payment(payment_id: uuid.UUID, data: ReasonIn, user: Decider, session: Database):
    return answer(lambda: service.reject(session, user, payment_id, data.reason))


@changes.post(
    "/payments/{payment_id}/reverse",
    response_model=PaymentSaved,
    status_code=status.HTTP_201_CREATED,
    responses=CHANGE_ERRORS,
)
def reverse_payment(payment_id: uuid.UUID, data: ReasonIn, user: Manager, session: Database):
    return answer(lambda: service.reverse(session, user, payment_id, data.reason))


@changes.post("/generate", response_model=GenerateOut, responses={422: {"description": "Bad year"}})
def generate(data: GenerateIn, user: Manager, session: Database):
    return answer(lambda: service.generate(session, user, data.year))


router.include_router(changes)
