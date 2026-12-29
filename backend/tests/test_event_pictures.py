"""An event's picture: attach and replace, public copies made at publish and removed again."""

import uuid

import pytest
from auth_support import ISSUER, Signer
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import storage
from app.config import Settings
from app.db import get_session
from app.main import create_app
from app.modules.auth import service as auth_service
from app.modules.auth.models import AuditLog
from app.modules.auth.tokens import SigningKeys, TokenVerifier
from app.modules.gallery.models import MediaAsset
from app.modules.media.models import MediaVariant

URL = "/api/v1/admin/events"
EVENT = {
    "title": "New Yam Festival",
    "location": "Forest Park",
    "description": "All are welcome.",
    "starts_at": "2098-09-01T17:00:00Z",
    "ends_at": "2098-09-01T22:00:00Z",
}
WIDTHS = (320, 640, 1280)


class FakeStorage:
    """Stands in for Supabase Storage, which tests never call."""

    def __init__(self) -> None:
        self.files: dict[str, bytes] = {}
        self.broken = False
        self.stuck: set[str] = set()
        self.break_uploads_after: int | None = None

    def upload(self, key: str, data: bytes, content_type: str) -> None:
        if self.broken or (
            self.break_uploads_after is not None
            and sum(k.startswith("media-public/") for k in self.files) >= self.break_uploads_after
        ):
            raise storage.StorageUnavailable
        self.files[key] = data

    def download(self, key: str) -> bytes:
        if self.broken:
            raise storage.StorageUnavailable
        return self.files[key]

    def delete(self, key: str) -> None:
        if self.broken or key in self.stuck:
            raise storage.StorageUnavailable
        self.files.pop(key, None)

    def public(self) -> list[str]:
        return sorted(key for key in self.files if key.startswith("media-public/"))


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
def make_event(api: TestClient, secretary):
    def make() -> dict:
        return api.post(URL, headers=secretary, json=EVENT).json()

    return make


@pytest.fixture
def event(make_event) -> dict:
    return make_event()


@pytest.fixture
def make_picture(db_session: Session, store: FakeStorage):
    """A finished picture of the image module, with private sizes in the fake storage."""

    def make(
        *, alt: str | None = "Children in costume", decorative: bool = False, purpose="event"
    ) -> uuid.UUID:
        asset_id = uuid.uuid4()
        asset = MediaAsset(
            id=asset_id,
            storage_key=f"media-staging/{asset_id}/master.webp",
            mime_type="image/webp",
            size_bytes=100,
            width=1280,
            height=960,
            purpose=purpose,
            status="ready",
            alt_text=None if decorative else alt,
            decorative=decorative,
        )
        db_session.add(asset)
        db_session.flush()
        store.files[asset.storage_key] = b"master"
        for width in WIDTHS:
            key = f"media-staging/{asset_id}/{width}.webp"
            store.files[key] = f"size-{asset_id}-{width}".encode()
            db_session.add(
                MediaVariant(
                    asset_id=asset_id,
                    width=width,
                    height=width * 3 // 4,
                    bytes=100,
                    private_key=key,
                )
            )
        db_session.flush()
        return asset_id

    return make


def attach(api: TestClient, headers: dict, event: dict, asset_id):
    return api.post(
        f"{URL}/{event['id']}/picture",
        headers=headers,
        json={"version": event["version"], "asset_id": str(asset_id)},
    )


def act(api: TestClient, headers: dict, event: dict, action: str):
    return api.post(
        f"{URL}/{event['id']}/{action}", headers=headers, json={"version": event["version"]}
    )


def current(api: TestClient, headers: dict, event: dict) -> dict:
    return api.get(f"{URL}/{event['id']}", headers=headers).json()


def public(api: TestClient, event: dict):
    return api.get(f"/api/v1/events/{event['id']}")


def actions(db_session: Session, prefix: str) -> list[str]:
    query = select(AuditLog.action).where(AuditLog.action.startswith(prefix))
    return sorted(db_session.scalars(query))


