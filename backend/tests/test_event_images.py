from io import BytesIO

import pytest
from PIL import Image

from app import images, storage
from app.config import Settings


def picture(kind: str = "JPEG", size: tuple[int, int] = (40, 20), **save) -> bytes:
    out = BytesIO()
    Image.new("RGB", size, "green").save(out, format=kind, **save)
    return out.getvalue()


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
