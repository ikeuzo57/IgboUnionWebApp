from collections.abc import Callable, Coroutine
from typing import Any

from fastapi import HTTPException, Request, Response
from fastapi.routing import APIRoute

# Counts bytes, not characters: 5,000 characters of emoji or JSON-escaped text is about 30 kB.
MAX_BODY_BYTES = 40 * 1024


class SizeLimitedRoute(APIRoute):
    """Refuses a body that is too large, or has no declared size, before it is read."""

    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        handler = super().get_route_handler()

        async def limited(request: Request) -> Response:
            declared = request.headers.get("content-length")
            if declared is None or not declared.isdigit() or int(declared) > MAX_BODY_BYTES:
                raise HTTPException(status_code=413, detail="Message too large")
            return await handler(request)

        return limited
