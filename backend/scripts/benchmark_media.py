"""How long the image module takes, and how much memory, on a photo as large as it accepts.

Run it inside a container limited to the planned server's size (1 CPU, 2 GB) to see what that
server would do. It makes its own test photo (no real photos are used) and prints a short table.

    docker build -t igbo-media-bench backend
    docker run --rm --cpus=1 --memory=2g --memory-swap=2g \\
        -v "$PWD/backend/app:/srv/app:ro" -v "$PWD/backend/scripts:/srv/scripts:ro" \\
        igbo-media-bench python scripts/benchmark_media.py
"""

import os
import resource
import sys
import threading
import time
from io import BytesIO
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.modules.media import processing  # noqa: E402

MAX_BYTES = 12 * 1024 * 1024


def make_photo(width: int, height: int, detail: int) -> bytes:
    """A photo-like picture: random texture, smoothed, so it compresses like a real photo."""
    small = Image.frombytes(
        "RGB",
        (width // detail, height // detail),
        os.urandom(width // detail * height // detail * 3),
    )
    big = small.resize((width, height), Image.Resampling.BICUBIC)
    out = BytesIO()
    big.save(out, format="JPEG", quality=88)
    return out.getvalue()


def peak_mb() -> float:
    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024


def cgroup_peak_mb() -> str:
    for path in ("/sys/fs/cgroup/memory.peak", "/sys/fs/cgroup/memory/memory.max_usage_in_bytes"):
        try:
            return f"{int(Path(path).read_text()) / 1024 / 1024:.0f} MB"
        except OSError, ValueError:
            continue
    return "n/a"


def timed(data: bytes, purpose: str) -> tuple[float, float]:
    wall, cpu = time.perf_counter(), time.process_time()
    processing.process(data, purpose, MAX_BYTES)
    return time.perf_counter() - wall, time.process_time() - cpu


def main() -> None:
    cpus = len(os.sched_getaffinity(0)) if hasattr(os, "sched_getaffinity") else os.cpu_count()
    print(f"CPUs visible: {cpus}")
    cases = {
        "typical phone photo, 4000x3000 (12 MP)": make_photo(4000, 3000, 4),
        "largest accepted, 6000x4000 (24 MP)": make_photo(6000, 4000, 6),
    }
    for name, data in cases.items():
        print(f"\n{name}: {len(data) / 1024 / 1024:.1f} MiB")
        for purpose in ("hero", "gallery", "event", "avatar"):
            wall, cpu = timed(data, purpose)
            print(f"  {purpose:8} {wall:6.2f} s wall  {cpu:6.2f} s cpu", end="")
            print(f"  peak memory so far {peak_mb():5.0f} MB")
    data = cases["largest accepted, 6000x4000 (24 MP)"]
    print("\nTwo of the largest photos at the same time (threads), then one after the other:")
    start = time.perf_counter()
    threads = [threading.Thread(target=timed, args=(data, "hero")) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    together = time.perf_counter() - start
    start = time.perf_counter()
    for _ in range(2):
        timed(data, "hero")
    one_by_one = time.perf_counter() - start
    print(f"  together {together:.2f} s, one by one {one_by_one:.2f} s")
    print(f"\nPeak memory of the process: {peak_mb():.0f} MB")
    print(f"Peak memory of the whole container: {cgroup_peak_mb()}")


if __name__ == "__main__":
    main()