def public_keys(db_session: Session, asset_id) -> list[str]:
    rows = db_session.scalars(
        select(MediaVariant.public_key).where(
            MediaVariant.asset_id == asset_id, MediaVariant.public_key.is_not(None)
        )
    )
    return sorted(rows)


def test_a_draft_picture_stays_private(
    api, db_session, store, secretary, event, make_picture
) -> None:
    asset_id = make_picture()

    saved = attach(api, secretary, event, asset_id)

    assert saved.status_code == 200
    detail = current(api, secretary, event)
    assert detail["picture"]["id"] == str(asset_id)
    assert detail["image_path"] is None
    assert store.public() == []
    assert public_keys(db_session, asset_id) == []
    assert public(api, event).status_code == 404
    assert actions(db_session, "event.image") == ["event.image.set"]


def test_publishing_copies_every_size_but_the_master(
    api, db_session, store, secretary, event, make_picture
) -> None:
    asset_id = make_picture()
    saved = attach(api, secretary, event, asset_id).json()

    response = act(api, secretary, {**event, "version": saved["version"]}, "publish")

    assert response.status_code == 200
    assert len(store.public()) == len(WIDTHS)
    assert public_keys(db_session, asset_id) == store.public()
    shown = public(api, event).json()
    picture = shown["image"]
    assert [size["width"] for size in picture["sizes"]] == list(WIDTHS)
    assert {size["path"] for size in picture["sizes"]} == set(store.public())
    assert picture["alt_text"] == "Children in costume"
    assert all(
        path.startswith("media-public/") and path.endswith(".webp") for path in store.public()
    )
    # Visitors learn no ids and no private names.
    text = str(shown)
    assert str(asset_id) not in text and "media-staging" not in text
    assert store.files[f"media-staging/{asset_id}/master.webp"] == b"master"
    assert actions(db_session, "media.") == ["media.publish"]
    # The same bytes, under a new name.
    first = picture["sizes"][0]["path"]
    assert store.files[first] == f"size-{asset_id}-320".encode()


def test_an_event_without_a_picture_publishes_as_before(api, secretary, event) -> None:
    assert act(api, secretary, event, "publish").status_code == 200
    assert public(api, event).json()["image"] is None


def test_a_picture_needs_a_description_to_be_published(
    api, db_session, store, secretary, event, make_picture
) -> None:
    asset_id = make_picture(alt=None)
    saved = attach(api, secretary, event, asset_id).json()

    response = act(api, secretary, {**event, "version": saved["version"]}, "publish")

    assert response.status_code == 422
    assert store.public() == []
    assert current(api, secretary, event)["status"] == "draft"


def test_a_decorative_picture_needs_no_description(
    api, store, secretary, event, make_picture
) -> None:
    saved = attach(api, secretary, event, make_picture(alt=None, decorative=True)).json()

    assert act(api, secretary, {**event, "version": saved["version"]}, "publish").status_code == 200
    picture = public(api, event).json()["image"]
    assert picture["decorative"] is True and picture["alt_text"] is None


def test_cancelling_takes_the_public_copies_away(
    api, db_session, store, secretary, event, make_picture
) -> None:
    asset_id = make_picture()
    saved = attach(api, secretary, event, asset_id).json()
    published = act(api, secretary, {**event, "version": saved["version"]}, "publish").json()

    response = act(api, secretary, {**event, "version": published["version"]}, "cancel")

    assert response.status_code == 200
    assert store.public() == []
    assert public_keys(db_session, asset_id) == []
    assert public(api, event).status_code == 404
    assert actions(db_session, "media.") == ["media.publish", "media.unpublish"]
    # The private sizes are kept: cancelling deletes nothing else.
    assert f"media-staging/{asset_id}/640.webp" in store.files


def test_replacing_a_published_picture_swaps_the_public_copies(
    api, db_session, store, secretary, event, make_picture
) -> None:
    old, new = make_picture(), make_picture(alt="The dancers")
    saved = attach(api, secretary, event, old).json()
    published = act(api, secretary, {**event, "version": saved["version"]}, "publish").json()
    old_copies = store.public()

    response = attach(api, secretary, {**event, "version": published["version"]}, new)

    assert response.status_code == 200
    assert public_keys(db_session, old) == []
    assert len(public_keys(db_session, new)) == len(WIDTHS)
    assert store.public() == public_keys(db_session, new)
    assert set(old_copies).isdisjoint(store.public())
    assert public(api, event).json()["image"]["alt_text"] == "The dancers"
    # The old picture is free to be deleted, and its 30 days start now.
    assert db_session.get(MediaAsset, old).released_at is not None


