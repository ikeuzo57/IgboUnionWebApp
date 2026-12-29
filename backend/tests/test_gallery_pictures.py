"""Gallery photos from the image library: add, publish in steps, take down, remove."""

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
from app.modules.gallery import admin_service
from app.modules.gallery.models import Gallery, GalleryItem, MediaAsset
from app.modules.media.models import MediaVariant

URL = "/api/v1/admin/galleries"
PUBLIC = "/api/v1/galleries"
WIDTHS = (320, 640, 960, 1600)


class FakeStorage:
    """Stands in for Supabase Storage, which tests never call."""

    def __init__(self) -> None:
        self.files: dict[str, bytes] = {}
        self.broken = False
        self.break_uploads_after: int | None = None
        self.max_ages: list[int] = []
        self.stuck: set[str] = set()

    def upload(self, key: str, data: bytes, content_type: str, max_age: int = 31_536_000) -> None:
        public = sum(k.startswith("media-public/") for k in self.files)
        if self.broken or (
            self.break_uploads_after is not None and public >= self.break_uploads_after
        ):
            raise storage.StorageUnavailable
        self.files[key] = data
        self.max_ages.append(max_age)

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
def make_album(api: TestClient, secretary):
    def make(title: str = "Yam Festival") -> dict:
        response = api.post(URL, headers=secretary, json={"title": title, "category": "events"})
        assert response.status_code == 201
        return response.json()

    return make


@pytest.fixture
def make_photo(db_session: Session, store: FakeStorage):
    """A finished gallery photo of the image module, with private sizes in the fake storage."""

    def make(*, alt: str | None = None, decorative: bool = False, purpose="gallery") -> uuid.UUID:
        asset_id = uuid.uuid4()
        asset = MediaAsset(
            id=asset_id,
            storage_key=f"media-staging/{asset_id}/master.webp",
            mime_type="image/webp",
            size_bytes=100,
            width=1600,
            height=1067,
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
                    height=width * 2 // 3,
                    bytes=100,
                    private_key=key,
                )
            )
        db_session.flush()
        return asset_id

    return make


def detail(api: TestClient, headers: dict, album: dict) -> dict:
    response = api.get(f"{URL}/{album['id']}", headers=headers)
    assert response.status_code == 200
    return response.json()


def add(api: TestClient, headers: dict, album: dict, asset_id, **body):
    return api.post(
        f"{URL}/{album['id']}/photos", headers=headers, json={"asset_id": str(asset_id), **body}
    )


def filled(api, headers, album: dict, make_photo, count: int, **kwargs) -> tuple[dict, list]:
    ids = []
    for _ in range(count):
        ids.append(make_photo(**kwargs))
        assert add(api, headers, album, ids[-1]).status_code == 201
    return detail(api, headers, album), ids


def step(api: TestClient, headers: dict, album: dict, action: str = "publish"):
    return api.post(
        f"{URL}/{album['id']}/{action}", headers=headers, json={"version": album["version"]}
    )


def public_keys(db_session: Session, asset_id) -> list[str]:
    rows = db_session.scalars(
        select(MediaVariant.public_key).where(
            MediaVariant.asset_id == asset_id, MediaVariant.public_key.is_not(None)
        )
    )
    return sorted(rows)


def publish_all(api, headers, album: dict) -> dict:
    """Call publish until it says done; returns the last result."""
    result = step(api, headers, album).json()
    while not result["done"]:
        result = step(api, headers, album).json()
    return result


def test_a_library_photo_joins_a_draft_album_and_stays_private(
    api, db_session, store, secretary, make_album, make_photo
) -> None:
    album = make_album()
    asset_id = make_photo()

    response = add(api, secretary, album, asset_id, caption="Opening dance")

    assert response.status_code == 201 and response.json()["photo_count"] == 1
    now = detail(api, secretary, album)
    [photo] = now["photos"]
    assert photo["id"] == str(asset_id) and photo["caption"] == "Opening dance"
    assert photo["storage_key"] is None and photo["picture"]["id"] == str(asset_id)
    assert now["can_publish"] is True
    assert store.public() == [] and public_keys(db_session, asset_id) == []
    assert api.get(f"{PUBLIC}/{album['id']}").status_code == 404
    entry = db_session.scalar(select(AuditLog).where(AuditLog.action == "gallery.photo.add"))
    assert entry.detail == {"photo": str(asset_id)}


