"""Checking a Supabase access token.

The token is trusted only if it is signed by one of the project's published keys, comes from this
project, is meant for signed-in users, and is inside its validity period. Nothing in a refused
token is ever logged: only the kind of fault.
"""

import json
import logging
import threading
import time
import urllib.request
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

import jwt
from cryptography.hazmat.primitives.asymmetric import ec, rsa
from jwt.algorithms import ECAlgorithm, RSAAlgorithm

logger = logging.getLogger(__name__)

# Asymmetric only. "none" and the shared-secret HS* family are never accepted: with a public key
# in hand, an attacker could otherwise sign a token with it as if it were the secret.
ALLOWED_ALGORITHMS = ("ES256", "RS256")
# Each algorithm only works with its own kind of key.
KEY_TYPES = {"ES256": ec.EllipticCurvePublicKey, "RS256": rsa.RSAPublicKey}
AUDIENCE = "authenticated"
LEEWAY_SECONDS = 10
# An unknown key id can trigger a fetch of the published keys, but never more often than this.
MIN_REFRESH_SECONDS = 60
# Rotated or revoked keys disappear within this time even if no unknown key id ever shows up.
KEY_LIFETIME_SECONDS = 3600
# If refreshing keeps failing, keys older than this are dropped instead of trusted forever.
MAX_KEY_AGE_SECONDS = 24 * 3600
MAX_TOKEN_CHARS = 8192
MAX_JWKS_BYTES = 64 * 1024
FETCH_TIMEOUT_SECONDS = 5


class TokenRefused(Exception):  # noqa: N818 - reads better than TokenRefusedError at call sites
    """The token is not acceptable. `reason` is a short fixed word, safe to log."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


class KeysUnavailable(Exception):  # noqa: N818
    """The signing keys could not be loaded, so no token can be checked right now."""


@dataclass(frozen=True)
class Claims:
    user_id: uuid.UUID
    email: str | None
    # "aal2" means the person passed a second factor in this session.
    aal: str


class _NoRedirects(urllib.request.HTTPRedirectHandler):
    """The key list comes from one fixed https address. Following a redirect could leave it."""

    def redirect_request(self, *args: Any, **kwargs: Any) -> None:
        return None


_OPENER = urllib.request.build_opener(_NoRedirects)


def fetch_jwks(url: str) -> dict[str, Any]:
    if not url.startswith("https://"):
        raise ValueError("The signing keys must be fetched over https")
    # The scheme is checked above, so this cannot open a file or another kind of address.
    with _OPENER.open(url, timeout=FETCH_TIMEOUT_SECONDS) as response:
        body = response.read(MAX_JWKS_BYTES + 1)
    if len(body) > MAX_JWKS_BYTES:
        raise ValueError("The signing key list is too large")
    return json.loads(body)


def parse_keys(published: dict[str, Any]) -> dict[str, Any]:
    """The usable keys in a published list. One key we cannot read never hides the others."""
    keys: dict[str, Any] = {}
    for jwk in published.get("keys", []):
        try:
            kid = jwk.get("kid")
            if not isinstance(kid, str) or jwk.get("use", "sig") != "sig":
                continue
            if jwk.get("kty") == "EC":
                keys[kid] = ECAlgorithm.from_jwk(json.dumps(jwk))
            elif jwk.get("kty") == "RSA":
                keys[kid] = RSAAlgorithm.from_jwk(json.dumps(jwk))
        except Exception as error:  # noqa: BLE001 - skip this key, keep reading the rest
            logger.warning("A published signing key was skipped: %s", type(error).__name__)
    return keys


class SigningKeys:
    """The project's public keys, loaded on demand and refreshed rarely."""

    def __init__(
        self,
        fetch: Callable[[], dict[str, Any]],
        clock: Callable[[], float] = time.monotonic,
        min_refresh: float = MIN_REFRESH_SECONDS,
        lifetime: float = KEY_LIFETIME_SECONDS,
        max_age: float = MAX_KEY_AGE_SECONDS,
    ) -> None:
        self._fetch = fetch
        self._clock = clock
        self._min_refresh = min_refresh
        self._lifetime = lifetime
        self._max_age = max_age
        self._keys: dict[str, Any] = {}
        self._loaded_at: float | None = None
        self._last_attempt: float | None = None
        # Guards the fields above, and is never held while the keys are being fetched.
        self._lock = threading.Lock()
        # One fetch at a time: the others wait for it and then use what it loaded.
        self._refresh_lock = threading.Lock()

    def _lookup(self, kid: str, now: float) -> tuple[Any | None, bool]:
        """The key if it is known and fresh, and whether a refresh is allowed now."""
        if self._loaded_at is not None and now - self._loaded_at >= self._max_age:
            # Refreshes have been failing for a long time: a revoked key must not live on.
            self._keys = {}
            self._loaded_at = None
        fresh = self._loaded_at is not None and now - self._loaded_at < self._lifetime
        if fresh and kid in self._keys:
            return self._keys[kid], False
        # An unknown key id, or keys due a refresh. The throttle covers both, so nobody can
        # make us fetch repeatedly by sending made-up key ids.
        allowed = self._last_attempt is None or now - self._last_attempt >= self._min_refresh
        return None, allowed

    def get(self, kid: str) -> Any | None:
        with self._lock:
            key, _ = self._lookup(kid, self._clock())
        if key is not None:
            return key
        with self._refresh_lock:
            with self._lock:
                now = self._clock()
                key, allowed = self._lookup(kid, now)
                if key is not None:
                    return key  # another request refreshed while this one waited
                if allowed:
                    self._last_attempt = now
            if allowed:
                self._refresh(now)
        with self._lock:
            if not self._keys:
                raise KeysUnavailable
            return self._keys.get(kid)

    def _refresh(self, now: float) -> None:
        try:
            keys = parse_keys(self._fetch())
        except Exception as error:  # noqa: BLE001 - any failure leaves the old keys in place
            # Type only: the message can name the address the keys came from.
            logger.warning("Loading the signing keys failed: %s", type(error).__name__)
            return
        if not keys:
            # An empty list is a fault, not a decision to revoke every key.
            logger.warning("The published signing key list had no usable keys")
            return
        with self._lock:
            # Replace, not merge, so a key the project has dropped stops working.
            self._keys = keys
            self._loaded_at = now