def test_a_published_event_refuses_a_picture_without_a_description(
    api, store, secretary, event, make_picture
) -> None:
    published = act(api, secretary, event, "publish").json()

    response = attach(
        api, secretary, {**event, "version": published["version"]}, make_picture(alt=None)
    )

    assert response.status_code == 422
    assert store.public() == []


def test_removing_the_picture_takes_the_copies_away(
    api, db_session, store, secretary, event, make_picture
) -> None:
    asset_id = make_picture()
    saved = attach(api, secretary, event, asset_id).json()
    published = act(api, secretary, {**event, "version": saved["version"]}, "publish").json()

    response = act(api, secretary, {**event, "version": published["version"]}, "image/delete")

    assert response.status_code == 200
    assert store.public() == []
    assert public(api, event).json()["image"] is None


def test_a_picture_in_use_cannot_be_deleted_until_released(
    api, db_session, store, secretary, event, make_picture
) -> None:
    asset_id = make_picture()
    saved = attach(api, secretary, event, asset_id).json()
    delete = f"/api/v1/media/images/{asset_id}/delete"

    assert api.post(delete, headers=secretary).status_code == 409

    removed = act(api, secretary, {**event, "version": saved["version"]}, "image/delete")
    assert removed.status_code == 200
    assert api.post(delete, headers=secretary).status_code in (200, 204)


def test_deleting_a_draft_frees_its_picture(
    api, db_session, secretary, event, make_picture
) -> None:
    asset_id = make_picture()
    saved = attach(api, secretary, event, asset_id).json()

    assert act(api, secretary, {**event, "version": saved["version"]}, "delete").status_code == 200
    assert db_session.get(MediaAsset, asset_id).released_at is not None


def test_one_picture_on_two_events_stays_public_while_either_is_published(
    api, db_session, store, secretary, make_event, make_picture
) -> None:
    asset_id = make_picture()
    first, second = make_event(), make_event()
    published = []
    for event in (first, second):
        saved = attach(api, secretary, event, asset_id).json()
        published.append(
            act(api, secretary, {**event, "version": saved["version"]}, "publish").json()
        )
    assert len(store.public()) == len(WIDTHS)

    act(api, secretary, {**first, "version": published[0]["version"]}, "cancel")
    assert len(store.public()) == len(WIDTHS)
    assert public(api, second).json()["image"] is not None

    act(api, secretary, {**second, "version": published[1]["version"]}, "cancel")
    assert store.public() == []


def test_choosing_a_library_picture_removes_an_old_style_one(
    api, db_session, store, secretary, event, make_picture
) -> None:
    from app.modules.events.models import Event

    row = db_session.get(Event, uuid.UUID(event["id"]))
    row.image_path = "event-images/old.jpg"
    store.files["event-images/old.jpg"] = b"old"
    db_session.flush()
    version = current(api, secretary, event)["version"]

    attach(api, secretary, {**event, "version": version}, make_picture())

    assert "event-images/old.jpg" not in store.files
    assert current(api, secretary, event)["image_path"] is None


def test_old_style_pictures_still_show(api, db_session, secretary, event) -> None:
    from app.modules.events.models import Event

    db_session.get(Event, uuid.UUID(event["id"])).image_path = "event-images/old.jpg"
    db_session.flush()
    version = current(api, secretary, event)["version"]
    act(api, secretary, {**event, "version": version}, "publish")

    shown = public(api, event).json()
    assert shown["image_path"] == "event-images/old.jpg"
    assert shown["image"] is None


def test_only_event_pictures_can_be_used(api, secretary, event, make_picture) -> None:
    assert attach(api, secretary, event, make_picture(purpose="gallery")).status_code == 404
    assert attach(api, secretary, event, uuid.uuid4()).status_code == 404


