import uuid
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import seed
from app.modules.gallery.models import Gallery, GalleryItem, MediaAsset


def add_asset(session: Session, key: str, **fields) -> MediaAsset:
    asset = MediaAsset(
        storage_key=key,
        mime_type="image/jpeg",
        size_bytes=1000,
        alt_text=fields.pop("alt_text", f"alt for {key}"),
        **fields,
    )
    session.add(asset)
    session.flush()
    return asset


def add_gallery(
    session: Session,
    title: str,
    *,
    category: str = "events",
    status: str = "published",
    days_ago: float = 1,
    photos: tuple[str, ...] = (),
) -> Gallery:
    gallery = Gallery(
        title=title,
        category=category,
        status=status,
        published_at=datetime.now(UTC) - timedelta(days=days_ago),
    )
    session.add(gallery)
    session.flush()
    for order, key in enumerate(photos, start=1):
        asset = add_asset(session, f"{title.lower().replace(' ', '-')}/{key}")
        session.add(
            GalleryItem(
                gallery_id=gallery.id, media_asset_id=asset.id, sort_order=order, caption=key
            )
        )
    session.commit()
    return gallery


def titles(api: TestClient, **params: str | int) -> list[str]:
    response = api.get("/api/v1/galleries", params=params)
    assert response.status_code == 200, response.text
    return [item["title"] for item in response.json()["items"]]


def test_albums_are_listed_newest_first(api: TestClient, db_session: Session) -> None:
    add_gallery(db_session, "older", days_ago=10)
    add_gallery(db_session, "newer", days_ago=2)

    assert titles(api) == ["newer", "older"]


def test_drafts_and_future_albums_are_never_listed(api: TestClient, db_session: Session) -> None:
    add_gallery(db_session, "public")
    add_gallery(db_session, "draft", status="draft")
    add_gallery(db_session, "scheduled", days_ago=-5)

    assert titles(api) == ["public"]


def test_category_filter(api: TestClient, db_session: Session) -> None:
    add_gallery(db_session, "yam", category="events")
    add_gallery(db_session, "youth day", category="youth")

    assert titles(api, category="youth") == ["youth day"]
    assert api.get("/api/v1/galleries", params={"category": "nonsense"}).status_code == 422


def test_summary_has_count_and_first_photo_as_cover(api: TestClient, db_session: Session) -> None:
    add_gallery(db_session, "album", photos=("a.jpg", "b.jpg", "c.jpg"))
    add_gallery(db_session, "empty album", days_ago=5)

    items = {i["title"]: i for i in api.get("/api/v1/galleries").json()["items"]}

    assert items["album"]["photo_count"] == 3
    assert items["album"]["cover"]["storage_key"] == "album/a.jpg"
    assert items["empty album"]["photo_count"] == 0
    assert items["empty album"]["cover"] is None


def test_paging_reports_total(api: TestClient, db_session: Session) -> None:
    for n in range(5):
        add_gallery(db_session, f"album {n}", days_ago=n + 1)

    body = api.get("/api/v1/galleries", params={"limit": 2, "offset": 2}).json()

    assert body["total"] == 5
    assert [i["title"] for i in body["items"]] == ["album 2", "album 3"]


def test_detail_lists_photos_in_order(api: TestClient, db_session: Session) -> None:
    gallery = add_gallery(db_session, "album", photos=("a.jpg", "b.jpg"))

    body = api.get(f"/api/v1/galleries/{gallery.id}").json()

    assert body["title"] == "album"
    assert [p["caption"] for p in body["photos"]] == ["a.jpg", "b.jpg"]
    assert set(body["photos"][0]) == {
        "id",
        "storage_key",
        "thumb_key",
        "alt_text",
        "decorative",
        "caption",
        "width",
        "height",
        "focal_x",
        "focal_y",
        "sizes",
    }


@pytest.mark.parametrize("status,days_ago", [("draft", 1), ("published", -3)])
def test_detail_of_a_hidden_album_is_404(
    api: TestClient, db_session: Session, status: str, days_ago: float
) -> None:
    gallery = add_gallery(db_session, "hidden", status=status, days_ago=days_ago)

    assert api.get(f"/api/v1/galleries/{gallery.id}").status_code == 404
    assert api.get(f"/api/v1/galleries/{uuid.uuid4()}").status_code == 404
    assert api.get("/api/v1/galleries/not-an-id").status_code == 422


@pytest.mark.parametrize(
    "key",
    ["/etc/passwd", "../secret.jpg", "a/../b.jpg", "https://evil.example/x.jpg", "Upper.jpg", ""],
)
def test_storage_key_must_be_a_safe_relative_key(db_session: Session, key: str) -> None:
    with pytest.raises(IntegrityError):
        add_asset(db_session, key)
    db_session.rollback()


def test_published_album_needs_a_date(db_session: Session) -> None:
    db_session.add(Gallery(title="x", category="events", status="published", published_at=None))

    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_unknown_category_is_rejected(db_session: Session) -> None:
    db_session.add(Gallery(title="x", category="parties"))

    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_sample_albums_load_and_can_be_loaded_again(api: TestClient, db_session: Session) -> None:
    seed.seed_galleries(db_session)
    seed.seed_galleries(db_session)
    db_session.commit()

    body = api.get("/api/v1/galleries").json()

    assert body["total"] == len(seed.GALLERIES)
    assert [i["photo_count"] for i in body["items"]] == [n for _, _, n in seed.GALLERIES]
