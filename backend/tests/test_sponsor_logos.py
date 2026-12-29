"""A sponsor's logo: attach and replace, public copies made at publish and removed when hidden."""

import json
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

URL = "/api/v1/admin/sponsors"
WIDTHS = (320, 640, 960)


class FakeStorage:
    """Stands in for Supabase Storage, which tests never call."""

    def __init__(self) -> None:
        self.files: dict[str, bytes] = {}
        self.broken = False
        self.stuck: set[str] = set()

    def upload(self, key: str, data: bytes, content_type: str) -> None:
        if self.broken:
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
def make_sponsor(api: TestClient, secretary):
    def make(name: str = "Ada Foods") -> dict:
        created = api.post(URL, headers=secretary, json={"name": name}).json()
        assert created["version"]
        return created

    return make


@pytest.fixture
def sponsor(make_sponsor) -> dict:
    return make_sponsor()


@pytest.fixture
def make_logo(db_session: Session, store: FakeStorage):
    """A finished logo of the image module, with private sizes in the fake storage."""

    def make(*, alt: str | None = None, purpose: str = "sponsor") -> uuid.UUID:
        asset_id = uuid.uuid4()
        asset = MediaAsset(
            id=asset_id,
            storage_key=f"media-staging/{asset_id}/master.webp",
            mime_type="image/webp",
            size_bytes=100,
            width=960,
            height=320,
            purpose=purpose,
            status="ready",
            alt_text=alt,
            decorative=False,
        )
        db_session.add(asset)
        db_session.flush()
        store.files[asset.storage_key] = b"master"
        for width in WIDTHS:
            key = f"media-staging/{asset_id}/{width}.webp"
            store.files[key] = f"size-{asset_id}-{width}".encode()
            db_session.add(
                MediaVariant(
                    asset_id=asset_id, width=width, height=width // 3, bytes=100, private_key=key
                )
            )
        db_session.flush()
        return asset_id

    return make


def attach(api: TestClient, headers: dict, sponsor: dict, asset_id):
    return api.post(
        f"{URL}/{sponsor['id']}/logo",
        headers=headers,
        json={"version": sponsor["version"], "asset_id": str(asset_id)},
    )


def act(api: TestClient, headers: dict, sponsor: dict, action: str):
    return api.post(
        f"{URL}/{sponsor['id']}/{action}", headers=headers, json={"version": sponsor["version"]}
    )


def current(api: TestClient, headers: dict, sponsor: dict) -> dict:
    return api.get(f"{URL}/{sponsor['id']}", headers=headers).json()


def shown(api: TestClient) -> list[dict]:
    return api.get("/api/v1/sponsors").json()


def public_keys(db_session: Session, asset_id) -> list[str]:
    rows = db_session.scalars(
        select(MediaVariant.public_key).where(
            MediaVariant.asset_id == asset_id, MediaVariant.public_key.is_not(None)
        )
    )
    return sorted(rows)


def actions(db_session: Session, prefix: str) -> list[str]:
    query = select(AuditLog.action).where(AuditLog.action.startswith(prefix))
    return sorted(db_session.scalars(query))


def test_an_unpublished_logo_stays_private(
    api, db_session, store, secretary, sponsor, make_logo
) -> None:
    asset_id = make_logo()

    assert attach(api, secretary, sponsor, asset_id).status_code == 200

    detail = current(api, secretary, sponsor)
    assert detail["picture"]["id"] == str(asset_id) and detail["logo_path"] is None
    assert store.public() == []
    assert shown(api) == []
    assert actions(db_session, "sponsor.logo") == ["sponsor.logo.set"]


def test_publishing_copies_every_size_but_the_master_and_needs_no_description(
    api, db_session, store, secretary, sponsor, make_logo
) -> None:
    asset_id = make_logo(alt=None)
    saved = attach(api, secretary, sponsor, asset_id).json()

    assert (
        act(api, secretary, {**sponsor, "version": saved["version"]}, "publish").status_code == 200
    )

    assert len(store.public()) == len(WIDTHS)
    assert public_keys(db_session, asset_id) == store.public()
    [one] = shown(api)
    logo = one["logo"]
    assert [size["width"] for size in logo["sizes"]] == list(WIDTHS)
    assert {size["path"] for size in logo["sizes"]} == set(store.public())
    assert logo["alt_text"] is None
    text = str(one)
    assert str(asset_id) not in text and "media-staging" not in text
    assert store.files[f"media-staging/{asset_id}/master.webp"] == b"master"


