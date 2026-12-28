"""One-time check that the private picture bucket works with the real Supabase project.

It uploads a tiny test file to the private bucket, reads it back with the API's own storage code,
checks it is the same, deletes it, and prints pass or fail. It prints no key and no address.

Create the bucket first (Supabase dashboard -> Storage -> New bucket -> name "media-staging",
Public bucket OFF). Then, from backend/, with the project's settings loaded from your env file:

    uv run --env-file .env.uat python scripts/check_storage.py
    uv run --env-file .env.uat python scripts/check_storage.py some-other-bucket

It leaves nothing behind when it passes. A test file whose name starts with "check-" may remain
in the bucket if a step fails; delete it in the dashboard.
"""

import sys
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import Settings  # noqa: E402
from app.storage import StorageUnavailable, SupabaseStorage  # noqa: E402


def main() -> int:
    bucket = sys.argv[1] if len(sys.argv) > 1 else "media-staging"
    settings = Settings()
    if not settings.supabase_url or settings.supabase_secret_key is None:
        print("FAIL: SUPABASE_URL and SUPABASE_SECRET_KEY are not set in the env file you gave.")
        return 2
    storage = SupabaseStorage(
        settings.supabase_url, settings.supabase_secret_key.get_secret_value()
    )
    key = f"{bucket}/check-{uuid.uuid4().hex}.bin"
    payload = b"igbo-union storage check " + uuid.uuid4().bytes

    try:
        storage.upload(key, payload, "application/octet-stream", max_age=60)
    except StorageUnavailable:
        print(f"FAIL at upload: is there a bucket named '{bucket}', and is the key the secret key?")
        return 1
    print("ok   upload")

    code = 0
    try:
        got = storage.download(key)
        if got == payload:
            print("ok   download (private path works, bytes are identical)")
        else:
            print("FAIL download returned different bytes")
            code = 1
    except StorageUnavailable:
        print("FAIL at download: the private read path was refused. Tell Claude: it needs fixing.")
        code = 1

    try:
        storage.delete(key)
        print("ok   delete")
    except StorageUnavailable:
        print("FAIL at delete: remove the 'check-...' file from the bucket in the dashboard.")
        code = 1

    print("PASSED" if code == 0 else "FAILED")
    return code


if __name__ == "__main__":
    raise SystemExit(main())
