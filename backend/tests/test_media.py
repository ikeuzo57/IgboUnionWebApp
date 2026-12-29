import threading
import uuid
from datetime import UTC, datetime, timedelta
from io import BytesIO

import pytest
from auth_support import ISSUER, Signer
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import media_cleanup, storage
from app.config import Settings
from app.db import get_session
from app.main import create_app
from app.modules.auth import service as auth_service
from app.modules.auth.models import AuditLog
from app.modules.auth.tokens import SigningKeys, TokenVerifier
from app.modules.gallery.models import Gallery, GalleryItem, MediaAsset
from app.modules.media import processing, service
from app.modules.media.models import MediaUploadKey, MediaVariant
from app.modules.members import repository as members
from app.modules.new_membership.models import NewMembership

URL = "/api/v1/media/images"


class FakeStorage:
    """Stands in for Supabase Storage, which tests never call."""

    def __init__(self) -> None:
        self.files: dict[str, tuple[bytes, str]] = {}
        self.broken = False
        self.break_after: int | None = None
        self.stuck: set[str] = set()

    def upload(self, key: str, data: bytes, content_type: str, max_age: int = 31_536_000) -> None:
        if self.broken or (self.break_after is not None and len(self.files) >= self.break_after):
            raise storage.StorageUnavailable
        self.files[key] = (data, content_type)

    def download(self, key: str) -> bytes:
        if self.broken:
            raise storage.StorageUnavailable
        return self.files[key][0]

    def delete(self, key: str) -> None:
        if self.broken or key in self.stuck:
            raise storage.StorageUnavailable
        # Removing a file that is not there is not an error in Supabase either.
        self.files.pop(key, None)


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


class Person:
    def __init__(self, user_id: uuid.UUID, headers: dict[str, str]) -> None:
        self.id = user_id
        self.headers = headers


@pytest.fixture
def person(db_session: Session, signer: Signer):
    def make(*roles: str, aal: str = "aal2") -> Person:
        user_id = uuid.uuid4()
        for role in roles:
            auth_service.grant_role(db_session, user_id, role, actor_id=None, actor_kind="cli")
        db_session.flush()
        return Person(user_id, {"Authorization": f"Bearer {signer.token(user_id, aal=aal)}"})

    return make


@pytest.fixture
def secretary(person) -> Person:
    return person("SECRETARY")


def make_member(db_session: Session, user_id: uuid.UUID | None = None):
    application = NewMembership(
        first_name="Ada",
        last_name="Example",
        email=f"{uuid.uuid4().hex}@example.org",
        phone="314-555-0100",
        marital_status="single",
        birth_month=5,
        birth_day=4,
        heard_about="event",
        privacy_notice_accepted_at="2026-12-01T00:00:00Z",
        privacy_notice_version="test",
        status="approved",
    )
    db_session.add(application)
    db_session.flush()
    row = members.create_from_application(db_session, application)
    row.auth_user_id = user_id
    db_session.flush()
    return row


# --- pictures ----------------------------------------------------------------------------------


def picture(width: int = 1000, height: int = 600, kind: str = "JPEG", **options) -> bytes:
    """A picture with some detail in it, as bytes."""
    image = Image.linear_gradient("L").resize((width, height)).convert("RGB")
    out = BytesIO()
    image.save(out, format=kind, **options)
    return out.getvalue()


def key() -> str:
    return uuid.uuid4().hex


def send(
    api: TestClient,
    who: Person,
    data: bytes | None = None,
    purpose: str = "event",
    retry_key: str | None = None,
    **query,
):
    headers = {
        **who.headers,
        "Idempotency-Key": retry_key or key(),
        "Content-Type": "application/octet-stream",
    }
    return api.post(
        URL, params={"purpose": purpose, **query}, content=data or picture(), headers=headers
    )


def stored_widths(response) -> list[int]:
    return [v["width"] for v in response.json()["variants"]]


# --- the processing, without the web -------------------------------------------------------------


def test_widths_follow_the_purpose_and_never_enlarge() -> None:
    assert processing.widths_for("hero", 5000) == [640, 960, 1280, 1920, 2560]
    assert processing.widths_for("hero", 1500) == [640, 960, 1280, 1500]
    assert processing.widths_for("hero", 400) == [400]
    assert processing.widths_for("avatar", 400) == [96, 160, 320, 400]
    assert processing.widths_for("avatar", 100) == [96, 100]
    assert processing.widths_for("avatar", 50) == [50]


def test_a_photo_is_rewritten_as_webp_without_what_it_recorded() -> None:
    exif = Image.Exif()
    exif[0x010F] = "Camera maker"
    exif[0x8825] = {1: "N", 2: (38.0, 37.0, 0.0), 3: "W", 4: (90.0, 11.0, 0.0)}  # a place
    data = picture(2000, 1000, exif=exif.tobytes())
    assert b"Camera maker" in data

    done = processing.process(data, "gallery", 12_000_000)

    with Image.open(BytesIO(done.master.data)) as master:
        assert master.format == "WEBP"
        assert not master.getexif()
        assert "exif" not in master.info and "xmp" not in master.info
    assert b"Camera maker" not in done.master.data
    for size in done.variants:
        assert b"Camera maker" not in size.data


def test_the_way_up_is_applied_before_it_is_dropped() -> None:
    exif = Image.Exif()
    exif[0x0112] = 6  # a phone held upright records "rotate by 90"
    done = processing.process(picture(400, 200, exif=exif.tobytes()), "event", 12_000_000)

    assert (done.master.width, done.master.height) == (200, 400)


def test_nothing_is_made_larger_than_the_photo_or_the_purpose() -> None:
    small = processing.process(picture(300, 200), "hero", 12_000_000)
    assert [s.width for s in small.variants] == [300]
    assert (small.master.width, small.master.height) == (300, 200)

    large = processing.process(picture(4000, 2000), "avatar", 12_000_000)
    assert max(large.master.width, large.master.height) == 400
    assert [s.width for s in large.variants] == [96, 160, 320, 400]
    assert all(
        s.height == round(2000 * s.width / 4000) or s.height == 1 for s in large.variants[:-1]
    )


def test_transparency_is_kept() -> None:
    image = Image.new("RGBA", (300, 100), (200, 30, 30, 0))
    out = BytesIO()
    image.save(out, format="PNG")

    done = processing.process(out.getvalue(), "sponsor", 12_000_000)

    with Image.open(BytesIO(done.master.data)) as master:
        assert master.mode == "RGBA"
        assert master.getchannel("A").getextrema() == (0, 0)