def test_hiding_takes_the_public_copies_away_and_publishing_again_restores_them(
    api, db_session, store, secretary, sponsor, make_logo
) -> None:
    asset_id = make_logo()
    saved = attach(api, secretary, sponsor, asset_id).json()
    published = act(api, secretary, {**sponsor, "version": saved["version"]}, "publish").json()

    hidden = act(api, secretary, {**sponsor, "version": published["version"]}, "hide").json()

    assert store.public() == [] and public_keys(db_session, asset_id) == []
    assert shown(api) == []
    assert f"media-staging/{asset_id}/640.webp" in store.files
    again = act(api, secretary, {**sponsor, "version": hidden["version"]}, "publish")
    assert again.status_code == 200
    assert len(store.public()) == len(WIDTHS)
    assert actions(db_session, "media.") == ["media.publish", "media.publish", "media.unpublish"]


def test_copies_stay_while_the_sponsor_is_outside_its_dates(
    api, db_session, store, secretary, sponsor, make_logo
) -> None:
    saved = attach(api, secretary, sponsor, make_logo()).json()
    dated = api.post(
        f"{URL}/{sponsor['id']}",
        headers=secretary,
        json={"name": "Ada Foods", "ends_on": "2000-01-01", "version": saved["version"]},
    ).json()

    act(api, secretary, {**sponsor, "version": dated["version"]}, "publish")

    # Not listed on Home today, but published, so the copies exist.
    assert shown(api) == []
    assert len(store.public()) == len(WIDTHS)


def test_replacing_a_published_logo_swaps_the_public_copies(
    api, db_session, store, secretary, sponsor, make_logo
) -> None:
    old, new = make_logo(), make_logo()
    saved = attach(api, secretary, sponsor, old).json()
    published = act(api, secretary, {**sponsor, "version": saved["version"]}, "publish").json()
    old_copies = store.public()

    assert (
        attach(api, secretary, {**sponsor, "version": published["version"]}, new).status_code == 200
    )

    assert public_keys(db_session, old) == []
    assert store.public() == public_keys(db_session, new)
    assert set(old_copies).isdisjoint(store.public())
    assert db_session.get(MediaAsset, old).released_at is not None


def test_removing_the_logo_takes_the_copies_away(
    api, db_session, store, secretary, sponsor, make_logo
) -> None:
    saved = attach(api, secretary, sponsor, make_logo()).json()
    published = act(api, secretary, {**sponsor, "version": saved["version"]}, "publish").json()

    response = act(api, secretary, {**sponsor, "version": published["version"]}, "logo/delete")

    assert response.status_code == 200
    assert store.public() == []
    assert shown(api)[0]["logo"] is None


def test_a_logo_in_use_cannot_be_deleted_until_released(api, secretary, sponsor, make_logo) -> None:
    asset_id = make_logo()
    saved = attach(api, secretary, sponsor, asset_id).json()
    delete = f"/api/v1/media/images/{asset_id}/delete"

    assert api.post(delete, headers=secretary).status_code == 409
    act(api, secretary, {**sponsor, "version": saved["version"]}, "logo/delete")
    assert api.post(delete, headers=secretary).status_code in (200, 204)


def test_one_logo_on_two_sponsors_stays_public_while_either_is_published(
    api, store, secretary, make_sponsor, make_logo
) -> None:
    asset_id = make_logo()
    first, second = make_sponsor("One"), make_sponsor("Two")
    published = []
    for sponsor in (first, second):
        saved = attach(api, secretary, sponsor, asset_id).json()
        published.append(
            act(api, secretary, {**sponsor, "version": saved["version"]}, "publish").json()
        )

    act(api, secretary, {**first, "version": published[0]["version"]}, "hide")
    assert len(store.public()) == len(WIDTHS)
    act(api, secretary, {**second, "version": published[1]["version"]}, "hide")
    assert store.public() == []


