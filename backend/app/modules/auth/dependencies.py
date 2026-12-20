import logging
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.db import get_session
from app.modules.auth import repository
from app.modules.auth.tokens import KeysUnavailable, TokenRefused, TokenVerifier

logger = logging.getLogger(__name__)

# A member holds no permission and reaches only their own pages, so a second factor is not
# demanded of them. Every other role is an officer, and officers need one.
MFA_EXEMPT_ROLES = frozenset({"MEMBER"})


@dataclass(frozen=True)
class CurrentUser:
    id: uuid.UUID
    email: str | None
    roles: frozenset[str]
    permissions: frozenset[str]
    aal: str

    @property
    def mfa_verified(self) -> bool:
        return self.aal == "aal2"

    @property
    def mfa_required(self) -> bool:
        return bool(self.roles - MFA_EXEMPT_ROLES)


def unauthorized() -> HTTPException:
    # The same answer for every fault, so a caller learns nothing about which check failed.
    return HTTPException(
        status.HTTP_401_UNAUTHORIZED,
        detail="Not authenticated",
        headers={"WWW-Authenticate": "Bearer"},
    )


def forbidden() -> HTTPException:
    return HTTPException(status.HTTP_403_FORBIDDEN, detail="Forbidden")


def bearer_token(request: Request) -> str:
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    token = token.strip()
    if scheme.lower() != "bearer" or not token or " " in token:
        raise unauthorized()
    return token


def current_user(
    request: Request, session: Annotated[Session, Depends(get_session)]
) -> CurrentUser:
    verifier: TokenVerifier | None = request.app.state.token_verifier
    if verifier is None:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail="Service unavailable")
    token = bearer_token(request)
    try:
        claims = verifier.verify(token)
    except TokenRefused as refused:
        # The reason is a fixed word. The token and what it claimed are never logged.
        logger.info("Token refused: %s", refused.reason)
        raise unauthorized() from None
    except KeysUnavailable:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, detail="Service unavailable"
        ) from None
    roles, permissions = repository.roles_and_permissions(session, claims.user_id)
    return CurrentUser(
        id=claims.user_id,
        email=claims.email,
        roles=frozenset(roles),
        permissions=frozenset(permissions),
        aal=claims.aal,
    )


def require_permission(*permissions: str, mfa: bool = True) -> Callable[..., CurrentUser]:
    """A route dependency that needs every listed permission, and a second factor by default."""
    if not permissions:
        # An empty list would let every signed-in officer through.
        raise ValueError("require_permission needs at least one permission")
    needed = frozenset(permissions)

    def dependency(user: Annotated[CurrentUser, Depends(current_user)]) -> CurrentUser:
        if not needed <= user.permissions or (mfa and not user.mfa_verified):
            logger.info("Permission refused")
            raise forbidden()
        return user

    return dependency


def require_any_permission(*permissions: str) -> Callable[..., CurrentUser]:
    """A route dependency that needs at least one of the listed permissions and a second factor."""
    if not permissions:
        raise ValueError("require_any_permission needs at least one permission")
    accepted = frozenset(permissions)

    def dependency(user: Annotated[CurrentUser, Depends(current_user)]) -> CurrentUser:
        if not accepted & user.permissions or not user.mfa_verified:
            logger.info("Permission refused")
            raise forbidden()
        return user

    return dependency


def require_roles(*roles: str, mfa: bool = True) -> Callable[..., CurrentUser]:
    """A route dependency that needs any one of the listed roles. Prefer require_permission."""
    if not roles:
        raise ValueError("require_roles needs at least one role")
    allowed = frozenset(roles)

    def dependency(user: Annotated[CurrentUser, Depends(current_user)]) -> CurrentUser:
        if not allowed & user.roles or (mfa and not user.mfa_verified):
            logger.info("Role refused")
            raise forbidden()
        return user

    return dependency