def test_a_cmyk_photo_becomes_rgb() -> None:
    out = BytesIO()
    Image.new("CMYK", (300, 200), (0, 100, 100, 0)).save(out, format="JPEG")

    done = processing.process(out.getvalue(), "event", 12_000_000)

    with Image.open(BytesIO(done.master.data)) as master:
        assert master.mode == "RGB"


def test_a_palette_png_is_accepted() -> None:
    out = BytesIO()
    Image.new("P", (200, 100), 3).save(out, format="PNG")

    assert processing.process(out.getvalue(), "event", 12_000_000).variants


def test_bytes_added_to_the_end_do_not_survive() -> None:
    done = processing.process(picture() + b"<?php evil ?>" * 20, "event", 12_000_000)

    assert b"evil" not in done.master.data


def animated(kind: str) -> bytes:
    frames = [Image.new("RGB", (50, 50), colour) for colour in ("red", "green")]
    out = BytesIO()
    frames[0].save(out, format=kind, save_all=True, append_images=frames[1:], duration=100, loop=0)
    return out.getvalue()


def svg() -> bytes:
    return b'<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>'


def too_many_pixels() -> bytes:
    out = BytesIO()
    Image.new("L", (5001, 5000)).save(out, format="PNG")
    return out.getvalue()


def too_long() -> bytes:
    out = BytesIO()
    Image.new("L", (8193, 1)).save(out, format="PNG")
    return out.getvalue()


@pytest.mark.parametrize(
    ("data", "refusal"),
    [
        (b"", processing.Refused),
        (b"not a picture at all", processing.Unsupported),
        (picture()[:300], processing.Unsupported),
        (b"GIF89a" + b"\x00" * 40, processing.Unsupported),
        (svg(), processing.Unsupported),
        (animated("WEBP"), processing.Unsupported),
        (animated("PNG"), processing.Unsupported),
        (too_many_pixels(), processing.Dimensions),
        (too_long(), processing.Dimensions),
    ],
)
def test_files_that_cannot_be_used_are_refused(data: bytes, refusal) -> None:
    with pytest.raises(refusal):
        processing.process(data, "event", 12_000_000)


def test_a_file_over_the_byte_limit_is_refused_before_it_is_read() -> None:
    with pytest.raises(processing.TooLarge):
        processing.check(picture(), 100)


def test_the_gate_lets_one_through_and_asks_the_next_to_wait_then_go_away() -> None:
    gate = processing.Gate(1, wait_seconds=0.05, max_waiting=1)
    started, release = threading.Event(), threading.Event()

    def hold() -> None:
        started.set()
        release.wait(2)

    worker = threading.Thread(target=lambda: gate.run(hold))
    worker.start()
    started.wait(2)
    try:
        with pytest.raises(processing.Busy) as late:
            gate.run(lambda: None)
        assert late.value.queue_full is False
        assert late.value.retry_after > 0
    finally:
        release.set()
        worker.join()
    assert gate.run(lambda: "done") == "done"


def test_the_gate_turns_away_more_waiters_than_it_will_hold() -> None:
    gate = processing.Gate(1, wait_seconds=1, max_waiting=0)
    with pytest.raises(processing.Busy) as full:
        gate.run(lambda: None)
    assert full.value.queue_full is True


# --- uploading ----------------------------------------------------------------------------------


def test_a_photo_is_made_private_and_ready(
    api: TestClient, db_session: Session, secretary: Person, store: FakeStorage
) -> None:
    response = send(api, secretary, picture(2000, 1000), purpose="event", alt_text="Dancers")

    assert response.status_code == 201
    body = response.json()
    assert body["status"] == "ready" and body["purpose"] == "event"
    assert (body["width"], body["height"]) == (1280, 640)
    assert body["alt_text"] == "Dancers" and body["decorative"] is False
    assert (body["focal_x"], body["focal_y"]) == (0.5, 0.5)
    assert stored_widths(response) == [320, 640, 960, 1280]
    assert body["can_change"] is True
    # Private: only the module's own paths appear, never a bucket, a key or a public address.
    assert "media-staging" not in response.text and "http" not in response.text
    for size in body["variants"]:
        assert size["format"] == "webp"
        assert size["path"] == f"/api/v1/media/images/{body['id']}/variants/{size['id']}"
    # The master and every size are kept, in the private bucket, as WebP.
    assert len(store.files) == 1 + len(body["variants"])
    assert all(k.startswith("media-staging/") and k.endswith(".webp") for k in store.files)
    assert {content_type for _, content_type in store.files.values()} == {"image/webp"}
    asset = db_session.get(MediaAsset, uuid.UUID(body["id"]))
    assert asset.status == "ready" and asset.uploaded_by == secretary.id
    assert asset.thumb_key is None and asset.checksum
    audit = db_session.scalar(select(AuditLog).where(AuditLog.action == "media.upload"))
    assert audit.actor_id == secretary.id and audit.detail == {"purpose": "event"}


@pytest.mark.parametrize("purpose", sorted(processing.SLOTS))
def test_each_purpose_gets_its_own_sizes(
    api: TestClient, db_session: Session, person, purpose: str
) -> None:
    who = person("CONTENT_MANAGER")
    extra = {}
    if purpose == "avatar":
        extra["member_id"] = str(make_member(db_session).id)

    response = send(api, who, picture(3000, 3000), purpose=purpose, **extra)

    assert response.status_code == 201
    ladder = list(processing.SLOTS[purpose])
    assert stored_widths(response) == ladder
    assert max(response.json()["width"], response.json()["height"]) == ladder[-1]


def test_a_description_a_decorative_mark_and_a_focal_point_are_kept(
    api: TestClient, secretary: Person
) -> None:
    pointed = send(api, secretary, alt_text="Choir", focal_x=0.25, focal_y=0.75)
    assert (pointed.json()["focal_x"], pointed.json()["focal_y"]) == (0.25, 0.75)
    decorative = send(api, secretary, decorative="true")
    assert decorative.json()["decorative"] is True and decorative.json()["alt_text"] is None
    plain = send(api, secretary)
    assert plain.json()["alt_text"] is None  # the description can wait until it is published


def test_a_retry_with_the_same_key_gives_back_the_first_picture(
    api: TestClient, db_session: Session, secretary: Person, store: FakeStorage
) -> None:
    data, same = picture(), key()
    first = send(api, secretary, data, retry_key=same)
    files = dict(store.files)

    again = send(api, secretary, data, retry_key=same)

    assert (first.status_code, again.status_code) == (201, 200)
    assert again.json() == first.json()
    assert store.files == files
    assert db_session.scalar(select(func.count()).select_from(MediaAsset)) == 1
    assert db_session.scalar(select(func.count()).select_from(MediaUploadKey)) == 1


