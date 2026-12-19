"""Helpers for the sign-in tests: a throwaway signing key and tokens made with it."""

import base64
import hashlib
import hmac
import json
import time
import uuid
from typing import Any

import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from jwt.algorithms import ECAlgorithm

ISSUER = "https://example-project.supabase.co/auth/v1"
EMAIL = "officer.example@example.org"


class Signer:
    """A signing key pair, the key list a project would publish for it, and a token maker."""

    def __init__(self, kid: str = "key-1") -> None:
        self.kid = kid
        self.private_key = ec.generate_private_key(ec.SECP256R1())
        public = ECAlgorithm.to_jwk(self.private_key.public_key(), as_dict=True)
        self.jwks = {"keys": [{**public, "kid": kid, "use": "sig", "alg": "ES256"}]}

    def public_pem(self) -> bytes:
        return self.private_key.public_key().public_bytes(
            serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
        )

    def token(
        self,
        user_id: uuid.UUID | None = None,
        *,
        aal: str = "aal1",
        claims: dict[str, Any] | None = None,
        remove: tuple[str, ...] = (),
        headers: dict[str, Any] | None = None,
        key: Any = None,
        algorithm: str = "ES256",
    ) -> str:
        now = int(time.time())
        payload: dict[str, Any] = {
            "iss": ISSUER,
            "aud": "authenticated",
            "sub": str(user_id or uuid.uuid4()),
            "role": "authenticated",
            "email": EMAIL,
            "aal": aal,
            "iat": now,
            "exp": now + 3600,
            **(claims or {}),
        }
        for name in remove:
            payload.pop(name, None)
        return jwt.encode(
            payload,
            key if key is not None else self.private_key,
            algorithm=algorithm,
            headers={"kid": self.kid, **(headers or {})},
        )


def forge_hs256(payload: dict[str, Any], secret: bytes, kid: str) -> str:
    """A token signed with HMAC using `secret`, built by hand because PyJWT refuses to make it."""

    def part(data: dict[str, Any]) -> bytes:
        return base64.urlsafe_b64encode(json.dumps(data).encode()).rstrip(b"=")

    signing_input = part({"alg": "HS256", "typ": "JWT", "kid": kid}) + b"." + part(payload)
    signature = base64.urlsafe_b64encode(
        hmac.new(secret, signing_input, hashlib.sha256).digest()
    ).rstrip(b"=")
    return (signing_input + b"." + signature).decode()