def test_a_sponsor_logo_cannot_be_used_for_an_event(
    api, store, secretary, sponsor, make_logo
) -> None:
    """The logo's purpose is sponsor, so an event refuses it; the check is the purpose."""
    asset_id = make_logo()
    event = api.post(
        "/api/v1/admin/events",
        headers=secretary,
        json={
            "title": "T",
            "location": "L",
            "description": "D",
            "starts_at": "2098-09-01T17:00:00Z",
            "ends_at": "2098-09-01T22:00:00Z",
        },
    ).json()

    response = api.post(
        f"/api/v1/admin/events/{event['id']}/picture",
        headers=secretary,
        json={"version": event["version"], "asset_id": str(asset_id)},
    )

    assert response.status_code == 404


def test_choosing_a_library_logo_removes_an_old_style_one(
    api, db_session, store, secretary, sponsor, make_logo
) -> None:
    from app.modules.sponsors.models import Sponsor

    row = db_session.get(Sponsor, uuid.UUID(sponsor["id"]))
    row.logo_path = "sponsor-logos/old.png"
    store.files["sponsor-logos/old.png"] = b"old"
    db_session.flush()
    version = current(api, secretary, sponsor)["version"]

    attach(api, secretary, {**sponsor, "version": version}, make_logo())

    assert "sponsor-logos/old.png" not in store.files
    assert current(api, secretary, sponsor)["logo_path"] is None


def test_old_style_logos_still_show(api, db_session, secretary, sponsor) -> None:
    from app.modules.sponsors.models import Sponsor

    db_session.get(Sponsor, uuid.UUID(sponsor["id"])).logo_path = "sponsor-logos/old.png"
    db_session.flush()
    version = current(api, secretary, sponsor)["version"]
    act(api, secretary, {**sponsor, "version": version}, "publish")

    [one] = shown(api)
    assert one["logo_path"] == "sponsor-logos/old.png" and one["logo"] is None


def test_only_sponsor_logos_can_be_used(api, secretary, sponsor, make_logo) -> None:
    assert attach(api, secretary, sponsor, make_logo(purpose="event")).status_code == 404
    assert attach(api, secretary, sponsor, uuid.uuid4()).status_code == 404


@pytest.mark.parametrize("roles", [(), ("MEMBER",), ("TREASURER",), ("EXECUTIVE",)])
def test_only_those_who_manage_content_may_attach_or_remove(
    api, store, officer, sponsor, make_logo, roles
) -> None:
    asset_id = make_logo()
    for headers, code in ((officer(*roles), 403), ({}, 401)):
        assert attach(api, headers, sponsor, asset_id).status_code == code
        assert act(api, headers, sponsor, "logo/delete").status_code == code
    assert attach(api, officer("SECRETARY", aal="aal1"), sponsor, asset_id).status_code == 403


def test_an_out_of_date_change_does_nothing(api, store, secretary, sponsor, make_logo) -> None:
    saved = attach(api, secretary, sponsor, make_logo()).json()
    assert saved["version"] != sponsor["version"]

    assert attach(api, secretary, sponsor, make_logo()).status_code == 409
    assert store.public() == []


def test_a_storage_failure_while_publishing_leaves_the_sponsor_hidden(
    api, db_session, store, secretary, sponsor, make_logo
) -> None:
    asset_id = make_logo()
    saved = attach(api, secretary, sponsor, asset_id).json()
    store.broken = True

    response = act(api, secretary, {**sponsor, "version": saved["version"]}, "publish")

    assert response.status_code == 503
    store.broken = False
    assert store.public() == [] and public_keys(db_session, asset_id) == []
    assert current(api, secretary, sponsor)["is_published"] is False


def test_without_storage_a_logo_cannot_be_published(api, secretary, sponsor, make_logo) -> None:
    saved = attach(api, secretary, sponsor, make_logo()).json()
    api.app.state.storage = None

    assert (
        act(api, secretary, {**sponsor, "version": saved["version"]}, "publish").status_code == 503
    )


