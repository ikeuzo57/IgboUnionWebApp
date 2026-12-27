import uuid
from datetime import UTC, datetime, timedelta
from io import BytesIO

import pytest
from auth_support import ISSUER, Signer
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import func, select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app import storage
from app.config import Settings
from app.db import get_session
from app.main import create_app
from app.modules.auth import service as auth_service
from app.modules.auth.models import AuditLog
from app.modules.auth.tokens import SigningKeys, TokenVerifier
from app.modules.events.models import Event
from app.modules.gallery import admin_service
from app.modules.gallery.models import Gallery, GalleryItem, MediaAsset

URL = "/api/v1/admin/galleries"
PUBLIC = "/api/v1/galleries"


class FakeStorage:
    """Stands in for Supabase Storage, which tests never call."""

    def __init__(self) -> None:
        self.files: dict[str, tuple[bytes, str]] = {}
        self.broken = False
        self.break_after: int | None = None
        self.max_ages: list[int] = []

    def upload(self, key: str, data: bytes, content_type: str, max_age: int = 31_536_000) -> None:
        if self.broken or (self.break_after is not None and len(self.files) >= self.break_after):
            raise storage.StorageUnavailable
        self.files[key] = (data, content_type)
        self.max_ages.append(max_age)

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


def picture(kind: str = "JPEG", size: tuple[int, int] = (2000, 1000), **save) -> bytes:
    out = BytesIO()
    Image.new("RGB", size, "green").save(out, format=kind, **save)
    return out.getvalue()


def make(api: TestClient, headers: dict, **changes) -> dict:
    body = {"title": "Yam Festival", "category": "events", **changes}
    response = api.post(URL, headers=headers, json=body)
    assert response.status_code == 201, response.text
    return response.json()


def upload(
    api: TestClient, headers: dict, album: dict, data: bytes | None = None, alt="A dancer", **query
):
    return api.post(
        f"{URL}/{album['id']}/photos",
        params={"alt_text": alt, **query},
        headers={**headers, "Content-Type": "application/octet-stream"},
        content=picture() if data is None else data,
    )


def detail(api: TestClient, headers: dict, album: dict) -> dict:
    response = api.get(f"{URL}/{album['id']}", headers=headers)
    assert response.status_code == 200
    return response.json()


def actions(db_session: Session, prefix: str = "gallery.") -> list[str]:
    query = select(AuditLog.action).where(AuditLog.action.startswith(prefix))
    return sorted(db_session.scalars(query))


def ready(api: TestClient, headers: dict, photos: int = 1, **changes) -> dict:
    album = make(api, headers, **changes)
    for number in range(photos):
        assert upload(api, headers, album, alt=f"Photo {number}").status_code == 201
    return detail(api, headers, album)


def test_an_album_starts_as_a_draft_and_can_be_changed(api: TestClient, secretary) -> None:
    album = make(api, secretary)

    saved = detail(api, secretary, album)
    assert (saved["title"], saved["status"], saved["photos"]) == ("Yam Festival", "draft", [])
    assert saved["event_id"] is None and saved["published_at"] is None

    changed = api.post(
        f"{URL}/{album['id']}",
        headers=secretary,
        json={"title": "Yam Festival 2026", "category": "cultural", "version": album["version"]},
    )
    assert changed.status_code == 200
    assert changed.json()["version"] != album["version"]
    assert detail(api, secretary, album)["category"] == "cultural"


def test_a_change_made_from_an_old_view_is_refused(api: TestClient, secretary) -> None:
    album = make(api, secretary)
    body = {"title": "First", "category": "events", "version": album["version"]}
    assert api.post(f"{URL}/{album['id']}", headers=secretary, json=body).status_code == 200

    stale = api.post(f"{URL}/{album['id']}", headers=secretary, json={**body, "title": "Second"})

    assert stale.status_code == 409
    assert detail(api, secretary, album)["title"] == "First"


def test_saving_nothing_new_keeps_the_version(
    api: TestClient, db_session: Session, secretary
) -> None:
    album = make(api, secretary)
    body = {"title": "Yam Festival", "category": "events", "version": album["version"]}

    again = api.post(f"{URL}/{album['id']}", headers=secretary, json=body)

    assert again.status_code == 200 and again.json()["version"] == album["version"]
    assert "gallery.update" not in actions(db_session)