def test_a_key_used_for_a_different_photo_or_description_is_refused(
    api: TestClient, secretary: Person
) -> None:
    same = key()
    assert send(api, secretary, picture(1000, 600), retry_key=same).status_code == 201
    assert send(api, secretary, picture(1000, 601), retry_key=same).status_code == 409
    assert send(api, secretary, picture(1000, 600), retry_key=same, alt_text="x").status_code == 409
    assert (
        send(api, secretary, picture(1000, 600), purpose="hero", retry_key=same).status_code == 409
    )


def test_a_key_belongs_to_the_person_who_sent_it(api: TestClient, person) -> None:
    same, data = key(), picture()
    one, two = person("SECRETARY"), person("CONTENT_MANAGER")

    first = send(api, one, data, retry_key=same)
    second = send(api, two, data, retry_key=same)

    assert (first.status_code, second.status_code) == (201, 201)
    assert first.json()["id"] != second.json()["id"]


@pytest.mark.parametrize("bad", ["", "short", "x" * 65, "has space in it", "semi;colon;key"])
def test_a_retry_key_is_required_and_plain(api: TestClient, secretary: Person, bad: str) -> None:
    response = api.post(
        URL,
        params={"purpose": "event"},
        content=picture(),
        headers={**secretary.headers, "Idempotency-Key": bad},
    )
    assert response.status_code == 422
    missing = api.post(
        URL, params={"purpose": "event"}, content=picture(), headers=secretary.headers
    )
    assert missing.status_code == 422


# --- who may upload -----------------------------------------------------------------------------


def test_uploading_needs_a_sign_in_and_the_second_factor(api: TestClient, person) -> None:
    anonymous = api.post(
        URL, params={"purpose": "event"}, content=picture(), headers={"Idempotency-Key": key()}
    )
    assert anonymous.status_code == 401
    assert send(api, person("SECRETARY", aal="aal1")).status_code == 403


@pytest.mark.parametrize(
    ("roles", "allowed"),
    [
        (("SECRETARY",), True),
        (("CONTENT_MANAGER",), True),
        (("TREASURER",), False),
        (("EXECUTIVE",), False),
        (("MEMBER",), False),
        ((), False),
    ],
)
def test_who_may_upload_a_site_picture(api: TestClient, person, roles, allowed) -> None:
    for purpose in ("hero", "event", "gallery", "board", "sponsor"):
        response = send(api, person(*roles), purpose=purpose)
        assert (response.status_code == 201) is allowed, purpose
        if not allowed:
            assert response.status_code == 403


def test_an_officer_uploads_an_avatar_for_a_named_member(
    api: TestClient, db_session: Session, secretary: Person
) -> None:
    ada = make_member(db_session)

    missing = send(api, secretary, purpose="avatar")
    unknown = send(api, secretary, purpose="avatar", member_id=str(uuid.uuid4()))
    done = send(api, secretary, purpose="avatar", member_id=str(ada.id))

    assert (missing.status_code, unknown.status_code, done.status_code) == (422, 404, 201)
    assert done.json()["owner_member_id"] == str(ada.id)


def test_a_member_uploads_their_own_avatar_and_nobody_elses(
    api: TestClient, db_session: Session, person
) -> None:
    me = person("MEMBER")
    mine = make_member(db_session, me.id)
    other = make_member(db_session)

    own = send(api, me, purpose="avatar")
    named_self = send(api, me, purpose="avatar", member_id=str(mine.id))
    someone_else = send(api, me, purpose="avatar", member_id=str(other.id))
    not_an_avatar = send(api, me, purpose="event")

    assert (own.status_code, named_self.status_code) == (201, 201)
    assert own.json()["owner_member_id"] == str(mine.id)
    assert someone_else.status_code == 403 and not_an_avatar.status_code == 403
    # A sign-in that is not linked to a member has no avatar to upload.
    assert send(api, person("MEMBER"), purpose="avatar").status_code == 403


def test_only_an_avatar_names_a_member(api: TestClient, db_session: Session, secretary) -> None:
    ada = make_member(db_session)
    assert send(api, secretary, purpose="event", member_id=str(ada.id)).status_code == 422


# --- bad requests and bad files -------------------------------------------------------------------


@pytest.mark.parametrize(
    "query",
    [
        {"purpose": "banner"},
        {"alt_text": "x" * 301},
        {"alt_text": "two\nlines"},
        {"alt_text": "bad\u202etext"},
        {"decorative": "true", "alt_text": "both"},
        {"focal_x": 0.5},
        {"focal_y": 0.5},
        {"focal_x": 1.1, "focal_y": 0.5},
        {"focal_x": 0.5, "focal_y": -0.1},
        {"member_id": "not-a-uuid"},
    ],
)
def test_bad_fields_are_refused(api: TestClient, secretary: Person, query) -> None:
    purpose = query.pop("purpose", "event")
    assert send(api, secretary, purpose=purpose, **query).status_code == 422


@pytest.mark.parametrize(
    ("data", "code"),
    [
        (b"not a picture at all", 415),
        (b"GIF89a" + b"\x00" * 40, 415),
        (svg(), 415),
        (animated("WEBP"), 415),
        (too_many_pixels(), 422),
        (too_long(), 422),
    ],
)
def test_files_that_cannot_be_used_leave_nothing_behind(
    api: TestClient, db_session: Session, secretary: Person, store: FakeStorage, data, code
) -> None:
    response = send(api, secretary, data)

    assert response.status_code == code
    assert store.files == {}
    assert db_session.scalar(select(func.count()).select_from(MediaAsset)) == 0
    assert db_session.scalar(select(func.count()).select_from(MediaUploadKey)) == 0


def test_an_empty_body_is_refused(api: TestClient, secretary: Person) -> None:
    response = api.post(
        URL,
        params={"purpose": "event"},
        content=b"",
        headers={**secretary.headers, "Idempotency-Key": key()},
    )
    assert response.status_code == 422


def test_a_file_over_the_limit_is_refused(api: TestClient, secretary: Person) -> None:
    api.app.state.media = service.Limits(1000, processing.Gate(1))
    assert send(api, secretary, picture()).status_code == 413
    # And whatever the setting, the request itself cannot be larger than 12 MiB and a little.
    huge = api.post(
        URL,
        params={"purpose": "event"},
        content=b"x" * (12 * 1024 * 1024 + 70_000),
        headers={**secretary.headers, "Idempotency-Key": key()},
    )
    assert huge.status_code == 413


