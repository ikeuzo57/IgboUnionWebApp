from collections.abc import Callable, Coroutine
from typing import Any

from fastapi import HTTPException, Request, Response
from fastapi.routing import APIRoute

# Counts bytes, not characters: 5,000 characters of emoji or JSON-escaped text is about 30 kB.
MAX_BODY_BYTES = 40 * 1024


def size_limited(max_bytes: int) -> type[APIRoute]:
    """A route class like SizeLimitedRoute with its own limit."""
    return type("SizeLimited", (SizeLimitedRoute,), {"max_bytes": max_bytes})


class SizeLimitedRoute(APIRoute):
    """Refuses a body that is too large, or has no declared size, before it is read."""

    max_bytes = MAX_BODY_BYTES

    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        handler = super().get_route_handler()

        max_bytes = self.max_bytes

        async def limited(request: Request) -> Response:
            declared = request.headers.get("content-length")
            if declared is None or not declared.isdigit() or int(declared) > max_bytes:
                raise HTTPException(status_code=413, detail="Message too large")
            return await handler(request)

        return limited