def test_an_album_can_be_linked_to_an_event_or_not(
    api: TestClient, db_session: Session, secretary
) -> None:
    event = Event(
        title="Gala",
        location="Hall",
        description="x",
        starts_at=datetime.now(UTC),
        ends_at=datetime.now(UTC) + timedelta(hours=2),
        status="published",
    )
    db_session.add(event)
    db_session.flush()

    linked = make(api, secretary, event_id=str(event.id))
    assert detail(api, secretary, linked)["event_id"] == str(event.id)
    choices = api.get(f"{URL}/events", headers=secretary).json()["items"]
    assert str(event.id) in [item["id"] for item in choices]

    ghost = api.post(
        URL,
        headers=secretary,
        json={"title": "T", "category": "events", "event_id": str(uuid.uuid4())},
    )
    assert ghost.status_code == 422


def test_a_photo_is_stored_with_a_small_copy_and_a_description(
    api: TestClient, db_session: Session, secretary, store: FakeStorage
) -> None:
    album = make(api, secretary)

    response = upload(api, secretary, album, alt="Dancers in red", caption="Opening dance")

    assert response.status_code == 201
    assert response.json()["photo_count"] == 1
    photo = detail(api, secretary, album)["photos"][0]
    assert photo["alt_text"] == "Dancers in red" and photo["caption"] == "Opening dance"
    assert photo["storage_key"].startswith("gallery-photos/")
    assert photo["thumb_key"].startswith("gallery-photos/") and "-t." in photo["thumb_key"]
    assert set(store.files) == {photo["storage_key"], photo["thumb_key"]}
    full = Image.open(BytesIO(store.files[photo["storage_key"]][0]))
    small = Image.open(BytesIO(store.files[photo["thumb_key"]][0]))
    assert full.size == (1600, 800) and small.size == (480, 240)
    assert (photo["width"], photo["height"]) == (1600, 800)


def test_wrong_files_are_refused_and_nothing_is_stored(
    api: TestClient, secretary, store: FakeStorage
) -> None:
    album = make(api, secretary)
    svg = b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'

    for data in (b"", b"hello", svg, picture() + b"x" * (5 * 1024 * 1024)):
        assert upload(api, secretary, album, data=data).status_code in (413, 422)
    assert detail(api, secretary, album)["photos"] == []
    assert store.files == {}


def test_a_photo_needs_a_plain_description(api: TestClient, secretary) -> None:
    album = make(api, secretary)

    for alt in ("", "   ", "two\nlines", "hidden\u202etext", "x" * 301):
        assert upload(api, secretary, album, alt=alt).status_code == 422
    assert upload(api, secretary, album, caption="y" * 301).status_code == 422
    assert detail(api, secretary, album)["photos"] == []


def test_storage_failing_loses_nothing_and_leaves_no_stray_file(
    api: TestClient, secretary, store: FakeStorage
) -> None:
    album = make(api, secretary)
    store.break_after = 1

    response = upload(api, secretary, album)

    assert response.status_code == 503
    assert detail(api, secretary, album)["photos"] == []
    assert store.files == {}


def test_without_storage_a_photo_cannot_be_added(api: TestClient, secretary) -> None:
    api.app.state.storage = None
    album = make(api, secretary)

    assert upload(api, secretary, album).status_code == 503