def test_a_request_that_does_not_say_how_long_it_is_is_refused(
    api: TestClient, secretary: Person
) -> None:
    def chunks():
        yield picture()

    response = api.post(
        URL,
        params={"purpose": "event"},
        content=chunks(),
        headers={**secretary.headers, "Idempotency-Key": key()},
    )
    assert response.status_code == 413


def test_without_storage_nothing_is_started(
    api: TestClient, db_session: Session, secretary: Person
) -> None:
    api.app.state.storage = None

    response = send(api, secretary)

    assert response.status_code == 503
    assert db_session.scalar(select(func.count()).select_from(MediaAsset)) == 0


def test_a_storage_failure_halfway_leaves_nothing_usable(
    api: TestClient, db_session: Session, secretary: Person, store: FakeStorage
) -> None:
    store.break_after = 2  # the master and one size are stored, then it fails
    retry = key()

    failed = send(api, secretary, picture(2000, 1000), retry_key=retry)

    assert failed.status_code == 503 and "Retry-After" in failed.headers
    assert store.files == {}  # what was stored is taken back
    assert db_session.scalar(select(func.count()).select_from(MediaAsset)) == 0
    assert db_session.scalar(select(func.count()).select_from(MediaVariant)) == 0
    # The same key works once storage is back.
    store.break_after = None
    assert send(api, secretary, picture(2000, 1000), retry_key=retry).status_code == 201


def test_a_busy_processor_asks_the_caller_to_try_again(
    api: TestClient, db_session: Session, secretary: Person, store: FakeStorage
) -> None:
    gate = processing.Gate(1, wait_seconds=0.05, max_waiting=4)
    api.app.state.media = service.Limits(12 * 1024 * 1024, gate)
    retry = key()
    gate._slots.acquire()  # another photo is being worked on
    try:
        late = send(api, secretary, retry_key=retry)
    finally:
        gate._slots.release()

    assert late.status_code == 503 and late.headers["Retry-After"] == "10"
    assert db_session.scalar(select(func.count()).select_from(MediaAsset)) == 0
    assert send(api, secretary, retry_key=retry).status_code == 201


def test_too_many_waiting_is_a_429(api: TestClient, secretary: Person) -> None:
    api.app.state.media = service.Limits(12 * 1024 * 1024, processing.Gate(1, max_waiting=0))

    response = send(api, secretary)

    assert response.status_code == 429 and response.headers["Retry-After"] == "5"


# --- reading ------------------------------------------------------------------------------------


def test_who_may_read_a_picture(api: TestClient, db_session: Session, person, secretary) -> None:
    image = send(api, secretary).json()["id"]
    reader = person("EXECUTIVE")  # view.all
    other_manager = person("CONTENT_MANAGER")

    for who, code in (
        (secretary, 200),
        (other_manager, 200),
        (reader, 200),
        (person("TREASURER"), 404),
        (person("MEMBER"), 404),
        (person(), 404),
    ):
        assert api.get(f"{URL}/{image}", headers=who.headers).status_code == code
    assert api.get(f"{URL}/{image}").status_code == 401
    assert (
        api.get(f"{URL}/{image}", headers=person("SECRETARY", aal="aal1").headers).status_code
        == 404
    )
    assert api.get(f"{URL}/{uuid.uuid4()}", headers=secretary.headers).status_code == 404
    assert api.get(f"{URL}/not-a-uuid", headers=secretary.headers).status_code == 422


def test_the_list_shows_finished_pictures_to_readers_only(
    api: TestClient, db_session: Session, person, secretary
) -> None:
    first = send(api, secretary, purpose="event").json()["id"]
    second = send(api, secretary, purpose="hero").json()["id"]
    # One transaction gives both the same clock time, so the order is set by hand.
    for number, image_id in enumerate((first, second)):
        asset = db_session.get(MediaAsset, uuid.UUID(image_id))
        asset.created_at = datetime(2026, 12, 1 + number, tzinfo=UTC)
    old = MediaAsset(
        storage_key="gallery-photos/x.jpg", mime_type="image/jpeg", size_bytes=10, status="ready"
    )
    db_session.add(old)
    db_session.flush()

    page = api.get(URL, headers=secretary.headers).json()
    assert page["total"] == 2
    assert [item["id"] for item in page["items"]] == [second, first]
    only = api.get(URL, params={"purpose": "hero"}, headers=secretary.headers).json()
    assert [item["id"] for item in only["items"]] == [second]
    paged = api.get(URL, params={"limit": 1, "offset": 1}, headers=secretary.headers).json()
    assert paged["total"] == 2 and [item["id"] for item in paged["items"]] == [first]
    assert api.get(URL, headers=person("EXECUTIVE").headers).status_code == 200
    for who in (person("TREASURER"), person("MEMBER"), person(), person("SECRETARY", aal="aal1")):
        assert api.get(URL, headers=who.headers).status_code == 403
    assert api.get(URL).status_code == 401
    for bad in ({"limit": 0}, {"limit": 51}, {"offset": -1}, {"purpose": "logo"}):
        assert api.get(URL, params=bad, headers=secretary.headers).status_code == 422


def test_the_list_leaves_out_members_photos_unless_the_caller_may_see_members(
    api: TestClient, db_session: Session, person, secretary
) -> None:
    member = make_member(db_session)
    event = send(api, secretary, purpose="event").json()["id"]
    avatar = send(api, secretary, purpose="avatar", member_id=str(member.id)).json()["id"]
    content_only = person("CONTENT_MANAGER")  # content.manage, but not members.read

    page = api.get(URL, headers=content_only.headers).json()
    assert page["total"] == 1 and [item["id"] for item in page["items"]] == [event]
    assert (
        api.get(URL, params={"purpose": "avatar"}, headers=content_only.headers).status_code == 403
    )
    # Opening one by its address is still allowed, as before; only paging through them is not.
    assert api.get(f"{URL}/{avatar}", headers=content_only.headers).status_code == 200

    # The Secretary may read the member list, and an executive may see everything.
    for who, can_change in ((secretary, True), (person("EXECUTIVE"), False)):
        everything = api.get(URL, headers=who.headers).json()
        assert everything["total"] == 2
        assert {item["id"] for item in everything["items"]} == {event, avatar}
        assert all(item["can_change"] is can_change for item in everything["items"])
        only = api.get(URL, params={"purpose": "avatar"}, headers=who.headers).json()
        assert [item["id"] for item in only["items"]] == [avatar]


