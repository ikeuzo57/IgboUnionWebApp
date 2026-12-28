"""Turning an uploaded photo into a private master and the sizes its purpose needs.

The type is judged by the picture's own bytes, never its name. The picture is decoded and written
out afresh as WebP, so what is stored carries no location, camera or other hidden data and nothing
that was appended to it. Nothing is ever enlarged. It does not crop: how a picture fills its space
is the page's job, using the focal point.

Decoding is what costs memory and time, so only a set number of photos are worked on at once
(`Gate`): the planned server has one CPU and 2 GB.
"""

import hashlib
import threading
from collections.abc import Callable
from dataclasses import dataclass
from io import BytesIO
from typing import TypeVar

from PIL import Image, ImageCms

T = TypeVar("T")

MAX_PIXELS = 24_000_000
MAX_SIDE = 8192
FORMATS = ["JPEG", "PNG", "WEBP"]
MASTER_QUALITY = 90
VARIANT_QUALITY = 82

# The widths made for each kind of picture; the last is also the longest side kept. A picture is
# never made wider than it is.
SLOTS: dict[str, tuple[int, ...]] = {
    "hero": (640, 960, 1280, 1920, 2560),
    "event": (320, 640, 960, 1280),
    "gallery": (320, 640, 960, 1600),
    "board": (160, 320, 640, 800),
    "avatar": (96, 160, 320, 400),
    "sponsor": (320, 640, 960, 1200),
}


class Refused(Exception):  # noqa: N818
    """The file cannot be used. `reason` is a fixed word, never what the file said."""

    reason = "invalid"


class Unsupported(Refused):
    reason = "unsupported"


class TooLarge(Refused):
    """More bytes than allowed."""

    reason = "too_large"


class Dimensions(Refused):
    """More pixels, or a longer side, than allowed."""

    reason = "dimensions"


class Busy(Exception):  # noqa: N818
    """Every processing slot is taken. The caller should try again shortly."""

    def __init__(self, retry_after: int, queue_full: bool) -> None:
        super().__init__()
        self.retry_after = retry_after
        self.queue_full = queue_full


@dataclass(frozen=True)
class Size:
    width: int
    height: int
    data: bytes


@dataclass(frozen=True)
class Processed:
    master: Size
    variants: list[Size]
    checksum: str


class Gate:
    """Lets a set number of photos be processed at once, and a few more wait their turn."""

    def __init__(self, slots: int, wait_seconds: float = 10, max_waiting: int = 4) -> None:
        self._slots = threading.BoundedSemaphore(slots)
        self._wait = wait_seconds
        self._max_waiting = max_waiting
        self._waiting = 0
        self._lock = threading.Lock()

    def run(self, work: Callable[[], T]) -> T:
        with self._lock:
            if self._waiting >= self._max_waiting:
                raise Busy(retry_after=5, queue_full=True)
            self._waiting += 1
        try:
            got = self._slots.acquire(timeout=self._wait)
        finally:
            with self._lock:
                self._waiting -= 1
        if not got:
            raise Busy(retry_after=10, queue_full=False)
        try:
            return work()
        finally:
            self._slots.release()


def _open(data: bytes) -> Image.Image:
    try:
        image = Image.open(BytesIO(data), formats=FORMATS)
    except OSError, ValueError, SyntaxError, Image.DecompressionBombError:
        raise Unsupported from None
    return image


def check(data: bytes, max_bytes: int) -> None:
    """Refuse a file that cannot be used, from its header alone and without decoding it."""
    if not data:
        raise Refused
    if len(data) > max_bytes:
        raise TooLarge
    with _open(data) as image:
        width, height = image.size
        if width < 1 or height < 1 or width * height > MAX_PIXELS or max(width, height) > MAX_SIDE:
            raise Dimensions
        # A phone's JPEG can carry extra pictures (Pillow calls it MPO): only the first is used.
        # Anything else with more than one frame is an animation.
        if image.format != "MPO" and getattr(image, "n_frames", 1) > 1:
            raise Unsupported


def _to_srgb(image: Image.Image, profile: bytes | None) -> Image.Image:
    """Colours in sRGB, with a transparent channel only when the picture has one."""
    alpha = image.mode in ("RGBA", "LA", "PA") or "transparency" in image.info
    target = "RGBA" if alpha else "RGB"
    if profile:
        try:
            source = ImageCms.ImageCmsProfile(BytesIO(profile))
            srgb = ImageCms.createProfile("sRGB")
            if image.mode in ("RGB", "RGBA", "CMYK", "L", "LA"):
                return ImageCms.profileToProfile(image, source, srgb, outputMode=target)
        except ImageCms.PyCMSError, OSError, ValueError:
            pass
    return image if image.mode == target else image.convert(target)


# What a phone's "which way up" note (EXIF orientation 2 to 8) means, as a turn or a flip.
TURNS = {
    2: Image.Transpose.FLIP_LEFT_RIGHT,
    3: Image.Transpose.ROTATE_180,
    4: Image.Transpose.FLIP_TOP_BOTTOM,
    5: Image.Transpose.TRANSPOSE,
    6: Image.Transpose.ROTATE_270,
    7: Image.Transpose.TRANSVERSE,
    8: Image.Transpose.ROTATE_90,
}


def _upright(image: Image.Image, orientation: int | None) -> Image.Image:
    turn = TURNS.get(orientation or 1)
    return image.transpose(turn) if turn is not None else image


def _webp(image: Image.Image, quality: int) -> bytes:
    out = BytesIO()
    image.save(out, format="WEBP", quality=quality, method=4)
    return out.getvalue()


def widths_for(purpose: str, width: int) -> list[int]:
    """The widths to make: the ones for this purpose that fit, and the picture's own width."""
    ladder = SLOTS[purpose]
    widths = [w for w in ladder if w <= width]
    if width < ladder[-1] and width not in widths:
        widths.append(width)
    return sorted(set(widths))


def process(data: bytes, purpose: str, max_bytes: int) -> Processed:
    """The private master and the sizes for this purpose. Call it only through a Gate."""
    check(data, max_bytes)
    longest = SLOTS[purpose][-1]
    try:
        with _open(data) as source:
            profile = source.info.get("icc_profile")
            if source.format in ("JPEG", "MPO"):
                # JPEG can be read at a reduced size, which saves most of the memory and time.
                source.draft("RGB", (longest, longest))
            if source.mode not in ("RGB", "RGBA", "L", "LA", "CMYK"):
                image = source.convert("RGBA")
            else:
                image = source
            # Phones record which way up the picture is separately; apply it before dropping it.
            # The picture is shrunk first, so the full-size copy a turn makes is never needed.
            orientation = source.getexif().get(0x0112)
            image.thumbnail((longest, longest), Image.Resampling.LANCZOS)
            image = _upright(image, orientation)
            image = _to_srgb(image, profile)
            # Everything recorded about the file, as opposed to its pixels.
            image.info = {}
            master = Size(image.width, image.height, _webp(image, MASTER_QUALITY))
            variants = []
            for width in widths_for(purpose, image.width):
                if width == image.width:
                    sized = image
                else:
                    height = max(1, round(image.height * width / image.width))
                    sized = image.resize((width, height), Image.Resampling.LANCZOS)
                variants.append(Size(sized.width, sized.height, _webp(sized, VARIANT_QUALITY)))
    except Refused:
        raise
    except Exception:
        # Whatever a hostile file makes the decoder raise, the answer is the same fixed refusal.
        raise Refused from None
    return Processed(master, variants, hashlib.sha256(master.data).hexdigest())
