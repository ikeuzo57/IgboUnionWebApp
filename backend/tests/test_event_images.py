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

URL = "/api/v1/admin/events"
EVENT = {
    "title": "New Yam Festival",
    "location": "Forest Park",
    "description": "All are welcome.",
    "starts_at": "2098-09-01T17:00:00Z",
    "ends_at": "2098-09-01T22:00:00Z",
}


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
def event(api: TestClient, secretary) -> dict:
    return api.post(URL, headers=secretary, json=EVENT).json()


def picture(kind: str = "JPEG", size: tuple[int, int] = (40, 20), **save) -> bytes:
    out = BytesIO()
    Image.new("RGB", size, "green").save(out, format=kind, **save)
    return out.getvalue()


def send(api: TestClient, headers: dict, event: dict, data: bytes):
    return api.post(
        f"{URL}/{event['id']}/image",
        params={"version": event["version"]},
        headers={**headers, "Content-Type": "application/octet-stream"},
        content=data,
    )


def stored_path(api: TestClient, headers: dict, event: dict) -> str | None:
    return api.get(f"{URL}/{event['id']}", headers=headers).json()["image_path"]


def actions(db_session: Session) -> list[str]:
    query = select(AuditLog.action).where(AuditLog.action.startswith("event.image"))
    return sorted(db_session.scalars(query))


@pytest.mark.parametrize(
    ("kind", "content_type", "ending"),
    [("JPEG", "image/jpeg", ".jpg"), ("PNG", "image/png", ".png"), ("WEBP", "image/webp", ".webp")],
)
def test_a_picture_is_stored_and_shown_once_published(
    api: TestClient, db_session: Session, store, secretary, event, kind, content_type, ending
) -> None:
    saved = send(api, secretary, event, picture(kind)).json()

    [(key, (data, stored_type))] = store.files.items()
    assert key.startswith("event-images/") and key.endswith(ending)
    assert stored_type == content_type
    assert Image.open(BytesIO(data)).format == kind
    assert actions(db_session) == ["event.image.set"]

    api.post(
        f"{URL}/{event['id']}/publish",
        headers=secretary,
        json={"version": saved["version"]},
    )
    assert api.get(f"/api/v1/events/{event['id']}").json()["image_path"] == key


def test_replacing_and_removing_delete_the_old_file(
    api: TestClient, db_session: Session, store, secretary, event
) -> None:
    first = send(api, secretary, event, picture()).json()
    [old] = store.files
    second = send(api, secretary, {**event, "version": first["version"]}, picture("PNG")).json()

    [new] = store.files
    assert new != old

    response = api.post(
        f"{URL}/{event['id']}/image/delete",
        headers=secretary,
        json={"version": second["version"]},
    )

    assert response.status_code == 200
    assert store.files == {}
    assert stored_path(api, secretary, event) is None
    assert actions(db_session) == ["event.image.remove", "event.image.set", "event.image.set"]


def test_deleting_a_draft_deletes_its_picture(api: TestClient, store, secretary, event) -> None:
    saved = send(api, secretary, event, picture()).json()

    api.post(f"{URL}/{event['id']}/delete", headers=secretary, json={"version": saved["version"]})

    assert store.files == {}


def test_hidden_data_is_removed_and_large_pictures_are_shrunk(
    api: TestClient, store, secretary, event
) -> None:
    exif = Image.Exif()
    exif[0x010F] = "SecretCamera"
    exif[0x8825] = {1: "N", 2: (38.0, 37.0, 1.0)}  # where it was taken
    exif[0x0112] = 6  # held sideways

    send(api, secretary, event, picture(size=(3200, 800), exif=exif) + b"HIDDEN-EXTRA")

    [(data, _)] = store.files.values()
    assert b"SecretCamera" not in data and b"HIDDEN-EXTRA" not in data
    stored = Image.open(BytesIO(data))
    assert not stored.getexif()
    # Turned the right way up, and no side over the limit.
    assert stored.size == (400, 1600)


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
    api: TestClient, db_session: Session, store, secretary, event, data
) -> None:
    assert send(api, secretary, event, data).status_code == 422
    assert store.files == {}
    assert actions(db_session) == []


def test_too_large_a_file_or_picture_is_refused(
    api: TestClient, store, secretary, event, monkeypatch: pytest.MonkeyPatch
) -> None:
    too_big = b"0" * (images.MAX_UPLOAD_BYTES + 1)
    assert send(api, secretary, event, too_big).status_code == 413
    monkeypatch.setattr(images, "MAX_PIXELS", 100)
    assert send(api, secretary, event, picture()).status_code == 422
    assert store.files == {}