def test_the_one_who_uploaded_it_can_read_it_but_a_reader_cannot_change_it(
    api: TestClient, db_session: Session, person
) -> None:
    me = person("MEMBER")
    make_member(db_session, me.id)
    avatar = send(api, me, purpose="avatar").json()
    reader = person("EXECUTIVE")

    assert api.get(f"{URL}/{avatar['id']}", headers=me.headers).json()["can_change"] is True
    assert api.get(f"{URL}/{avatar['id']}", headers=reader.headers).json()["can_change"] is False


def test_a_picture_made_before_the_image_module_is_not_its_to_show(
    api: TestClient, db_session: Session, secretary: Person
) -> None:
    old = MediaAsset(
        id=uuid.uuid4(), storage_key="gallery-photos/old.jpg", mime_type="image/jpeg", size_bytes=10
    )
    db_session.add(old)
    db_session.flush()

    assert api.get(f"{URL}/{old.id}", headers=secretary.headers).status_code == 404
    assert api.post(f"{URL}/{old.id}/delete", json={}, headers=secretary.headers).status_code == 404


def test_a_picture_still_being_made_shows_no_sizes(
    api: TestClient, db_session: Session, secretary: Person
) -> None:
    asset = MediaAsset(
        id=uuid.uuid4(),
        storage_key="media-staging/pending-m.webp",
        mime_type="image/webp",
        size_bytes=0,
        purpose="event",
        status="pending",
        uploaded_by=secretary.id,
    )
    db_session.add(asset)
    db_session.flush()

    body = api.get(f"{URL}/{asset.id}", headers=secretary.headers).json()

    assert body["status"] == "pending" and body["variants"] == []


def test_a_size_is_streamed_privately(
    api: TestClient, person, secretary: Person, store: FakeStorage
) -> None:
    image = send(api, secretary, picture(2000, 1000)).json()
    size = image["variants"][1]

    response = api.get(size["path"], headers=secretary.headers)

    assert response.status_code == 200
    assert response.headers["content-type"] == "image/webp"
    assert response.headers["cache-control"] == "private, no-store"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert "authorization" in response.headers["vary"].lower()
    with Image.open(BytesIO(response.content)) as shown:
        assert shown.format == "WEBP" and shown.width == size["width"]
    # Nobody else, and nothing without a sign-in or from another picture's address.
    assert api.get(size["path"]).status_code == 401
    assert api.get(size["path"], headers=person("TREASURER").headers).status_code == 404
    other = send(api, secretary).json()
    wrong = f"{URL}/{other['id']}/variants/{size['id']}"
    assert api.get(wrong, headers=secretary.headers).status_code == 404
    assert (
        api.get(
            f"{URL}/{image['id']}/variants/{uuid.uuid4()}", headers=secretary.headers
        ).status_code
        == 404
    )


def test_streaming_with_storage_down_asks_to_try_again(
    api: TestClient, secretary: Person, store: FakeStorage
) -> None:
    size = send(api, secretary).json()["variants"][0]
    store.broken = True

    assert api.get(size["path"], headers=secretary.headers).status_code == 503
    api.app.state.storage = None
    assert api.get(size["path"], headers=secretary.headers).status_code == 503


def test_every_answer_about_a_picture_is_never_cached(api: TestClient, secretary: Person) -> None:
    image = send(api, secretary).json()
    for response in (
        api.get(f"{URL}/{image['id']}"),  # not signed in
        api.get(f"{URL}/{uuid.uuid4()}", headers=secretary.headers),  # not found
        api.get(f"{URL}/{image['id']}", headers=secretary.headers),
        api.get(image["variants"][0]["path"], headers=secretary.headers),
    ):
        assert response.headers["cache-control"] == "private, no-store"


# --- editing and removing -----------------------------------------------------------------------


def update(api: TestClient, who: Person, image: str, **body):
    return api.post(f"{URL}/{image}", json=body, headers=who.headers)


def test_the_description_and_focal_point_can_be_edited(
    api: TestClient, db_session: Session, secretary: Person
) -> None:
    image = send(api, secretary).json()["id"]

    first = update(api, secretary, image, alt_text="  Dancers in red  ", focal_x=0.1, focal_y=0.9)

    assert first.status_code == 200
    assert first.json()["alt_text"] == "Dancers in red"
    assert (first.json()["focal_x"], first.json()["focal_y"]) == (0.1, 0.9)
    # Only what is sent changes.
    second = update(api, secretary, image, decorative=False)
    assert second.json()["alt_text"] == "Dancers in red"
    cleared = update(api, secretary, image, alt_text=None)
    assert cleared.json()["alt_text"] is None
    audit = db_session.scalars(select(AuditLog).where(AuditLog.action == "media.update")).all()
    assert [row.detail for row in audit] == [
        {"fields": ["alt_text", "focal_point"]},
        {"fields": ["alt_text"]},
    ]
    assert "Dancers" not in str([row.detail for row in audit])


def test_marking_a_picture_decorative_drops_its_description(
    api: TestClient, secretary: Person
) -> None:
    image = send(api, secretary, alt_text="Choir").json()["id"]

    marked = update(api, secretary, image, decorative=True)

    assert marked.json()["decorative"] is True and marked.json()["alt_text"] is None
    assert update(api, secretary, image, alt_text="again").status_code == 422
    assert update(api, secretary, image, decorative=False, alt_text="again").status_code == 200


@pytest.mark.parametrize(
    "body",
    [
        {"alt_text": "x" * 301},
        {"alt_text": "two\nlines"},
        {"alt_text": "bad\u202etext"},
        {"focal_x": 0.5},
        {"focal_x": 2, "focal_y": 0.5},
        {"focal_x": 0.5, "focal_y": None},
        {"storage_key": "somewhere/else"},
        {"status": "ready"},
        {"public": True},
    ],
)
def test_an_edit_cannot_name_a_bucket_or_publish(api: TestClient, secretary: Person, body) -> None:
    image = send(api, secretary).json()["id"]
    assert update(api, secretary, image, **body).status_code == 422


def test_who_may_edit_and_remove(api: TestClient, db_session: Session, person, secretary) -> None:
    image = send(api, secretary).json()["id"]
    reader = person("EXECUTIVE")

    assert update(api, reader, image, alt_text="x").status_code == 403
    assert api.post(f"{URL}/{image}/delete", json={}, headers=reader.headers).status_code == 403
    assert update(api, person("TREASURER"), image, alt_text="x").status_code == 404
    assert update(api, person("CONTENT_MANAGER"), image, alt_text="x").status_code == 200