@pytest.mark.parametrize("roles", [(), ("MEMBER",), ("TREASURER",), ("EXECUTIVE",)])
def test_only_those_who_manage_events_may_attach(
    api, store, officer, event, make_picture, roles
) -> None:
    asset_id = make_picture()
    for headers, code in ((officer(*roles), 403), ({}, 401)):
        assert attach(api, headers, event, asset_id).status_code == code
    assert attach(api, officer("SECRETARY", aal="aal1"), event, asset_id).status_code == 403


def test_an_out_of_date_change_does_nothing(api, store, secretary, event, make_picture) -> None:
    saved = attach(api, secretary, event, make_picture()).json()
    assert saved["version"] != event["version"]

    response = attach(api, secretary, event, make_picture())

    assert response.status_code == 409
    assert store.public() == []


def test_a_storage_failure_while_publishing_leaves_the_event_a_draft(
    api, db_session, store, secretary, event, make_picture
) -> None:
    asset_id = make_picture()
    saved = attach(api, secretary, event, asset_id).json()
    store.break_uploads_after = 1

    response = act(api, secretary, {**event, "version": saved["version"]}, "publish")

    assert response.status_code == 503
    assert store.public() == []
    assert public_keys(db_session, asset_id) == []
    assert current(api, secretary, event)["status"] == "draft"


def test_without_storage_a_picture_cannot_be_published(api, secretary, event, make_picture) -> None:
    saved = attach(api, secretary, event, make_picture()).json()
    api.app.state.storage = None

    response = act(api, secretary, {**event, "version": saved["version"]}, "publish")

    assert response.status_code == 503


def test_cleanup_also_removes_any_public_copy_of_an_unused_picture(
    api, db_session, store, secretary, event, make_picture
) -> None:
    from app.modules.media import service as media

    asset_id = make_picture()
    saved = attach(api, secretary, event, asset_id).json()
    act(api, secretary, {**event, "version": saved["version"]}, "publish")
    # Pretend an unpublish could not finish: the copies are recorded but nothing uses the picture.
    from app.modules.events.models import Event

    row = db_session.get(Event, uuid.UUID(event["id"]))
    row.image_asset_id = None
    db_session.flush()
    asset = db_session.get(MediaAsset, asset_id)

    assert media.purge(db_session, store, None, asset, "cleanup") is True
    assert store.public() == []
    assert not [k for k in store.files if str(asset_id) in k]


def test_a_picture_withdrawn_while_another_event_publishes_it_is_not_published_blank(
    api, db_session, store, secretary, make_event, make_picture, monkeypatch
) -> None:
    """B publishes while A is cancelled between B's copy step and B's commit."""
    from app.modules.media import publication

    asset_id = make_picture()
    first, second = make_event(), make_event()
    a = attach(api, secretary, first, asset_id).json()
    a = act(api, secretary, {**first, "version": a["version"]}, "publish").json()
    b = attach(api, secretary, second, asset_id).json()
    real = publication.copy_to_public

    def copy_then_cancel_the_other(*args, **kwargs):
        copies = real(*args, **kwargs)  # every size is already public, so nothing is copied
        assert copies == []
        monkeypatch.setattr(publication, "copy_to_public", real)
        assert act(api, secretary, {**first, "version": a["version"]}, "cancel").status_code == 200
        return copies

    monkeypatch.setattr(publication, "copy_to_public", copy_then_cancel_the_other)

    response = act(api, secretary, {**second, "version": b["version"]}, "publish")

    assert response.status_code == 409
    assert current(api, secretary, second)["status"] == "draft"
    assert store.public() == []

    # Trying again copies the sizes afresh.
    again = current(api, secretary, second)
    assert act(api, secretary, again, "publish").status_code == 200
    assert len(store.public()) == len(WIDTHS)


