import uuid
from io import BytesIO

import pytest
from auth_support import ISSUER, Signer
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import images, storage
from app.config import Settings
from app.db import get_session
from app.main import create_app
from app.modules.auth import service as auth_service
from app.modules.auth.models import AuditLog
from app.modules.auth.tokens import SigningKeys, TokenVerifier

URL = "/api/v1/admin/sponsors"


class FakeStorage:
    """Stands in for Supabase Storage, which tests never call."""

    def __init__(self) -> None:
        self.files: dict[str, tuple[bytes, str]] = {}
        self.broken = False

    def upload(self, key: str, data: bytes, content_type: str) -> None:
        if self.broken:
            raise storage.StorageUnavailable
        self.files[key] = (data, content_type)

    def delete(self, key: str) -> None:
        if self.broken:
            raise storage.StorageUnavailable
        del self.files[key]


@pytest.fixture
def signer() -> Signer:
    return Signer()


@pytest.fixture
def store() -> FakeStorage:
    return FakeStorage()


@pytest.fixture
def api(db_session: Session, signer: Signer, store: FakeStorage) -> TestClient:
    app = create_app(Settings(app_env="local"))
    app.state.token_verifier = TokenVerifier(ISSUER, SigningKeys(lambda: signer.jwks))
    app.state.storage = store
    app.dependency_overrides[get_session] = lambda: db_session
    return TestClient(app)


@pytest.fixture
def officer(db_session: Session, signer: Signer):
    def headers(*roles: str, aal: str = "aal2") -> dict[str, str]:
        user_id = uuid.uuid4()
        for role in roles:
            auth_service.grant_role(db_session, user_id, role, actor_id=None, actor_kind="cli")
        db_session.flush()
        return {"Authorization": f"Bearer {signer.token(user_id, aal=aal)}"}

    return headers


@pytest.fixture
def secretary(officer) -> dict[str, str]:
    return officer("SECRETARY")


@pytest.fixture
def sponsor(api: TestClient, secretary) -> dict:
    created = api.post(URL, headers=secretary, json={"name": "Ada Foods"}).json()
    assert created["version"]
    return created


def picture(kind: str = "JPEG", size: tuple[int, int] = (40, 20), **save) -> bytes:
    out = BytesIO()
    Image.new("RGB", size, "green").save(out, format=kind, **save)
    return out.getvalue()


def send(api: TestClient, headers: dict, sponsor: dict, data: bytes):
    return api.post(
        f"{URL}/{sponsor['id']}/logo",
        params={"version": sponsor["version"]},
        headers={**headers, "Content-Type": "application/octet-stream"},
        content=data,
    )


def stored_path(api: TestClient, headers: dict, sponsor: dict) -> str | None:
    return api.get(f"{URL}/{sponsor['id']}", headers=headers).json()["logo_path"]


def actions(db_session: Session) -> list[str]:
    query = select(AuditLog.action).where(AuditLog.action.startswith("sponsor.logo"))
    return sorted(db_session.scalars(query))


@pytest.mark.parametrize(
    ("kind", "content_type", "ending"),
    [("JPEG", "image/jpeg", ".jpg"), ("PNG", "image/png", ".png"), ("WEBP", "image/webp", ".webp")],
)
def test_a_logo_is_stored_and_shown_once_published(
    api: TestClient, db_session: Session, store, secretary, sponsor, kind, content_type, ending
) -> None:
    saved = send(api, secretary, sponsor, picture(kind)).json()

    [(key, (data, stored_type))] = store.files.items()
    assert key.startswith("sponsor-logos/") and key.endswith(ending)
    assert stored_type == content_type
    assert Image.open(BytesIO(data)).format == kind
    assert actions(db_session) == ["sponsor.logo.set"]

    api.post(
        f"{URL}/{sponsor['id']}/publish", headers=secretary, json={"version": saved["version"]}
    )
    [public] = api.get("/api/v1/sponsors").json()
    assert public["logo_path"] == key


def test_replacing_and_removing_delete_the_old_file(
    api: TestClient, db_session: Session, store, secretary, sponsor
) -> None:
    first = send(api, secretary, sponsor, picture()).json()
    [old] = store.files
    second = send(api, secretary, {**sponsor, "version": first["version"]}, picture("PNG")).json()

    [new] = store.files
    assert new != old

    response = api.post(
        f"{URL}/{sponsor['id']}/logo/delete", headers=secretary, json={"version": second["version"]}
    )

    assert response.status_code == 200
    assert store.files == {}
    assert stored_path(api, secretary, sponsor) is None
    assert actions(db_session) == ["sponsor.logo.remove", "sponsor.logo.set", "sponsor.logo.set"]


