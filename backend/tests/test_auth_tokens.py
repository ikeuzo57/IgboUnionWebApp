import time
import uuid

import pytest
from auth_support import EMAIL, ISSUER, Signer, forge_hs256
from cryptography.hazmat.primitives.asymmetric import rsa as rsa_module
from jwt.algorithms import RSAAlgorithm

from app.modules.auth.tokens import (
    Claims,
    KeysUnavailable,
    SigningKeys,
    TokenRefused,
    TokenVerifier,
    fetch_jwks,
)


class Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


@pytest.fixture
def signer() -> Signer:
    return Signer()


@pytest.fixture
def verifier(signer: Signer) -> TokenVerifier:
    return TokenVerifier(ISSUER, SigningKeys(lambda: signer.jwks))


def refused_for(verifier: TokenVerifier, token: str) -> str:
    with pytest.raises(TokenRefused) as refused:
        verifier.verify(token)
    return refused.value.reason


def test_a_valid_token_gives_the_person_and_their_second_factor_level(
    signer: Signer, verifier: TokenVerifier
) -> None:
    user_id = uuid.uuid4()

    claims = verifier.verify(signer.token(user_id, aal="aal2"))

    assert claims == Claims(user_id=user_id, email=EMAIL, aal="aal2")


def test_a_missing_or_unknown_level_counts_as_the_first_factor_only(
    signer: Signer, verifier: TokenVerifier
) -> None:
    assert verifier.verify(signer.token(remove=("aal",))).aal == "aal1"
    assert verifier.verify(signer.token(claims={"aal": "aal3"})).aal == "aal1"


def test_a_signature_from_another_key_is_refused(signer: Signer, verifier: TokenVerifier) -> None:
    other = Signer()  # same key id, different key pair
    assert refused_for(verifier, other.token()) == "invalid"


@pytest.mark.parametrize(
    ("claims", "remove", "reason"),
    [
        ({"iss": "https://other-project.supabase.co/auth/v1"}, (), "invalid"),
        ({"aud": "anon"}, (), "invalid"),
        ({"exp": int(time.time()) - 3600}, (), "expired"),
        ({"nbf": int(time.time()) + 3600}, (), "invalid"),
        ({}, ("sub",), "invalid"),
        ({}, ("exp",), "invalid"),
        ({}, ("iss",), "invalid"),
        ({}, ("aud",), "invalid"),
        ({"sub": "not-a-uuid"}, (), "subject"),
        ({"role": "anon"}, (), "not a signed-in user"),
        ({"role": "service_role"}, (), "not a signed-in user"),
        ({"is_anonymous": True}, (), "not a signed-in user"),
    ],
)
def test_a_token_that_fails_a_check_is_refused(
    signer: Signer, verifier: TokenVerifier, claims: dict, remove: tuple, reason: str
) -> None:
    assert refused_for(verifier, signer.token(claims=claims, remove=remove)) == reason


def test_the_none_algorithm_is_refused(signer: Signer, verifier: TokenVerifier) -> None:
    token = signer.token(key="", algorithm="none")
    assert refused_for(verifier, token) == "algorithm"


def test_a_token_signed_with_the_public_key_as_a_shared_secret_is_refused(
    signer: Signer, verifier: TokenVerifier
) -> None:
    # The algorithm-confusion attack: the public key is, by definition, known to everyone.
    now = int(time.time())
    payload = {
        "iss": ISSUER,
        "aud": "authenticated",
        "sub": str(uuid.uuid4()),
        "role": "authenticated",
        "exp": now + 3600,
    }
    token = forge_hs256(payload, signer.public_pem(), signer.kid)
    assert refused_for(verifier, token) == "algorithm"


def test_a_key_of_the_wrong_kind_for_the_algorithm_is_refused(signer: Signer) -> None:
    # The project publishes an RSA key under this id, but the token claims ES256.
    rsa = rsa_module.generate_private_key(public_exponent=65537, key_size=2048)
    jwk = RSAAlgorithm.to_jwk(rsa.public_key(), as_dict=True)
    published = {"keys": [{**jwk, "kid": signer.kid, "use": "sig", "alg": "RS256"}]}
    verifier = TokenVerifier(ISSUER, SigningKeys(lambda: published))

    assert refused_for(verifier, signer.token()) == "invalid"


def test_a_token_without_a_key_id_is_refused(signer: Signer, verifier: TokenVerifier) -> None:
    import jwt

    token = jwt.encode({"sub": str(uuid.uuid4())}, signer.private_key, algorithm="ES256")
    assert refused_for(verifier, token) == "no key id"


def test_an_unknown_key_id_is_refused(signer: Signer, verifier: TokenVerifier) -> None:
    assert refused_for(verifier, signer.token(headers={"kid": "someone-else"})) == "unknown key"