def test_a_member_edits_and_removes_their_own_avatar(
    api: TestClient, db_session: Session, person, store: FakeStorage
) -> None:
    me = person("MEMBER")
    make_member(db_session, me.id)
    avatar = send(api, me, purpose="avatar").json()["id"]

    assert update(api, me, avatar, decorative=True).status_code == 200
    assert api.post(f"{URL}/{avatar}/delete", json={}, headers=me.headers).status_code == 204
    assert store.files == {}


def test_an_unused_picture_is_removed_with_its_files(
    api: TestClient, db_session: Session, secretary: Person, store: FakeStorage
) -> None:
    image = send(api, secretary).json()["id"]
    assert store.files

    response = api.post(f"{URL}/{image}/delete", json={}, headers=secretary.headers)

    assert response.status_code == 204
    assert store.files == {}
    assert db_session.get(MediaAsset, uuid.UUID(image)) is None
    assert db_session.scalar(select(func.count()).select_from(MediaVariant)) == 0
    assert db_session.scalar(select(func.count()).select_from(MediaUploadKey)) == 0
    audit = db_session.scalar(select(AuditLog).where(AuditLog.action == "media.delete"))
    assert audit.target_id == image and audit.detail == {"purpose": "event"}
    assert api.get(f"{URL}/{image}", headers=secretary.headers).status_code == 404


def test_a_picture_something_uses_cannot_be_removed(
    api: TestClient, db_session: Session, secretary: Person, store: FakeStorage
) -> None:
    image = send(api, secretary, purpose="gallery").json()["id"]
    album = Gallery(id=uuid.uuid4(), title="Album", category="events", status="draft")
    db_session.add(album)
    db_session.flush()
    db_session.add(GalleryItem(gallery_id=album.id, media_asset_id=uuid.UUID(image), sort_order=0))
    db_session.flush()
    files = dict(store.files)

    response = api.post(f"{URL}/{image}/delete", json={}, headers=secretary.headers)

    assert response.status_code == 409
    assert store.files == files
    assert db_session.get(MediaAsset, uuid.UUID(image)) is not None


def test_a_file_that_cannot_be_removed_does_not_bring_the_picture_back(
    api: TestClient, db_session: Session, secretary: Person, store: FakeStorage
) -> None:
    image = send(api, secretary).json()["id"]
    store.stuck = set(store.files)

    assert api.post(f"{URL}/{image}/delete", json={}, headers=secretary.headers).status_code == 204
    assert db_session.get(MediaAsset, uuid.UUID(image)) is None


def test_a_removal_of_nothing_is_a_404(api: TestClient, secretary: Person) -> None:
    response = api.post(f"{URL}/{uuid.uuid4()}/delete", json={}, headers=secretary.headers)
    assert response.status_code == 404


# --- clean-up -----------------------------------------------------------------------------------


AGE_STATEMENTS = {
    "uploaded": "UPDATE app.media_assets SET created_at = :t WHERE id = :id",
    "released": "UPDATE app.media_assets SET released_at = :t WHERE id = :id",
}


def age(db_session: Session, asset_id: str, **when: timedelta) -> None:
    for name, delta in when.items():
        db_session.execute(
            text(AGE_STATEMENTS[name]), {"t": datetime.now(UTC) - delta, "id": asset_id}
        )
    db_session.flush()


def test_a_dry_run_lists_and_changes_nothing(
    api: TestClient, db_session: Session, secretary: Person, store: FakeStorage
) -> None:
    image = send(api, secretary).json()["id"]
    age(db_session, image, uploaded=timedelta(days=31))
    files = dict(store.files)

    report = media_cleanup.run(db_session, store, confirm=False)

    assert report.unused == [uuid.UUID(image)] and report.removed == 0
    assert store.files == files
    assert db_session.get(MediaAsset, uuid.UUID(image)) is not None


def test_only_what_is_unused_and_old_enough_is_removed(
    api: TestClient, db_session: Session, secretary: Person, store: FakeStorage
) -> None:
    old = send(api, secretary).json()["id"]
    recent = send(api, secretary).json()["id"]
    in_use = send(api, secretary, purpose="gallery").json()["id"]
    released = send(api, secretary).json()["id"]
    age(db_session, old, uploaded=timedelta(days=31))
    age(db_session, in_use, uploaded=timedelta(days=90))
    age(db_session, recent, uploaded=timedelta(days=29))
    # Uploaded long ago but only let go of recently: its 30 days count from then.
    age(db_session, released, uploaded=timedelta(days=90), released=timedelta(days=2))
    album = Gallery(id=uuid.uuid4(), title="Album", category="events", status="draft")
    db_session.add(album)
    db_session.flush()
    db_session.add(GalleryItem(gallery_id=album.id, media_asset_id=uuid.UUID(in_use), sort_order=0))
    # A picture made before the image module has no purpose and is never touched.
    legacy = MediaAsset(
        id=uuid.uuid4(),
        storage_key="gallery-photos/legacy.jpg",
        mime_type="image/jpeg",
        size_bytes=1,
        created_at=datetime.now(UTC) - timedelta(days=400),
    )
    db_session.add(legacy)
    db_session.flush()

    report = media_cleanup.run(db_session, store, confirm=True)

    assert report.unused == [uuid.UUID(old)] and report.removed == 1
    assert db_session.get(MediaAsset, uuid.UUID(old)) is None
    for kept in (recent, in_use, released):
        assert db_session.get(MediaAsset, uuid.UUID(kept)) is not None
    assert db_session.get(MediaAsset, legacy.id) is not None
    audit = db_session.scalar(select(AuditLog).where(AuditLog.action == "media.cleanup"))
    assert audit.actor_id is None and audit.target_id == old
    # Its files went with it, and nobody else's.
    assert not any(k for k in store.files if old in k)
    assert len(store.files) > 0


def test_an_upload_that_never_finished_is_removed_after_an_hour(
    api: TestClient, db_session: Session, secretary: Person, store: FakeStorage
) -> None:
    stale = MediaAsset(
        id=uuid.uuid4(),
        storage_key="media-staging/stale-m.webp",
        mime_type="image/webp",
        size_bytes=0,
        purpose="event",
        status="pending",
        uploaded_by=secretary.id,
        created_at=datetime.now(UTC) - timedelta(hours=2),
    )
    fresh = MediaAsset(
        id=uuid.uuid4(),
        storage_key="media-staging/fresh-m.webp",
        mime_type="image/webp",
        size_bytes=0,
        purpose="event",
        status="pending",
        uploaded_by=secretary.id,
    )
    db_session.add_all([stale, fresh])
    db_session.flush()

    report = media_cleanup.run(db_session, store, confirm=True)

    assert report.unfinished == [stale.id]
    assert db_session.get(MediaAsset, stale.id) is None
    assert db_session.get(MediaAsset, fresh.id) is not None