def test_only_gallery_photos_that_are_not_already_there_can_be_added(
    api, secretary, make_album, make_photo
) -> None:
    album = make_album()
    asset_id = make_photo()

    assert add(api, secretary, album, make_photo(purpose="event")).status_code == 404
    assert add(api, secretary, album, uuid.uuid4()).status_code == 404
    assert add(api, secretary, album, asset_id).status_code == 201
    again = add(api, secretary, detail(api, secretary, album), asset_id)
    assert again.status_code == 409
    assert add(api, secretary, {"id": str(uuid.uuid4())}, asset_id).status_code == 404


def test_an_album_holds_at_most_its_limit(
    api, secretary, make_album, make_photo, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(admin_service, "MAX_ALBUM_PHOTOS", 2)
    album, _ = filled(api, secretary, make_album(), make_photo, 2)

    assert add(api, secretary, album, make_photo()).status_code == 409
    assert len(detail(api, secretary, album)["photos"]) == 2


def test_a_big_album_is_published_a_few_photos_at_a_time(
    api, db_session, store, secretary, make_album, make_photo
) -> None:
    album, ids = filled(api, secretary, make_album("Public Album"), make_photo, 7)

    first = step(api, secretary, album).json()

    assert (first["done"], first["remaining"], first["total"]) == (False, 4, 7)
    assert detail(api, secretary, album)["status"] == "draft"
    assert api.get(f"{PUBLIC}/{album['id']}").status_code == 404
    assert len(store.public()) == 3 * len(WIDTHS)
    second = step(api, secretary, album).json()
    assert (second["done"], second["remaining"]) == (False, 1)
    last = step(api, secretary, album).json()
    assert (last["done"], last["remaining"]) == (True, 0)
    assert len(store.public()) == 7 * len(WIDTHS)
    assert detail(api, secretary, album)["status"] == "published"
    shown = api.get(f"{PUBLIC}/{album['id']}").json()
    assert len(shown["photos"]) == 7
    for photo in shown["photos"]:
        assert photo["storage_key"] is None and photo["thumb_key"] is None
        assert [size["width"] for size in photo["sizes"]] == list(WIDTHS)
    text = str(shown)
    assert "media-staging" not in text and str(ids[0]) in text
    # One day in caches, and only the sizes, never a master.
    assert set(store.max_ages) == {86_400}
    assert all(f"media-staging/{asset}/master.webp" in store.files for asset in ids)


def test_a_photo_without_a_description_is_described_by_the_album_title(
    api, secretary, make_album, make_photo
) -> None:
    album, _ = filled(api, secretary, make_album("Yam Festival"), make_photo, 1)
    decorative, _ = filled(api, secretary, make_album("Other"), make_photo, 1, decorative=True)
    described, _ = filled(api, secretary, make_album("Third"), make_photo, 1, alt="Dancers in red")
    for each in (album, decorative, described):
        publish_all(api, secretary, each)

    one = api.get(f"{PUBLIC}/{album['id']}").json()["photos"][0]
    other = api.get(f"{PUBLIC}/{decorative['id']}").json()["photos"][0]
    third = api.get(f"{PUBLIC}/{described['id']}").json()["photos"][0]

    assert one["alt_text"] == "Photo from Yam Festival"
    assert other["alt_text"] is None and other["decorative"] is True
    assert third["alt_text"] == "Dancers in red"


def test_the_list_shows_the_cover_with_sizes(api, secretary, make_album, make_photo) -> None:
    album, _ = filled(api, secretary, make_album("Covered"), make_photo, 2)
    publish_all(api, secretary, album)

    listed = api.get(PUBLIC).json()["items"]
    mine = next(item for item in listed if item["id"] == album["id"])

    assert mine["photo_count"] == 2 and mine["cover"]["storage_key"] is None
    assert [size["width"] for size in mine["cover"]["sizes"]] == list(WIDTHS)
    assert mine["cover"]["alt_text"] == "Photo from Covered"


def test_older_and_library_photos_mix_in_one_published_album(
    api, db_session, store, secretary, make_album, make_photo
) -> None:
    album = make_album()
    old = MediaAsset(
        id=uuid.uuid4(),
        storage_key="gallery-photos/old.jpg",
        thumb_key="gallery-photos/old-t.jpg",
        mime_type="image/jpeg",
        size_bytes=1,
        alt_text="Old photo",
    )
    db_session.add(old)
    db_session.flush()
    db_session.add(
        GalleryItem(gallery_id=uuid.UUID(album["id"]), media_asset_id=old.id, sort_order=1)
    )
    db_session.get(Gallery, uuid.UUID(album["id"])).updated_at = old.created_at
    db_session.flush()
    album = detail(api, secretary, album)
    asset_id = make_photo()
    assert add(api, secretary, album, asset_id).status_code == 201
    album = detail(api, secretary, album)

    assert publish_all(api, secretary, album)["done"] is True

    first, second = api.get(f"{PUBLIC}/{album['id']}").json()["photos"]
    assert first["storage_key"] == "gallery-photos/old.jpg" and first["sizes"] == []
    assert second["storage_key"] is None and len(second["sizes"]) == len(WIDTHS)


def test_a_published_album_takes_a_new_photo_with_its_sizes(
    api, db_session, store, secretary, make_album, make_photo
) -> None:
    album, _ = filled(api, secretary, make_album(), make_photo, 1)
    publish_all(api, secretary, album)
    album = detail(api, secretary, album)
    asset_id = make_photo()

    assert add(api, secretary, album, asset_id).status_code == 201

    assert public_keys(db_session, asset_id) == sorted(
        key for key in store.public() if key in public_keys(db_session, asset_id)
    )
    assert len(public_keys(db_session, asset_id)) == len(WIDTHS)
    assert len(api.get(f"{PUBLIC}/{album['id']}").json()["photos"]) == 2


def test_a_publish_that_was_left_half_done_carries_on(
    api, db_session, store, secretary, make_album, make_photo
) -> None:
    album, ids = filled(api, secretary, make_album(), make_photo, 5)
    assert step(api, secretary, album).json()["remaining"] == 2
    copied = len(store.public())

    # The next call carries on from where the first stopped and finishes the job; an old view of
    # the album (a different version) is refused.
    assert step(api, secretary, album).status_code == 200
    stale = step(api, secretary, {**album, "version": "2000-01-01T00:00:00Z"})
    assert stale.status_code == 409
    assert len(store.public()) >= copied
    assert detail(api, secretary, album)["status"] == "published"


def test_a_photo_withdrawn_before_the_album_goes_live_stops_it(
    api, db_session, store, secretary, make_album, make_photo, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.modules.media import publication

    album, ids = filled(api, secretary, make_album(), make_photo, 2)
    real = publication.require_public

    def withdraw_one_then_check(session, asset_ids):
        publication.withdraw(session, store, None, ids[0])
        return real(session, asset_ids)

    monkeypatch.setattr(publication, "require_public", withdraw_one_then_check)

    response = step(api, secretary, album)

    assert response.status_code == 409
    assert detail(api, secretary, album)["status"] == "draft"
    assert api.get(f"{PUBLIC}/{album['id']}").status_code == 404
    monkeypatch.setattr(publication, "require_public", real)
    assert publish_all(api, secretary, detail(api, secretary, album))["done"] is True


def test_storage_failing_while_publishing_leaves_the_album_a_draft(
    api, db_session, store, secretary, make_album, make_photo
) -> None:
    album, ids = filled(api, secretary, make_album(), make_photo, 2)
    store.break_uploads_after = 2

    response = step(api, secretary, album)

    assert response.status_code == 503
    assert store.public() == []
    assert all(public_keys(db_session, asset_id) == [] for asset_id in ids)
    assert detail(api, secretary, album)["status"] == "draft"


def test_without_storage_a_library_album_cannot_be_published(
    api, secretary, make_album, make_photo
) -> None:
    album, _ = filled(api, secretary, make_album(), make_photo, 1)
    api.app.state.storage = None

    assert step(api, secretary, album).status_code == 503


def test_unpublishing_hides_the_album_at_once_and_removes_the_copies_in_steps(
    api, db_session, store, secretary, make_album, make_photo, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(admin_service, "WITHDRAW_BATCH", 2)
    album, ids = filled(api, secretary, make_album(), make_photo, 5)
    publish_all(api, secretary, album)
    album = detail(api, secretary, album)

    first = step(api, secretary, album, "unpublish").json()

    assert api.get(f"{PUBLIC}/{album['id']}").status_code == 404
    assert detail(api, secretary, album)["status"] == "draft"
    assert (first["done"], first["remaining"]) == (False, 3)
    assert len(store.public()) == 3 * len(WIDTHS)
    for _ in range(2):
        result = api.post(f"{URL}/{album['id']}/withdraw", headers=secretary).json()
    assert result["done"] is True and store.public() == []
    # The private photos stay in the library.
    assert all(f"media-staging/{asset}/640.webp" in store.files for asset in ids)
    assert api.post(f"{URL}/{album['id']}/withdraw", headers=secretary).json()["done"] is True


def test_a_photo_in_two_published_albums_stays_public_until_both_are_down(
    api, db_session, store, secretary, make_album, make_photo
) -> None:
    asset_id = make_photo()
    first, second = make_album("One"), make_album("Two")
    for album in (first, second):
        assert add(api, secretary, album, asset_id).status_code == 201
    first, second = detail(api, secretary, first), detail(api, secretary, second)
    publish_all(api, secretary, first)
    publish_all(api, secretary, second)
    assert len(store.public()) == len(WIDTHS)

    step(api, secretary, detail(api, secretary, first), "unpublish")
    assert len(store.public()) == len(WIDTHS)
    step(api, secretary, detail(api, secretary, second), "unpublish")
    assert store.public() == []


def test_removing_a_library_photo_keeps_it_in_the_library(
    api, db_session, store, secretary, make_album, make_photo
) -> None:
    album, ids = filled(api, secretary, make_album(), make_photo, 2)
    publish_all(api, secretary, album)
    album = detail(api, secretary, album)

    removed = api.post(f"{URL}/{album['id']}/photos/{ids[0]}/delete", headers=secretary, json={})

    assert removed.status_code == 204
    assert db_session.get(MediaAsset, ids[0]) is not None
    assert db_session.get(MediaAsset, ids[0]).released_at is not None
    assert f"media-staging/{ids[0]}/master.webp" in store.files
    assert public_keys(db_session, ids[0]) == []
    assert len(public_keys(db_session, ids[1])) == len(WIDTHS)
    # The last photo of a published album cannot go.
    last = api.post(f"{URL}/{album['id']}/photos/{ids[1]}/delete", headers=secretary, json={})
    assert last.status_code == 422


def test_deleting_a_draft_album_releases_its_library_photos(
    api, db_session, store, secretary, make_album, make_photo
) -> None:
    album, ids = filled(api, secretary, make_album(), make_photo, 4)
    # Left over from a publish that was never finished (three of the four photos were copied).
    assert step(api, secretary, album).json()["done"] is False
    assert len(store.public()) == 3 * len(WIDTHS)
    album = detail(api, secretary, album)

    gone = api.post(
        f"{URL}/{album['id']}/delete", headers=secretary, json={"version": album["version"]}
    )

    assert gone.status_code == 200
    assert all(db_session.get(MediaAsset, asset_id).released_at is not None for asset_id in ids)
    assert store.public() == []
    assert f"media-staging/{ids[0]}/master.webp" in store.files


def test_a_description_cannot_be_written_for_a_decorative_photo(
    api, secretary, make_album, make_photo
) -> None:
    album, [asset_id] = filled(api, secretary, make_album(), make_photo, 1, decorative=True)

    response = api.post(
        f"{URL}/{album['id']}/photos/{asset_id}", headers=secretary, json={"alt_text": "Dancers"}
    )

    assert response.status_code == 422


@pytest.mark.parametrize("roles", [(), ("MEMBER",), ("TREASURER",), ("EXECUTIVE",)])
def test_only_those_who_manage_the_gallery_may_add_publish_or_take_down(
    api, officer, secretary, make_album, make_photo, roles
) -> None:
    album, ids = filled(api, secretary, make_album(), make_photo, 1)
    for headers, code in ((officer(*roles), 403), ({}, 401)):
        assert add(api, headers, album, make_photo()).status_code == code
        assert step(api, headers, album).status_code == code
        assert step(api, headers, album, "unpublish").status_code == code
        assert api.post(f"{URL}/{album['id']}/withdraw", headers=headers).status_code == code
    aal1 = officer("SECRETARY", aal="aal1")
    assert add(api, aal1, album, make_photo()).status_code == 403
    assert detail(api, secretary, album)["status"] == "draft"


def test_cleanup_takes_away_copies_an_unfinished_publish_left(
    api, db_session, store, secretary, make_album, make_photo
) -> None:
    from app import media_cleanup

    album, ids = filled(api, secretary, make_album(), make_photo, 4)
    assert step(api, secretary, album).json()["done"] is False
    assert len(store.public()) == 3 * len(WIDTHS)

    listed = media_cleanup.run(db_session, store, confirm=False)
    assert len(listed.public_left) == 3 and set(listed.public_left) <= set(ids)
    done = media_cleanup.run(db_session, store, confirm=True)

    assert done.files_left == 0 and store.public() == []


def test_a_draft_with_copies_left_says_so_and_withdraw_clears_them(
    api, db_session, store, secretary, make_album, make_photo
) -> None:
    album, ids = filled(api, secretary, make_album(), make_photo, 4)
    assert detail(api, secretary, album)["public_copies_left"] == 0
    assert step(api, secretary, album).json()["done"] is False

    assert detail(api, secretary, album)["public_copies_left"] == 3
    result = api.post(f"{URL}/{album['id']}/withdraw", headers=secretary).json()

    assert result["done"] is True and result["files_left"] == 0
    assert detail(api, secretary, album)["public_copies_left"] == 0
    assert store.public() == []


def test_withdraw_without_storage_says_so_instead_of_forgetting_the_files(
    api, secretary, make_album, make_photo
) -> None:
    album, _ = filled(api, secretary, make_album(), make_photo, 4)
    step(api, secretary, album)
    api.app.state.storage = None

    assert api.post(f"{URL}/{album['id']}/withdraw", headers=secretary).status_code == 503
    assert detail(api, secretary, album)["public_copies_left"] == 3


def test_files_storage_would_not_delete_are_counted_and_named(
    api, db_session, store, secretary, make_album, make_photo
) -> None:
    album, ids = filled(api, secretary, make_album(), make_photo, 2)
    publish_all(api, secretary, album)
    store.stuck.add(store.public()[0])
    album = detail(api, secretary, album)

    result = step(api, secretary, album, "unpublish").json()

    assert result["done"] is True and result["files_left"] == 1
    left = db_session.scalar(
        select(AuditLog).where(AuditLog.action == "media.unpublish_incomplete")
    )
    assert len(left.detail["files"]) == 1 and left.detail["files"][0].startswith("media-public/")


def test_the_same_photo_added_twice_at_once_is_a_conflict_not_an_error(
    api, db_session, secretary, make_album, make_photo, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.modules.media import publication

    album, _ = filled(api, secretary, make_album(), make_photo, 1)
    publish_all(api, secretary, album)
    album = detail(api, secretary, album)
    asset_id = make_photo()
    real = publication.copy_to_public

    def copy_then_lose_the_race(*args, **kwargs):
        copies = real(*args, **kwargs)
        db_session.add(
            GalleryItem(gallery_id=uuid.UUID(album["id"]), media_asset_id=asset_id, sort_order=99)
        )
        db_session.flush()
        return copies

    monkeypatch.setattr(publication, "copy_to_public", copy_then_lose_the_race)

    response = add(api, secretary, album, asset_id)

    assert response.status_code == 409