@pytest.mark.parametrize("garbage", ["", "abc", "a.b.c", "x" * 20000, "Bearer abc", "ey.ey.ey"])
def test_malformed_tokens_are_refused(verifier: TokenVerifier, garbage: str) -> None:
    assert refused_for(verifier, garbage) == "malformed"


def test_unknown_key_ids_cause_at_most_one_key_fetch_in_a_set_period(signer: Signer) -> None:
    clock = Clock()
    fetches: list[int] = []

    def fetch() -> dict:
        fetches.append(1)
        return signer.jwks

    verifier = TokenVerifier(ISSUER, SigningKeys(fetch, clock=clock, min_refresh=60))

    verifier.verify(signer.token())  # the first request loads the keys
    for n in range(20):  # someone sends made-up key ids straight afterwards
        refused_for(verifier, signer.token(headers={"kid": f"made-up-{n}"}))
    assert len(fetches) == 1  # the load counts: no refresh yet

    clock.now += 61
    for n in range(20):
        refused_for(verifier, signer.token(headers={"kid": f"made-up-later-{n}"}))
    assert len(fetches) == 2  # one refresh, however many unknown ids arrive


def test_a_key_the_project_drops_stops_working_after_a_refresh(signer: Signer) -> None:
    clock = Clock()
    published = {"jwks": signer.jwks}
    verifier = TokenVerifier(
        ISSUER, SigningKeys(lambda: published["jwks"], clock=clock, lifetime=100, min_refresh=10)
    )
    token = signer.token()
    verifier.verify(token)

    published["jwks"] = Signer(kid="key-2").jwks  # rotated: the old key is gone
    clock.now += 101

    assert refused_for(verifier, token) == "unknown key"


def test_keys_that_cannot_be_loaded_mean_nothing_can_be_checked(signer: Signer) -> None:
    def fetch() -> dict:
        raise OSError("connection to the project failed")

    verifier = TokenVerifier(ISSUER, SigningKeys(fetch))

    with pytest.raises(KeysUnavailable):
        verifier.verify(signer.token())


def test_keys_already_loaded_survive_a_failed_refresh(signer: Signer) -> None:
    clock = Clock()
    working = {"ok": True}

    def fetch() -> dict:
        if not working["ok"]:
            raise OSError("down")
        return signer.jwks

    verifier = TokenVerifier(ISSUER, SigningKeys(fetch, clock=clock, lifetime=100, min_refresh=10))
    verifier.verify(signer.token())
    working["ok"] = False
    clock.now += 101  # due a refresh, which fails

    assert verifier.verify(signer.token()).aal == "aal1"


def test_the_signing_keys_are_only_fetched_over_https() -> None:
    with pytest.raises(ValueError, match="https"):
        fetch_jwks("http://example-project.supabase.co/auth/v1/.well-known/jwks.json")
    with pytest.raises(ValueError, match="https"):
        fetch_jwks("file:///etc/passwd")


def test_one_unreadable_key_does_not_hide_the_others(signer: Signer) -> None:
    broken = {"kty": "EC", "kid": "broken", "use": "sig", "crv": "P-256", "x": "!", "y": "!"}
    published = {"keys": [broken, *signer.jwks["keys"]]}
    verifier = TokenVerifier(ISSUER, SigningKeys(lambda: published))

    assert verifier.verify(signer.token()).aal == "aal1"


def test_an_empty_key_list_does_not_replace_good_keys(signer: Signer) -> None:
    clock = Clock()
    published = {"jwks": signer.jwks}
    verifier = TokenVerifier(
        ISSUER,
        SigningKeys(lambda: published["jwks"], clock=clock, lifetime=100, min_refresh=10),
    )
    verifier.verify(signer.token())
    published["jwks"] = {"keys": []}
    clock.now += 101

    assert verifier.verify(signer.token()).aal == "aal1"


def test_keys_that_could_not_be_refreshed_for_a_day_are_dropped(signer: Signer) -> None:
    clock = Clock()
    working = {"ok": True}

    def fetch() -> dict:
        if not working["ok"]:
            raise OSError("down")
        return signer.jwks

    verifier = TokenVerifier(
        ISSUER, SigningKeys(fetch, clock=clock, lifetime=100, min_refresh=10, max_age=1000)
    )
    verifier.verify(signer.token())
    working["ok"] = False
    clock.now += 1001

    with pytest.raises(KeysUnavailable):
        verifier.verify(signer.token())


def test_a_redirect_from_the_key_address_is_not_followed() -> None:
    from app.modules.auth.tokens import _NoRedirects

    assert _NoRedirects().redirect_request() is None
