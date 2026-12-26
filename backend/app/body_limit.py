from fastapi import HTTPException, status
from starlette.types import ASGIApp, Message, Receive, Scope, Send


class BodyLimitMiddleware:
    """Refuses a request once more than `max_bytes` of its body have arrived.

    It counts what arrives, because a request does not have to announce its size.
    """

    def __init__(self, app: ASGIApp, max_bytes: int) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        received = 0

        async def limited_receive() -> Message:
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > self.max_bytes:
                # The app is reading the body here, so FastAPI turns this into a response.
                raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "The request is too large.")
            return message

        await self.app(scope, limited_receive, send)
