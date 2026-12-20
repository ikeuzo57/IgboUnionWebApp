"""Turning an uploaded file into a picture that is safe to publish.

The type is judged by the contents. The picture is decoded and written out afresh, so what is
stored carries no location, camera or other hidden data, and nothing that was appended to it.
"""

import threading
from dataclasses import dataclass
from io import BytesIO

from PIL import Image, ImageOps

MAX_UPLOAD_BYTES = 5 * 1024 * 1024
# A small file can unpack into a very large picture. JPEG, which is what phones take, can be
# read at a reduced size, so it may be bigger than the formats that cannot.
MAX_PIXELS = 50_000_000
MAX_PIXELS_UNREDUCED = 24_000_000
# Decoding is what costs memory, so only this many pictures are worked on at once.
_decoding = threading.BoundedSemaphore(2)
# The longest side of what is stored.
MAX_SIDE = 1600

# Pillow's name for a format: the content type and the file ending.
FORMATS = {
    "JPEG": ("image/jpeg", "jpg"),
    "PNG": ("image/png", "png"),
    "WEBP": ("image/webp", "webp"),
}


class BadImage(Exception):  # noqa: N818
    pass


@dataclass(frozen=True)
class Picture:
    data: bytes
    content_type: str
    extension: str


def clean_picture(data: bytes) -> Picture:
    if not data or len(data) > MAX_UPLOAD_BYTES:
        raise BadImage
    with _decoding:
        return _rewrite(data)


def _rewrite(data: bytes) -> Picture:
    try:
        with Image.open(BytesIO(data), formats=list(FORMATS)) as source:
            # Many phones store a JPEG with extra pictures attached, which Pillow calls MPO.
            # Only the main picture is kept.
            kind = "JPEG" if source.format == "MPO" else source.format
            limit = MAX_PIXELS if kind == "JPEG" else MAX_PIXELS_UNREDUCED
            if kind not in FORMATS or source.width * source.height > limit:
                raise BadImage
            # Palette and other unusual pictures shrink badly, or not at all, until converted.
            usual = source.mode in ("RGB", "RGBA", "L", "CMYK")
            image = source if usual else source.convert("RGBA")
            # Shrunk before anything else copies it.
            image.thumbnail((MAX_SIDE, MAX_SIDE))
            # Phones record which way up the picture is separately; apply it before dropping it.
            image = ImageOps.exif_transpose(image)
            if image.mode not in ("RGB", "RGBA", "L"):
                image = image.convert("RGBA")
            if kind == "JPEG" and image.mode == "RGBA":
                image = image.convert("RGB")
            # Everything recorded about the file, as opposed to its pixels.
            image.info = {}
            out = BytesIO()
            image.save(out, format=kind, quality=85)
    except OSError, ValueError, SyntaxError, Image.DecompressionBombError:
        raise BadImage from None
    content_type, extension = FORMATS[kind]
    return Picture(out.getvalue(), content_type, extension)