def test_an_album_holds_at_most_a_hundred_photos(
    api: TestClient, db_session: Session, secretary, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(admin_service, "MAX_ALBUM_PHOTOS", 2)
    album = ready(api, secretary, photos=2)

    assert upload(api, secretary, album).status_code == 409
    assert len(detail(api, secretary, album)["photos"]) == 2
    assert detail(api, secretary, album)["max_photos"] == 2


def test_photos_keep_their_order_and_can_be_moved(api: TestClient, secretary) -> None:
    album = ready(api, secretary, photos=3)
    ids = [photo["id"] for photo in album["photos"]]
    assert [photo["alt_text"] for photo in album["photos"]] == ["Photo 0", "Photo 1", "Photo 2"]

    up = api.post(
        f"{URL}/{album['id']}/photos/{ids[2]}/move", headers=secretary, json={"direction": "up"}
    )
    assert up.status_code == 204
    assert [p["id"] for p in detail(api, secretary, album)["photos"]] == [ids[0], ids[2], ids[1]]
    down = api.post(
        f"{URL}/{album['id']}/photos/{ids[0]}/move", headers=secretary, json={"direction": "down"}
    )
    assert down.status_code == 204
    assert [p["id"] for p in detail(api, secretary, album)["photos"]] == [ids[2], ids[0], ids[1]]
    # The first cannot go up and the last cannot go down.
    edge = api.post(
        f"{URL}/{album['id']}/photos/{ids[2]}/move", headers=secretary, json={"direction": "up"}
    )
    assert edge.status_code == 409


def test_a_photo_description_and_caption_can_be_changed(
    api: TestClient, db_session: Session, secretary
) -> None:
    album = ready(api, secretary)
    photo_id = album["photos"][0]["id"]

    changed = api.post(
        f"{URL}/{album['id']}/photos/{photo_id}",
        headers=secretary,
        json={"alt_text": "Drummers", "caption": "Evening"},
    )

    assert changed.status_code == 200
    assert (changed.json()["alt_text"], changed.json()["caption"]) == ("Drummers", "Evening")
    cleared = api.post(
        f"{URL}/{album['id']}/photos/{photo_id}",
        headers=secretary,
        json={"alt_text": "Drummers", "caption": None},
    )
    assert cleared.json()["caption"] is None
    blank = api.post(
        f"{URL}/{album['id']}/photos/{photo_id}", headers=secretary, json={"alt_text": " "}
    )
    assert blank.status_code == 422
    other = api.post(
        f"{URL}/{album['id']}/photos/{uuid.uuid4()}", headers=secretary, json={"alt_text": "x"}
    )
    assert other.status_code == 404


def test_removing_a_photo_deletes_both_files(
    api: TestClient, db_session: Session, secretary, store: FakeStorage
) -> None:
    album = ready(api, secretary, photos=2)
    gone = album["photos"][0]

    response = api.post(
        f"{URL}/{album['id']}/photos/{gone['id']}/delete", headers=secretary, json={}
    )

    assert response.status_code == 204
    assert [p["id"] for p in detail(api, secretary, album)["photos"]] == [album["photos"][1]["id"]]
    assert gone["storage_key"] not in store.files and gone["thumb_key"] not in store.files
    assert len(store.files) == 2
    count = db_session.scalar(
        select(func.count()).select_from(MediaAsset).where(MediaAsset.id == gone["id"])
    )
    assert count == 0


def test_a_removal_that_storage_cannot_delete_still_removes_the_photo(
    api: TestClient, secretary, store: FakeStorage
) -> None:
    album = ready(api, secretary)
    store.broken = True

    response = api.post(
        f"{URL}/{album['id']}/photos/{album['photos'][0]['id']}/delete", headers=secretary, json={}
    )

    assert response.status_code == 204
    assert detail(api, secretary, album)["photos"] == []


def test_an_album_is_published_only_with_described_photos(
    api: TestClient, db_session: Session, secretary
) -> None:
    empty = make(api, secretary)
    assert detail(api, secretary, empty)["can_publish"] is False
    refused = api.post(
        f"{URL}/{empty['id']}/publish", headers=secretary, json={"version": empty["version"]}
    )
    assert refused.status_code == 422

    album = ready(api, secretary)
    asset = db_session.scalar(select(MediaAsset).where(MediaAsset.id == album["photos"][0]["id"]))
    asset.alt_text = None
    db_session.flush()
    assert detail(api, secretary, album)["can_publish"] is False
    undescribed = api.post(
        f"{URL}/{album['id']}/publish", headers=secretary, json={"version": album["version"]}
    )
    assert undescribed.status_code == 422
    assert detail(api, secretary, album)["status"] == "draft"


def test_publishing_shows_the_album_on_the_public_gallery_and_unpublishing_hides_it(
    api: TestClient, secretary
) -> None:
    album = ready(api, secretary, photos=2, title="Public Album")
    assert api.get(f"{PUBLIC}/{album['id']}").status_code == 404

    published = api.post(
        f"{URL}/{album['id']}/publish", headers=secretary, json={"version": album["version"]}
    )

    assert published.status_code == 200
    public = api.get(f"{PUBLIC}/{album['id']}").json()
    assert public["title"] == "Public Album" and len(public["photos"]) == 2
    assert public["photos"][0]["thumb_key"].startswith("gallery-photos/")
    listed = api.get(PUBLIC).json()["items"]
    mine = next(item for item in listed if item["id"] == album["id"])
    assert mine["photo_count"] == 2 and mine["cover"]["alt_text"] == "Photo 0"
    now = detail(api, secretary, album)
    assert now["status"] == "published" and now["can_delete"] is False and now["can_unpublish"]

    hidden = api.post(
        f"{URL}/{album['id']}/unpublish",
        headers=secretary,
        json={"version": published.json()["version"]},
    )

    assert hidden.status_code == 200
    assert api.get(f"{PUBLIC}/{album['id']}").status_code == 404
    assert detail(api, secretary, album)["published_at"] is None


def test_publishing_twice_or_from_an_old_view_is_refused(api: TestClient, secretary) -> None:
    album = ready(api, secretary)
    first = api.post(
        f"{URL}/{album['id']}/publish", headers=secretary, json={"version": album["version"]}
    )
    assert first.status_code == 200

    again = api.post(
        f"{URL}/{album['id']}/publish", headers=secretary, json={"version": first.json()["version"]}
    )
    stale = api.post(
        f"{URL}/{album['id']}/unpublish", headers=secretary, json={"version": album["version"]}
    )

    assert again.status_code == 409 and stale.status_code == 409


def test_photos_can_be_added_to_a_published_album_and_it_stays_public(
    api: TestClient, secretary
) -> None:
    album = ready(api, secretary)
    api.post(f"{URL}/{album['id']}/publish", headers=secretary, json={"version": album["version"]})

    assert upload(api, secretary, album, alt="Later photo").status_code == 201

    assert len(api.get(f"{PUBLIC}/{album['id']}").json()["photos"]) == 2


def test_a_draft_album_is_deleted_with_its_files_and_a_published_one_is_not(
    api: TestClient, db_session: Session, secretary, store: FakeStorage
) -> None:
    album = ready(api, secretary, photos=2)
    assert len(store.files) == 4
    published = ready(api, secretary)
    api.post(
        f"{URL}/{published['id']}/publish",
        headers=secretary,
        json={"version": published["version"]},
    )
    current = detail(api, secretary, published)
    refused = api.post(
        f"{URL}/{published['id']}/delete", headers=secretary, json={"version": current["version"]}
    )
    assert refused.status_code == 409

    gone = api.post(
        f"{URL}/{album['id']}/delete", headers=secretary, json={"version": album["version"]}
    )

    assert gone.status_code == 200
    assert api.get(f"{URL}/{album['id']}", headers=secretary).status_code == 404
    assert len(store.files) == 2
    assert (
        db_session.scalar(
            select(func.count()).select_from(Gallery).where(Gallery.id == album["id"])
        )
        == 0
    )
    assert (
        db_session.scalar(
            select(func.count())
            .select_from(GalleryItem)
            .where(GalleryItem.gallery_id == album["id"])
        )
        == 0
    )


def test_the_list_filters_by_status_and_pages(api: TestClient, secretary) -> None:
    draft = make(api, secretary, title="A draft")
    live = ready(api, secretary, title="A live one")
    api.post(f"{URL}/{live['id']}/publish", headers=secretary, json={"version": live["version"]})

    everything = api.get(URL, headers=secretary, params={"limit": 50}).json()
    drafts = api.get(URL, headers=secretary, params={"status": "draft", "limit": 50}).json()
    published = api.get(URL, headers=secretary, params={"status": "published", "limit": 50}).json()

    assert {draft["id"], live["id"]} <= {item["id"] for item in everything["items"]}
    assert draft["id"] in [i["id"] for i in drafts["items"]]
    assert live["id"] not in [i["id"] for i in drafts["items"]]
    assert live["id"] in [i["id"] for i in published["items"]]
    cover = next(i for i in published["items"] if i["id"] == live["id"])["cover"]
    assert cover["thumb_key"] and cover["alt_text"] == "Photo 0"
    assert api.get(URL, headers=secretary, params={"status": "weird"}).status_code == 422


@pytest.mark.parametrize(
    ("roles", "reads", "writes"),
    [
        (("SECRETARY",), 200, True),
        (("CONTENT_MANAGER",), 200, True),
        (("EXECUTIVE",), 200, False),
        (("TREASURER",), 403, False),
        ((), 403, False),
    ],
)
def test_who_can_read_and_who_can_write(
    api: TestClient, officer, secretary, roles, reads, writes
) -> None:
    album = ready(api, secretary)
    photo_id = album["photos"][0]["id"]
    headers = officer(*roles)

    for path in ("", "/events", f"/{album['id']}"):
        assert api.get(f"{URL}{path}", headers=headers).status_code == reads, path
    version = {"version": album["version"]}
    attempts = [
        api.post(URL, headers=headers, json={"title": "T", "category": "events"}),
        api.post(
            f"{URL}/{album['id']}",
            headers=headers,
            json={"title": "T", "category": "events", **version},
        ),
        api.post(f"{URL}/{album['id']}/publish", headers=headers, json=version),
        api.post(f"{URL}/{album['id']}/unpublish", headers=headers, json=version),
        api.post(f"{URL}/{album['id']}/delete", headers=headers, json=version),
        upload(api, headers, album),
        api.post(f"{URL}/{album['id']}/photos/{photo_id}", headers=headers, json={"alt_text": "x"}),
        api.post(
            f"{URL}/{album['id']}/photos/{photo_id}/move",
            headers=headers,
            json={"direction": "down"},
        ),
        api.post(f"{URL}/{album['id']}/photos/{photo_id}/delete", headers=headers, json={}),
    ]
    if writes:
        assert all(attempt.status_code != 403 for attempt in attempts)
    else:
        assert [attempt.status_code for attempt in attempts] == [403] * len(attempts)
        assert len(detail(api, secretary, album)["photos"]) == 1


def test_nobody_gets_in_without_signing_in_or_the_second_factor(api: TestClient, officer) -> None:
    weak = officer("SECRETARY", aal="aal1")

    assert api.get(URL, headers={}).status_code == 401
    assert api.get(URL, headers=weak).status_code == 403
    assert api.post(URL, headers=weak, json={"title": "T", "category": "events"}).status_code == 403


def test_the_management_pages_are_never_cached(api: TestClient, secretary) -> None:
    album = make(api, secretary)

    for path in ("", "/events", f"/{album['id']}"):
        response = api.get(f"{URL}{path}", headers=secretary)
        assert response.headers["cache-control"] == "private, no-store"
        assert "Authorization" in response.headers["vary"]


@pytest.mark.parametrize(
    "body",
    [
        {"title": "", "category": "events"},
        {"title": "x" * 201, "category": "events"},
        {"title": "Two\nlines", "category": "events"},
        {"title": "Hidden\u202etext", "category": "events"},
        {"title": "T", "category": "not-a-category"},
        {"title": "T", "category": "events", "extra": 1},
        {"title": "T", "category": "events", "event_id": "nope"},
    ],
)
def test_an_album_must_be_sensible(api: TestClient, secretary, body: dict) -> None:
    assert api.post(URL, headers=secretary, json=body).status_code == 422


def test_unknown_albums_and_photos_are_not_found(api: TestClient, secretary) -> None:
    ghost = uuid.uuid4()
    version = {"version": datetime.now(UTC).isoformat()}

    assert api.get(f"{URL}/{ghost}", headers=secretary).status_code == 404
    assert api.post(f"{URL}/{ghost}/publish", headers=secretary, json=version).status_code == 404
    assert api.post(f"{URL}/{ghost}/delete", headers=secretary, json=version).status_code == 404
    assert upload(api, secretary, {"id": str(ghost)}).status_code == 404


def test_the_audit_log_holds_ids_and_fixed_words_only(
    api: TestClient, db_session: Session, secretary
) -> None:
    album = make(api, secretary, title="Secret title")
    upload(api, secretary, album, alt="Secret description", caption="Secret caption")
    now = detail(api, secretary, album)
    photo_id = now["photos"][0]["id"]
    api.post(
        f"{URL}/{album['id']}/photos/{photo_id}",
        headers=secretary,
        json={"alt_text": "Secret other", "caption": "Secret more"},
    )
    upload(api, secretary, album, alt="Second")
    api.post(
        f"{URL}/{album['id']}/photos/{photo_id}/move", headers=secretary, json={"direction": "down"}
    )
    api.post(f"{URL}/{album['id']}/photos/{photo_id}/delete", headers=secretary, json={})
    current = detail(api, secretary, album)
    api.post(
        f"{URL}/{album['id']}",
        headers=secretary,
        json={"title": "Secret new", "category": "youth", "version": current["version"]},
    )
    current = detail(api, secretary, album)
    api.post(
        f"{URL}/{album['id']}/publish", headers=secretary, json={"version": current["version"]}
    )
    current = detail(api, secretary, album)
    api.post(
        f"{URL}/{album['id']}/unpublish", headers=secretary, json={"version": current["version"]}
    )
    current = detail(api, secretary, album)
    api.post(f"{URL}/{album['id']}/delete", headers=secretary, json={"version": current["version"]})

    assert set(actions(db_session)) >= {
        "gallery.create",
        "gallery.update",
        "gallery.publish",
        "gallery.unpublish",
        "gallery.delete",
        "gallery.photo.add",
        "gallery.photo.update",
        "gallery.photo.move",
        "gallery.photo.remove",
    }
    logged = " ".join(
        f"{row.detail} {row.target_id}"
        for row in db_session.scalars(
            select(AuditLog).where(AuditLog.action.startswith("gallery."))
        )
    )
    assert "Secret" not in logged and "Yam" not in logged


def test_the_database_refuses_a_thumbnail_key_that_is_not_relative(db_session: Session) -> None:
    for key in ("https://elsewhere.example/x.jpg", "../x.jpg", "/x.jpg"):
        with pytest.raises(DBAPIError, match="thumb_key_relative"), db_session.begin_nested():
            db_session.execute(
                text(
                    "insert into app.media_assets (id, storage_key, thumb_key, mime_type,"
                    " size_bytes) values (gen_random_uuid(), :key, :thumb, 'image/jpeg', 1)"
                ),
                {"key": f"gallery-photos/{uuid.uuid4().hex}.jpg", "thumb": key},
            )


def test_photos_are_cached_for_a_day_only(api: TestClient, secretary, store: FakeStorage) -> None:
    ready(api, secretary)

    assert store.max_ages == [86_400, 86_400]


def test_the_last_photo_of_a_published_album_cannot_be_removed(api: TestClient, secretary) -> None:
    album = ready(api, secretary)
    published = api.post(
        f"{URL}/{album['id']}/publish", headers=secretary, json={"version": album["version"]}
    )
    assert published.status_code == 200
    photo_id = album["photos"][0]["id"]

    refused = api.post(f"{URL}/{album['id']}/photos/{photo_id}/delete", headers=secretary, json={})

    assert refused.status_code == 422
    assert len(detail(api, secretary, album)["photos"]) == 1
    # Unpublished, the same photo can go.
    current = detail(api, secretary, album)
    api.post(
        f"{URL}/{album['id']}/unpublish", headers=secretary, json={"version": current["version"]}
    )
    removed = api.post(f"{URL}/{album['id']}/photos/{photo_id}/delete", headers=secretary, json={})
    assert removed.status_code == 204


def test_a_change_to_the_photos_makes_an_old_view_of_the_album_stale(
    api: TestClient, secretary
) -> None:
    album = ready(api, secretary, photos=2)
    old = album["version"]

    api.post(
        f"{URL}/{album['id']}/photos/{album['photos'][0]['id']}/move",
        headers=secretary,
        json={"direction": "down"},
    )

    assert detail(api, secretary, album)["version"] != old
    stale = api.post(f"{URL}/{album['id']}/publish", headers=secretary, json={"version": old})
    assert stale.status_code == 409


def test_a_caption_that_is_not_plain_text_is_refused_not_dropped(
    api: TestClient, secretary
) -> None:
    album = make(api, secretary)

    for caption in ("two\nlines", "hidden\u202etext"):
        assert upload(api, secretary, album, caption=caption).status_code == 422
    assert detail(api, secretary, album)["photos"] == []


def test_a_photo_shared_with_another_album_keeps_its_files(
    api: TestClient, db_session: Session, secretary, store: FakeStorage
) -> None:
    first = ready(api, secretary)
    second = make(api, secretary, title="Second")
    shared = first["photos"][0]
    db_session.add(GalleryItem(gallery_id=second["id"], media_asset_id=shared["id"], sort_order=1))
    db_session.flush()

    removed = api.post(
        f"{URL}/{first['id']}/photos/{shared['id']}/delete", headers=secretary, json={}
    )

    assert removed.status_code == 204
    assert detail(api, secretary, first)["photos"] == []
    assert shared["storage_key"] in store.files and shared["thumb_key"] in store.files
    gone = api.post(
        f"{URL}/{second['id']}/delete", headers=secretary, json={"version": second["version"]}
    )
    assert gone.status_code == 200
    # Now nobody holds it, so its files go with the last album.
    assert shared["storage_key"] not in store.files