class TokenVerifier:
    def __init__(self, issuer: str, keys: SigningKeys) -> None:
        self.issuer = issuer
        self.keys = keys

    @classmethod
    def for_project(cls, supabase_url: str) -> TokenVerifier:
        base = supabase_url.rstrip("/")
        issuer = f"{base}/auth/v1"
        jwks_url = f"{issuer}/.well-known/jwks.json"
        return cls(issuer, SigningKeys(lambda: fetch_jwks(jwks_url)))

    def verify(self, token: str) -> Claims:
        if not token or len(token) > MAX_TOKEN_CHARS:
            raise TokenRefused("malformed")
        try:
            header = jwt.get_unverified_header(token)
        except jwt.PyJWTError:
            raise TokenRefused("malformed") from None
        algorithm = header.get("alg")
        kid = header.get("kid")
        if algorithm not in ALLOWED_ALGORITHMS:
            raise TokenRefused("algorithm")
        if not isinstance(kid, str) or not kid:
            raise TokenRefused("no key id")
        key = self.keys.get(kid)
        if key is None:
            raise TokenRefused("unknown key")
        if not isinstance(key, KEY_TYPES[algorithm]):
            raise TokenRefused("invalid")
        try:
            payload = jwt.decode(
                token,
                key,
                algorithms=[algorithm],
                audience=AUDIENCE,
                issuer=self.issuer,
                leeway=LEEWAY_SECONDS,
                options={"require": ["exp", "sub", "iss", "aud"]},
            )
        except jwt.ExpiredSignatureError:
            raise TokenRefused("expired") from None
        except jwt.PyJWTError, TypeError, ValueError:
            # PyJWT raises plain TypeError or ValueError for some malformed input. Either way the
            # token is bad, and a bad token must never turn into a server error.
            raise TokenRefused("invalid") from None
        return self._claims(payload)

    @staticmethod
    def _claims(payload: dict[str, Any]) -> Claims:
        try:
            user_id = uuid.UUID(str(payload["sub"]))
        except ValueError:
            raise TokenRefused("subject") from None
        # Supabase gives anonymous and service tokens the same signature; neither is a person.
        if payload.get("role") != "authenticated" or payload.get("is_anonymous") is True:
            raise TokenRefused("not a signed-in user")
        email = payload.get("email")
        if not isinstance(email, str) or len(email) > 254:
            email = None
        aal = payload.get("aal")
        return Claims(user_id=user_id, email=email, aal="aal2" if aal == "aal2" else "aal1")
