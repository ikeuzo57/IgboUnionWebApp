"""Remove pictures that nothing uses, and uploads that never finished.

A picture made by the image module that is attached to nothing is removed 30 days after it was
uploaded, or after it was last released by a record that used it. An upload still pending after an
hour never finished. A person who asks for a picture to be removed is not made to wait: that is
done at once, through the API.

It lists what it would remove and does nothing unless --confirm is given. Only ids are printed.
Run it only with the owner's go-ahead.

    python -m app.media_cleanup              # dry run
    python -m app.media_cleanup --confirm
"""

import argparse
import sys
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

import app.main  # noqa: F401 - loads every table, so "in use" knows every column that points at one
from app.config import Settings
from app.db import create_db_engine, require_tls_outside_local
from app.modules.media import publication, repository, service
from app.storage import SupabaseStorage

UNUSED_FOR = timedelta(days=30)
UNFINISHED_AFTER = timedelta(hours=1)


@dataclass
class Report:
    unfinished: list[uuid.UUID] = field(default_factory=list)
    unused: list[uuid.UUID] = field(default_factory=list)
    # Pictures whose public copies should have been removed already (an interrupted unpublish).
    public_left: list[uuid.UUID] = field(default_factory=list)
    removed: int = 0
    files_left: int = 0
    keys_forgotten: int = 0


def run(
    session: Session,
    storage: SupabaseStorage | None,
    *,
    confirm: bool,
    now: datetime | None = None,
) -> Report:
    """List what is due, and with confirm remove it, one picture at a time."""
    now = now or datetime.now(UTC)
    unfinished = repository.stale_unfinished(session, now - UNFINISHED_AFTER)
    unused = repository.unused_since(session, now - UNUSED_FOR)
    report = Report(
        [a.id for a in unfinished], [a.id for a in unused], publication.still_public(session)
    )
    if not confirm:
        return report
    if storage is None:
        # The rows would go and the files would stay, with nothing pointing at them.
        raise service.StorageUnavailable
    for asset_id in report.public_left:
        if not publication.withdraw(session, storage, None, asset_id):
            report.files_left += 1
    for asset in (*unfinished, *unused):
        try:
            # Checked again under a lock: something may have started using it since the list.
            clean = service.purge(session, storage, None, asset, "cleanup", only_if_unused=True)
        except service.Conflict:
            continue
        if not clean:
            report.files_left += 1
        report.removed += 1
    report.keys_forgotten = repository.forget_old_keys(session, now - UNUSED_FOR)
    session.commit()
    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.media_cleanup",
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("--confirm", action="store_true", help="remove them; without it, list only")
    args = parser.parse_args(argv)
    settings = Settings()
    if settings.database_url is None:
        print("DATABASE_URL is not set.", file=sys.stderr)
        return 2
    # A URL can hold a password, so it is never printed, not even in an error.
    url = settings.database_url.get_secret_value()
    require_tls_outside_local(url, settings.app_env)
    secret = settings.supabase_secret_key
    storage = (
        SupabaseStorage(settings.supabase_url, secret.get_secret_value())
        if settings.supabase_url and secret and secret.get_secret_value()
        else None
    )
    engine = create_db_engine(url)
    try:
        with Session(engine) as session:
            try:
                report = run(session, storage, confirm=args.confirm)
            except service.StorageUnavailable:
                print("Storage is not configured, so nothing was removed.", file=sys.stderr)
                return 2
    finally:
        engine.dispose()
    mode = "Removed" if args.confirm else "Would remove"
    print(f"{mode} {len(report.unfinished)} unfinished upload(s), {len(report.unused)} unused.")
    print(f"Public copies still to take away: {len(report.public_left)}.")
    for asset_id in (*report.unfinished, *report.unused, *report.public_left):
        print(f"  {asset_id}")
    if args.confirm:
        print(f"Files that could not be removed: {report.files_left}.")
        print(f"Old retry keys forgotten: {report.keys_forgotten}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
