"""Run one of your own photos through the image module and look at what comes out.

Nothing is uploaded and no database or storage is used: it only reads your photo, runs the same
code the API runs, and writes the master and each size into a new folder so you can open them.
It then reports whether the location and camera details are gone.

    uv run python scripts/try_photo.py "C:/path/to/photo.jpg" hero
    purposes: hero, event, gallery, board, avatar, sponsor
"""

import sys
from io import BytesIO
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.modules.media import processing  # noqa: E402

MAX_BYTES = 12 * 1024 * 1024


def describe_hidden_data(data: bytes) -> list[str]:
    """What a viewer could still read out of the picture: empty is what we want."""
    found = []
    with Image.open(BytesIO(data)) as image:
        if image.getexif():
            found.append("EXIF (camera, date or place)")
        for key in ("exif", "xmp", "icc_profile", "comment"):
            if image.info.get(key):
                found.append(key)
    return found


def main() -> int:
    if len(sys.argv) != 3 or sys.argv[2] not in processing.SLOTS:
        print(__doc__)
        return 2
    source, purpose = Path(sys.argv[1]), sys.argv[2]
    if source.is_dir():
        print(f"That is a folder, not a photo: {source}")
        print("Give the full path of one picture file, for example C:/Users/you/Pictures/me.jpg")
        return 2
    if not source.is_file():
        print(f"No file found at: {source}")
        print("Check the spelling, and put quotes around the path if it has spaces.")
        return 2
    data = source.read_bytes()
    try:
        original = Image.open(BytesIO(data))
    except Exception:
        print("Refused (not_an_image): this file is not a picture the module can read.")
        return 1
    with original:
        size_kb = len(data) / 1024
        print(f"Your photo: {original.format} {original.width}x{original.height}, {size_kb:.0f} KB")
        carried = sorted(original.info) or "none"
        print(f"  details it carries: {carried}; EXIF entries: {len(original.getexif())}")
    try:
        done = processing.process(data, purpose, MAX_BYTES)
    except processing.Refused as refused:
        print(f"Refused ({refused.reason}): this photo would not be accepted.")
        return 1
    out = source.parent / f"{source.stem}-{purpose}-try"
    out.mkdir(exist_ok=True)
    (out / "master.webp").write_bytes(done.master.data)
    print(f"\nWritten to {out}")
    master = done.master
    print(f"  master.webp  {master.width}x{master.height}  {len(master.data) / 1024:.0f} KB")
    for size in done.variants:
        (out / f"{size.width}.webp").write_bytes(size.data)
        print(
            f"  {size.width}.webp".ljust(15)
            + f"{size.width}x{size.height}  {len(size.data) / 1024:.0f} KB"
        )
    leftovers = describe_hidden_data(done.master.data)
    print(
        "\nHidden data left in the master:",
        leftovers or "none (location, camera and date are gone)",
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