def test_the_audit_names_the_files_taken_down_and_any_left_behind(
    api, db_session, store, secretary, event, make_picture
) -> None:
    asset_id = make_picture()
    saved = attach(api, secretary, event, asset_id).json()
    published = act(api, secretary, {**event, "version": saved["version"]}, "publish").json()
    copies = store.public()
    store.stuck.add(copies[0])

    cancelled = act(api, secretary, {**event, "version": published["version"]}, "cancel")

    assert cancelled.status_code == 200
    rows = {
        row.action: row.detail
        for row in db_session.scalars(
            select(AuditLog).where(AuditLog.action.startswith("media.un"))
        )
    }
    assert sorted(rows["media.unpublish"]["files"]) == copies
    assert rows["media.unpublish_incomplete"] == {"files": [copies[0]]}
    assert store.public() == [copies[0]]


def test_cleanup_takes_away_copies_an_interrupted_unpublish_left(
    api, db_session, store, secretary, event, make_picture
) -> None:
    from app import media_cleanup
    from app.modules.events.models import Event

    asset_id = make_picture()
    saved = attach(api, secretary, event, asset_id).json()
    act(api, secretary, {**event, "version": saved["version"]}, "publish")
    # The event was cancelled but the process stopped before the copies were removed.
    db_session.get(Event, uuid.UUID(event["id"])).status = "cancelled"
    db_session.flush()

    listed = media_cleanup.run(db_session, store, confirm=False)
    assert listed.public_left == [asset_id] and len(store.public()) == len(WIDTHS)

    done = media_cleanup.run(db_session, store, confirm=True)
    assert done.files_left == 0
    assert store.public() == []
    assert public_keys(db_session, asset_id) == []


def test_cleanup_leaves_copies_a_published_event_uses(
    api, db_session, store, secretary, event, make_picture
) -> None:
    from app import media_cleanup

    saved = attach(api, secretary, event, make_picture()).json()
    act(api, secretary, {**event, "version": saved["version"]}, "publish")

    assert media_cleanup.run(db_session, store, confirm=True).public_left == []
    assert len(store.public()) == len(WIDTHS)


def test_purging_reports_a_public_file_that_could_not_be_removed(
    api, db_session, store, make_picture
) -> None:
    from app.modules.media import service as media

    asset_id = make_picture()
    asset = db_session.get(MediaAsset, asset_id)
    store.files["media-public/stuck.webp"] = b"x"
    store.stuck.add("media-public/stuck.webp")
    variant = db_session.scalars(
        select(MediaVariant).where(MediaVariant.asset_id == asset_id)
    ).first()
    variant.public_key = "media-public/stuck.webp"
    db_session.flush()

    assert media.purge(db_session, store, None, asset, "cleanup") is False


def test_a_picture_on_the_public_site_keeps_its_description(
    api, db_session, store, secretary, event, make_picture
) -> None:
    asset_id = make_picture()
    saved = attach(api, secretary, event, asset_id).json()
    act(api, secretary, {**event, "version": saved["version"]}, "publish")

    refused = api.post(
        f"/api/v1/media/images/{asset_id}", headers=secretary, json={"alt_text": None}
    )
    assert refused.status_code == 422
    assert db_session.get(MediaAsset, asset_id).alt_text == "Children in costume"
    # A new wording, or decoration, is fine.
    assert (
        api.post(
            f"/api/v1/media/images/{asset_id}", headers=secretary, json={"alt_text": "New words"}
        ).status_code
        == 200
    )
    assert (
        api.post(
            f"/api/v1/media/images/{asset_id}",
            headers=secretary,
            json={"decorative": True, "alt_text": None},
        ).status_code
        == 200
    )


def test_a_picture_that_loses_its_description_before_the_commit_is_not_published(
    api, db_session, store, secretary, event, make_picture, monkeypatch
) -> None:
    from app.modules.media import publication

    asset_id = make_picture()
    saved = attach(api, secretary, event, asset_id).json()
    real = publication.copy_to_public

    def copy_then_clear(*args, **kwargs):
        copies = real(*args, **kwargs)
        db_session.get(MediaAsset, asset_id).alt_text = None
        db_session.flush()
        return copies

    monkeypatch.setattr(publication, "copy_to_public", copy_then_clear)

    response = act(api, secretary, {**event, "version": saved["version"]}, "publish")

    assert response.status_code == 422
    assert store.public() == []