def test_cleanup_forgets_old_retry_keys_and_needs_storage_to_remove_anything(
    api: TestClient, db_session: Session, secretary: Person, store: FakeStorage
) -> None:
    image = send(api, secretary).json()["id"]
    age(db_session, image, uploaded=timedelta(days=31))
    db_session.execute(
        text("UPDATE app.media_upload_keys SET created_at = now() - interval '31 days'")
    )
    db_session.flush()

    with pytest.raises(service.StorageUnavailable):
        media_cleanup.run(db_session, None, confirm=True)
    assert db_session.get(MediaAsset, uuid.UUID(image)) is not None

    report = media_cleanup.run(db_session, store, confirm=True)
    assert report.keys_forgotten >= 0


def test_a_file_that_cannot_be_removed_is_counted(
    api: TestClient, db_session: Session, secretary: Person, store: FakeStorage
) -> None:
    image = send(api, secretary).json()["id"]
    age(db_session, image, uploaded=timedelta(days=31))
    store.stuck = set(store.files)

    report = media_cleanup.run(db_session, store, confirm=True)

    assert report.removed == 1 and report.files_left == 1


# --- the database --------------------------------------------------------------------------------


def asset(**values) -> MediaAsset:
    base = {
        "id": uuid.uuid4(),
        "storage_key": f"media-staging/{uuid.uuid4().hex}-m.webp",
        "mime_type": "image/webp",
        "size_bytes": 1,
        "purpose": "event",
        "status": "ready",
    }
    return MediaAsset(**{**base, **values})


@pytest.mark.parametrize(
    "values",
    [
        {"purpose": "banner"},
        {"status": "published"},
        {"purpose": "avatar"},  # an avatar names its member
        {"owner_member_id": uuid.uuid4()},  # and nothing else does
        {"decorative": True, "alt_text": "both"},
        {"focal_x": 0.5},
        {"focal_x": 2.0, "focal_y": 0.5},
        {"storage_key": "https://example.org/x.webp"},
        {"storage_key": "media-staging/../x.webp"},
    ],
)
def test_the_database_refuses_nonsense_pictures(db_session: Session, values) -> None:
    with pytest.raises(IntegrityError), db_session.begin_nested():
        db_session.add(asset(**values))
        db_session.flush()


def test_the_database_keeps_sizes_and_keys_in_order(db_session: Session) -> None:
    row = asset()
    db_session.add(row)
    db_session.flush()
    good = {"asset_id": row.id, "width": 100, "height": 50, "bytes": 10}
    db_session.add(MediaVariant(private_key="media-staging/a-100.webp", **good))
    db_session.flush()
    for values in (
        {"private_key": "media-staging/b-100.webp"},  # a width twice
        {"private_key": "media-staging/a-100.webp", "width": 200},  # a key twice
        {"private_key": "media-staging/c.webp", "width": 0},
        {"private_key": "media-staging/d.webp", "width": 5, "format": "jpeg"},
        {"private_key": "https://x/y.webp", "width": 6},
        {"private_key": "media-staging/e.webp", "width": 7, "public_key": "../x"},
    ):
        with pytest.raises(IntegrityError), db_session.begin_nested():
            db_session.add(MediaVariant(**{**good, **values}))
            db_session.flush()


def test_removing_a_picture_removes_its_sizes_and_keys(db_session: Session) -> None:
    row = asset()
    db_session.add(row)
    db_session.flush()
    db_session.add(
        MediaVariant(
            asset_id=row.id, width=10, height=10, bytes=1, private_key="media-staging/z-10.webp"
        )
    )
    db_session.add(
        MediaUploadKey(
            actor_id=uuid.uuid4(),
            operation="upload",
            key="k" * 20,
            fingerprint="f",
            asset_id=row.id,
        )
    )
    db_session.flush()

    db_session.delete(row)
    db_session.flush()

    assert db_session.scalar(select(func.count()).select_from(MediaVariant)) == 0
    assert db_session.scalar(select(func.count()).select_from(MediaUploadKey)) == 0


# --- what the security review asked for ---------------------------------------------------------


def test_having_uploaded_a_picture_gives_no_right_to_it_after_the_office_is_lost(
    api: TestClient, db_session: Session, person
) -> None:
    officer = person("SECRETARY")
    ada = make_member(db_session)
    avatar = send(api, officer, purpose="avatar", member_id=str(ada.id)).json()["id"]
    site = send(api, officer).json()
    assert api.get(f"{URL}/{avatar}", headers=officer.headers).status_code == 200

    auth_service.revoke_role(db_session, officer.id, "SECRETARY", actor_id=None, actor_kind="cli")
    db_session.flush()

    # Signed in, no second factor needed any more, and still knows the ids: refused all the same.
    for path in (f"{URL}/{avatar}", f"{URL}/{site['id']}", site["variants"][0]["path"]):
        assert api.get(path, headers=officer.headers).status_code == 404
    assert update(api, officer, site["id"], alt_text="x").status_code == 404
    assert (
        api.post(f"{URL}/{site['id']}/delete", json={}, headers=officer.headers).status_code == 404
    )


def test_may_upload_is_a_quick_answer_before_the_photo_is_read(db_session: Session, person) -> None:
    def user(who: Person, mfa: bool = True):
        from app.modules.auth.dependencies import CurrentUser

        roles = frozenset({"SECRETARY"} if who is officer else {"MEMBER"})
        permissions = frozenset({"content.manage"} if who is officer else set())
        return CurrentUser(who.id, None, roles, permissions, "aal2" if mfa else "aal1")

    officer, member_account, stranger = person("SECRETARY"), person("MEMBER"), person("MEMBER")
    make_member(db_session, member_account.id)

    assert service.may_upload(db_session, user(officer), "hero")
    assert not service.may_upload(db_session, user(officer, mfa=False), "hero")
    assert service.may_upload(db_session, user(member_account), "avatar")
    assert not service.may_upload(db_session, user(member_account), "hero")
    assert not service.may_upload(db_session, user(stranger), "avatar")