def test_location_data_is_removed(api: TestClient, store, secretary, sponsor) -> None:
    exif = Image.Exif()
    exif[0x010F] = "SecretCamera"
    exif[0x8825] = {1: "N", 2: (38.0, 37.0, 1.0)}

    send(api, secretary, sponsor, picture(exif=exif) + b"HIDDEN-EXTRA")

    [(data, _)] = store.files.values()
    assert b"SecretCamera" not in data and b"HIDDEN-EXTRA" not in data
    assert not Image.open(BytesIO(data)).getexif()


@pytest.mark.parametrize(
    "data",
    [
        b"",
        b"<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>",
        b"<html>not a picture</html>",
        picture("GIF"),
        picture()[:40],
    ],
)
def test_anything_else_is_refused(
    api: TestClient, db_session: Session, store, secretary, sponsor, data
) -> None:
    assert send(api, secretary, sponsor, data).status_code == 422
    assert store.files == {}
    assert actions(db_session) == []


def test_too_large_a_file_is_refused(api: TestClient, store, secretary, sponsor) -> None:
    too_big = b"0" * (images.MAX_UPLOAD_BYTES + 1)

    assert send(api, secretary, sponsor, too_big).status_code == 413
    assert store.files == {}


@pytest.mark.parametrize("roles", [(), ("MEMBER",), ("TREASURER",), ("EXECUTIVE",)])
def test_only_those_who_manage_content_may_upload_or_remove(
    api: TestClient, store, officer, sponsor, roles
) -> None:
    for headers, code in ((officer(*roles), 403), ({}, 401)):
        assert send(api, headers, sponsor, picture()).status_code == code
        response = api.post(
            f"{URL}/{sponsor['id']}/logo/delete",
            headers=headers,
            json={"version": sponsor["version"]},
        )
        assert response.status_code == code
    assert send(api, officer("SECRETARY", aal="aal1"), sponsor, picture()).status_code == 403
    assert store.files == {}


def test_an_out_of_date_upload_stores_nothing(api: TestClient, store, secretary, sponsor) -> None:
    send(api, secretary, sponsor, picture())
    [kept] = store.files

    assert send(api, secretary, sponsor, picture("PNG")).status_code == 409
    assert list(store.files) == [kept]


def test_a_storage_failure_leaves_the_sponsor_as_it_was(
    api: TestClient, db_session: Session, store, secretary, sponsor
) -> None:
    store.broken = True

    assert send(api, secretary, sponsor, picture()).status_code == 503
    assert stored_path(api, secretary, sponsor) is None
    assert actions(db_session) == []


def test_without_a_key_uploads_are_unavailable(api: TestClient, secretary, sponsor) -> None:
    api.app.state.storage = None

    assert send(api, secretary, sponsor, picture()).status_code == 503


def test_an_unknown_sponsor_is_not_found(api: TestClient, secretary, sponsor) -> None:
    missing = {**sponsor, "id": str(uuid.uuid4())}

    assert send(api, secretary, missing, picture()).status_code == 404


def test_removing_a_logo_that_is_not_there_changes_nothing(
    api: TestClient, db_session: Session, secretary, sponsor
) -> None:
    response = api.post(
        f"{URL}/{sponsor['id']}/logo/delete",
        headers=secretary,
        json={"version": sponsor["version"]},
    )

    assert response.status_code == 200
    assert response.json()["version"] == sponsor["version"]
    assert actions(db_session) == []


def test_the_audit_entry_names_the_files(api: TestClient, db_session: Session, secretary, sponsor):
    first = send(api, secretary, sponsor, picture()).json()
    send(api, secretary, {**sponsor, "version": first["version"]}, picture("PNG"))

    details = db_session.scalars(
        select(AuditLog.detail).where(AuditLog.action == "sponsor.logo.set")
    ).all()
    # Ids are random, so find the first by its empty "from".
    [first_set] = [d for d in details if d["from"] is None]
    [second_set] = [d for d in details if d["from"] is not None]
    assert second_set["from"] == first_set["to"]
    assert second_set["to"].startswith("sponsor-logos/")