def test_a_logo_withdrawn_while_another_sponsor_publishes_it_is_not_published_blank(
    api, store, secretary, make_sponsor, make_logo, monkeypatch
) -> None:
    from app.modules.media import publication

    asset_id = make_logo()
    first, second = make_sponsor("One"), make_sponsor("Two")
    a = attach(api, secretary, first, asset_id).json()
    a = act(api, secretary, {**first, "version": a["version"]}, "publish").json()
    b = attach(api, secretary, second, asset_id).json()
    real = publication.copy_to_public

    def copy_then_hide_the_other(*args, **kwargs):
        copies = real(*args, **kwargs)
        assert copies == []
        monkeypatch.setattr(publication, "copy_to_public", real)
        assert act(api, secretary, {**first, "version": a["version"]}, "hide").status_code == 200
        return copies

    monkeypatch.setattr(publication, "copy_to_public", copy_then_hide_the_other)

    response = act(api, secretary, {**second, "version": b["version"]}, "publish")

    assert response.status_code == 409
    assert store.public() == []
    assert current(api, secretary, second)["is_published"] is False
    again = current(api, secretary, second)
    assert act(api, secretary, again, "publish").status_code == 200
    assert len(store.public()) == len(WIDTHS)


def test_removing_a_logo_that_is_not_there_changes_nothing(
    api, db_session, secretary, sponsor
) -> None:
    response = act(api, secretary, sponsor, "logo/delete")

    assert response.status_code == 200 and response.json()["version"] == sponsor["version"]
    assert actions(db_session, "sponsor.logo") == []


def test_cleanup_takes_away_copies_an_interrupted_hide_left(
    api, db_session, store, secretary, sponsor, make_logo
) -> None:
    from app import media_cleanup
    from app.modules.sponsors.models import Sponsor

    asset_id = make_logo()
    saved = attach(api, secretary, sponsor, asset_id).json()
    act(api, secretary, {**sponsor, "version": saved["version"]}, "publish")
    db_session.get(Sponsor, uuid.UUID(sponsor["id"])).is_published = False
    db_session.flush()

    assert media_cleanup.run(db_session, store, confirm=False).public_left == [asset_id]
    done = media_cleanup.run(db_session, store, confirm=True)

    assert done.files_left == 0 and store.public() == []


def test_a_sponsor_logo_description_may_be_cleared_while_published(
    api, secretary, sponsor, make_logo
) -> None:
    asset_id = make_logo(alt="Ada Foods sign")
    saved = attach(api, secretary, sponsor, asset_id).json()
    act(api, secretary, {**sponsor, "version": saved["version"]}, "publish")

    cleared = api.post(
        f"/api/v1/media/images/{asset_id}", headers=secretary, json={"alt_text": None}
    )

    assert cleared.status_code == 200


def test_a_logo_deleted_while_it_is_being_attached_is_not_found(
    api, db_session, secretary, sponsor, make_logo, monkeypatch
) -> None:
    from app.modules.sponsors import service

    asset_id = make_logo()
    real = service._logo

    def check_then_lose_it(*args, **kwargs):
        found = real(*args, **kwargs)
        db_session.query(MediaVariant).filter_by(asset_id=asset_id).delete()
        db_session.query(MediaAsset).filter_by(id=asset_id).delete()
        db_session.flush()
        return found

    monkeypatch.setattr(service, "_logo", check_then_lose_it)

    assert attach(api, secretary, sponsor, asset_id).status_code == 404
    assert current(api, secretary, sponsor)["picture"] is None


def _canonical(detail: dict) -> str:
    return json.dumps(detail, sort_keys=True)


def test_the_audit_names_the_logo_that_was_replaced_or_removed(
    api, db_session, secretary, sponsor, make_logo
) -> None:
    first, second = make_logo(), make_logo()
    a = attach(api, secretary, sponsor, first).json()
    b = attach(api, secretary, {**sponsor, "version": a["version"]}, second).json()
    act(api, secretary, {**sponsor, "version": b["version"]}, "logo/delete")

    details = [
        row.detail
        for row in db_session.scalars(
            select(AuditLog).where(AuditLog.action.startswith("sponsor.logo"))
        )
    ]

    # In no particular order: the rows of one test share a timestamp.
    expected = [
        {"picture": str(first), "from": None},
        {"picture": str(second), "from": str(first)},
        {"from": str(second)},
    ]
    assert sorted(details, key=_canonical) == sorted(expected, key=_canonical)
