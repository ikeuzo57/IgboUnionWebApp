"""Files in Supabase Storage. The secret key lives here, in the API, and nowhere else.

A storage key is "<bucket>/<name>", so one public base address serves every bucket. Nothing from
Supabase's answers, and never the secret key, is logged or passed on.
"""

import json
import logging
import urllib.request
from urllib.error import HTTPError

from fastapi import Request

logger = logging.getLogger(__name__)

TIMEOUT_SECONDS = 20
# A stored picture is never larger than this (the master is a few hundred KB).
MAX_DOWNLOAD_BYTES = 16 * 1024 * 1024


class StorageUnavailable(Exception):  # noqa: N818
    """Storage is not set up, cannot be reached or refused the request."""


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


# A redirect would carry the key to wherever it points, so none is followed, and no proxy named
# in the environment is used.
_opener = urllib.request.build_opener(_NoRedirect, urllib.request.ProxyHandler({}))


class SupabaseStorage:
    def __init__(self, project_url: str, secret_key: str) -> None:
        self._url = project_url.rstrip("/") + "/storage/v1/object/"
        self._headers = {"apikey": secret_key}
        # The older service_role key is a token and Storage reads it from here too. The newer
        # secret keys are not tokens and belong in "apikey" only.
        if secret_key.startswith("eyJ"):
            self._headers["Authorization"] = f"Bearer {secret_key}"

    def upload(self, key: str, data: bytes, content_type: str, max_age: int = 31_536_000) -> None:
        # Names are never reused, so a file can be cached for a long time. Photos of people are
        # cached for less, so a photo that is taken down stops being served within a day.
        headers = {"Content-Type": content_type, "Cache-Control": f"max-age={max_age}"}
        self._send("POST", key, data, headers)

    def delete(self, key: str) -> None:
        bucket, _, name = key.partition("/")
        body = json.dumps({"prefixes": [name]}).encode()
        self._send("DELETE", bucket, body, {"Content-Type": "application/json"})

    def download(self, key: str) -> bytes:
        """A private file, read with the secret key. Nothing larger than MAX_DOWNLOAD_BYTES."""
        return self._send("GET", f"authenticated/{key}", None, {})

    def _send(self, method: str, path: str, data: bytes | None, headers: dict[str, str]) -> bytes:
        # The address is built from the configured https project URL and names made here.
        request = urllib.request.Request(  # noqa: S310
            self._url + path, data=data, method=method, headers={**self._headers, **headers}
        )
        try:
            with _opener.open(request, timeout=TIMEOUT_SECONDS) as response:
                body = response.read(MAX_DOWNLOAD_BYTES + 1) if method == "GET" else b""
            if len(body) > MAX_DOWNLOAD_BYTES:
                raise StorageUnavailable
            return body
        except HTTPError as error:
            logger.warning("Storage %s refused: status %s", method, error.code)
            raise StorageUnavailable from None
        except OSError as error:
            logger.warning("Storage %s failed: %s", method, type(error).__name__)
            raise StorageUnavailable from None


def get_storage(request: Request) -> SupabaseStorage | None:
    return request.app.state.storage