@pytest.mark.parametrize("roles", [(), ("MEMBER",), ("TREASURER",), ("EXECUTIVE",)])
def test_only_those_who_manage_events_may_upload_or_remove(
    api: TestClient, store, officer, event, roles
) -> None:
    for headers, code in ((officer(*roles), 403), ({}, 401)):
        assert send(api, headers, event, picture()).status_code == code
        response = api.post(
            f"{URL}/{event['id']}/image/delete",
            headers=headers,
            json={"version": event["version"]},
        )
        assert response.status_code == code
    assert send(api, officer("SECRETARY", aal="aal1"), event, picture()).status_code == 403
    assert store.files == {}


def test_an_out_of_date_upload_stores_nothing(api: TestClient, store, secretary, event) -> None:
    send(api, secretary, event, picture())
    [kept] = store.files

    assert send(api, secretary, event, picture("PNG")).status_code == 409
    assert list(store.files) == [kept]


def test_a_storage_failure_leaves_the_event_as_it_was(
    api: TestClient, db_session: Session, store, secretary, event
) -> None:
    store.broken = True

    assert send(api, secretary, event, picture()).status_code == 503
    assert stored_path(api, secretary, event) is None
    assert actions(db_session) == []


def test_without_a_key_uploads_are_unavailable(api: TestClient, secretary, event) -> None:
    api.app.state.storage = None

    assert send(api, secretary, event, picture()).status_code == 503


def test_the_secret_key_is_masked() -> None:
    settings = Settings(supabase_secret_key="sb_secret_do-not-leak")  # noqa: S106 - a marker, not a key

    assert "do-not-leak" not in repr(settings)


@pytest.mark.parametrize(("key", "bearer"), [("sb_secret_abc", None), ("eyJabc", "Bearer eyJabc")])
def test_requests_to_storage(monkeypatch: pytest.MonkeyPatch, key, bearer) -> None:
    sent = []

    class Answer:
        def __enter__(self):
            return self

        def __exit__(self, *_):
            return False

    monkeypatch.setattr(
        storage._opener, "open", lambda request, timeout: sent.append(request) or Answer()
    )
    client = storage.SupabaseStorage("https://project.supabase.co/", key)

    client.upload("event-images/a.jpg", b"data", "image/jpeg")
    client.delete("event-images/a.jpg")

    upload, delete = sent
    assert upload.full_url == ("https://project.supabase.co/storage/v1/object/event-images/a.jpg")
    assert (upload.method, upload.get_header("Apikey")) == ("POST", key)
    assert upload.get_header("Authorization") == bearer
    assert (delete.method, delete.data) == ("DELETE", b'{"prefixes": ["a.jpg"]}')
    assert delete.full_url == "https://project.supabase.co/storage/v1/object/event-images"


def test_a_storage_error_does_not_leak_the_key(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    def refuse(request, timeout):
        raise OSError("sb_secret_do-not-leak in the message")

    monkeypatch.setattr(storage._opener, "open", refuse)
    client = storage.SupabaseStorage("https://project.supabase.co", "sb_secret_do-not-leak")

    with pytest.raises(storage.StorageUnavailable):
        client.upload("event-images/a.jpg", b"data", "image/jpeg")
    assert "do-not-leak" not in caplog.text


def test_a_phone_photo_with_extra_pictures_is_accepted(
    api: TestClient, store, secretary, event
) -> None:
    out = BytesIO()
    extra = Image.new("RGB", (40, 20), "red")
    Image.new("RGB", (40, 20), "green").save(
        out, format="MPO", save_all=True, append_images=[extra]
    )
    assert Image.open(BytesIO(out.getvalue())).format == "MPO"

    assert send(api, secretary, event, out.getvalue()).status_code == 200

    [(data, content_type)] = store.files.values()
    stored = Image.open(BytesIO(data))
    assert (stored.format, content_type) == ("JPEG", "image/jpeg")
    assert getattr(stored, "n_frames", 1) == 1


def test_formats_that_cannot_be_read_small_have_a_lower_limit(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(images, "MAX_PIXELS_UNREDUCED", 100)

    with pytest.raises(images.BadImage):
        images.clean_picture(picture("PNG"))
    assert images.clean_picture(picture("JPEG")).extension == "jpg"


@pytest.mark.parametrize("mode", ["P", "1", "LA", "I;16"])
def test_unusual_pictures_are_still_usable(mode: str) -> None:
    out = BytesIO()
    Image.new(mode, (2000, 100)).save(out, format="PNG")

    cleaned = images.clean_picture(out.getvalue())

    assert Image.open(BytesIO(cleaned.data)).size == (1600, 80)


def test_a_redirect_from_storage_is_not_followed() -> None:
    handler = storage._NoRedirect()

    assert handler.redirect_request(None, None, 302, "Found", {}, "https://elsewhere") is None