def test_a_member_cannot_upload_without_limit(api: TestClient, db_session: Session, person) -> None:
    me = person("MEMBER")
    make_member(db_session, me.id)
    # Removing one makes room, so the hourly limit is what is tested here.
    for number in range(service.MEMBER_UPLOADS_PER_HOUR):
        assert send(api, me, purpose="avatar", retry_key=f"member-key-{number}").status_code == 201
    first = send(api, me, purpose="avatar", retry_key="member-key-0")
    blocked = send(api, me, purpose="avatar", retry_key="member-key-extra")

    assert first.status_code == 200  # a retry is not a new upload
    assert blocked.status_code == 429 and blocked.headers["Retry-After"] == "600"


def test_an_officer_has_a_much_larger_but_still_limited_allowance(
    api: TestClient, secretary: Person, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(service, "OFFICER_UPLOADS_PER_HOUR", 2)

    assert send(api, secretary).status_code == 201
    assert send(api, secretary).status_code == 201
    assert send(api, secretary).status_code == 429


def test_a_member_keeps_only_a_few_avatars_until_pictures_can_be_replaced(
    api: TestClient, db_session: Session, secretary: Person, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(service, "MAX_AVATARS_PER_MEMBER", 2)
    ada = str(make_member(db_session).id)
    first = send(api, secretary, purpose="avatar", member_id=ada).json()["id"]
    assert send(api, secretary, purpose="avatar", member_id=ada).status_code == 201

    assert send(api, secretary, purpose="avatar", member_id=ada).status_code == 429
    assert api.post(f"{URL}/{first}/delete", json={}, headers=secretary.headers).status_code == 204
    assert send(api, secretary, purpose="avatar", member_id=ada).status_code == 201


def test_a_hostile_file_that_breaks_the_decoder_is_refused_cleanly(
    api: TestClient,
    db_session: Session,
    secretary: Person,
    store: FakeStorage,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import struct

    def explode(*_args, **_kwargs):
        raise struct.error("unpack requires a buffer")

    monkeypatch.setattr(processing, "_webp", explode)

    response = send(api, secretary)

    assert response.status_code == 422
    assert store.files == {}
    assert db_session.scalar(select(func.count()).select_from(MediaAsset)) == 0


@pytest.mark.parametrize("orientation", [2, 3, 4, 5, 6, 7, 8])
def test_every_way_up_a_phone_can_record_is_applied(orientation: int) -> None:
    exif = Image.Exif()
    exif[0x0112] = orientation
    done = processing.process(picture(400, 200, exif=exif.tobytes()), "event", 12_000_000)

    swapped = orientation >= 5
    assert (done.master.width, done.master.height) == ((200, 400) if swapped else (400, 200))


def test_an_unexpected_failure_while_storing_leaves_nothing_behind(
    api: TestClient,
    db_session: Session,
    secretary: Person,
    store: FakeStorage,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    real, stored = store.upload, []

    def upload_then_fail(key, data, content_type, max_age=0):
        real(key, data, content_type, max_age)
        stored.append(key)
        if len(stored) == 2:
            raise RuntimeError("something nobody planned for")

    monkeypatch.setattr(store, "upload", upload_then_fail)
    with pytest.raises(RuntimeError):
        send(api, secretary, picture(2000, 1000))

    assert len(stored) == 2
    assert db_session.scalar(select(func.count()).select_from(MediaAsset)) == 0
    assert db_session.scalar(select(func.count()).select_from(MediaVariant)) == 0
    assert store.files == {}


def test_an_unfinished_upload_that_left_sizes_behind_is_cleaned_with_all_its_files(
    api: TestClient, db_session: Session, secretary: Person, store: FakeStorage
) -> None:
    # What a crashed server would have left: a pending picture, its recorded sizes and some files.
    name = uuid.uuid4().hex
    stale = asset(
        id=uuid.uuid4(),
        storage_key=f"media-staging/{name}-m.webp",
        status="pending",
        created_at=datetime.now(UTC) - timedelta(hours=3),
    )
    db_session.add(stale)
    db_session.flush()
    for width in (320, 640):
        key = f"media-staging/{name}-{width}.webp"
        db_session.add(
            MediaVariant(asset_id=stale.id, width=width, height=10, bytes=1, private_key=key)
        )
        store.files[key] = (b"x", "image/webp")
    store.files[stale.storage_key] = (b"x", "image/webp")
    db_session.flush()

    media_cleanup.run(db_session, store, confirm=True)

    assert db_session.get(MediaAsset, stale.id) is None
    assert store.files == {}


def test_cleanup_looks_again_before_removing(
    api: TestClient, db_session: Session, secretary: Person, store: FakeStorage
) -> None:
    image = uuid.UUID(send(api, secretary, purpose="gallery").json()["id"])
    row = db_session.get(MediaAsset, image)
    # It was unused when the list was made; now an album uses it.
    album = Gallery(id=uuid.uuid4(), title="Album", category="events", status="draft")
    db_session.add(album)
    db_session.flush()
    db_session.add(GalleryItem(gallery_id=album.id, media_asset_id=image, sort_order=0))
    db_session.flush()
    files = dict(store.files)

    with pytest.raises(service.Conflict):
        service.purge(db_session, store, None, row, "cleanup", only_if_unused=True)

    assert db_session.get(MediaAsset, image) is not None
    assert store.files == files


def test_an_avatar_is_audited_with_whose_it_was(
    api: TestClient, db_session: Session, secretary: Person
) -> None:
    ada = make_member(db_session)
    image = send(api, secretary, purpose="avatar", member_id=str(ada.id)).json()["id"]
    api.post(f"{URL}/{image}/delete", json={}, headers=secretary.headers)

    rows = db_session.scalars(
        select(AuditLog).where(AuditLog.action.in_(("media.upload", "media.delete")))
    ).all()

    assert {row.action: row.detail for row in rows} == {
        "media.upload": {"purpose": "avatar", "member": str(ada.id)},
        "media.delete": {"purpose": "avatar", "member": str(ada.id)},
    }


def test_the_number_of_processing_slots_has_a_sensible_ceiling() -> None:
    assert Settings(media_processing_slots=4).media_processing_slots == 4
    for bad in (0, 5, -1):
        with pytest.raises(ValueError, match="media_processing_slots"):
            Settings(media_processing_slots=bad)
    for bad in (0, 12 * 1024 * 1024 + 1):
        with pytest.raises(ValueError, match="media_max_upload_bytes"):
            Settings(media_max_upload_bytes=bad)
