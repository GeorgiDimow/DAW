import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Request, Response, status
from fastapi.exceptions import RequestValidationError
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app import auth
from app.body_limit import BodyLimitMiddleware
from app.config import get_settings
from app.db import get_session
from app.projects.router import router as projects_router

# The largest valid project is about 14 KB.
MAX_BODY_BYTES = 64 * 1024


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    get_settings()  # fail at startup, not on the first request, if config is wrong
    yield


app = FastAPI(title="DAW API", lifespan=lifespan)
app.add_middleware(BodyLimitMiddleware, max_bytes=MAX_BODY_BYTES)
app.include_router(auth.router)
app.include_router(projects_router)


@app.exception_handler(RequestValidationError)
async def invalid_request(_: Request, error: RequestValidationError) -> Response:
    """Like FastAPI's own answer, but without repeating the input.

    The input can be a password, or something JSON cannot express, which would turn the 422 into
    a 500. json.dumps also escapes broken Unicode in field names, which JSONResponse does not.
    """
    detail = [{key: problem[key] for key in ("type", "loc", "msg")} for problem in error.errors()]
    return Response(
        json.dumps({"detail": detail}),
        status.HTTP_422_UNPROCESSABLE_CONTENT,
        media_type="application/json",
    )


@app.get("/healthz")
async def healthz() -> dict[str, str]:
    """Liveness: the process is up. Deliberately does not touch the database.

    Async, so it answers even while every worker thread is busy with logins.
    """
    return {"status": "ok"}


@app.get("/readyz")
def readyz(session: Session = Depends(get_session)) -> dict[str, str]:
    """Readiness: the database is reachable, so this pod can take traffic."""
    try:
        session.execute(text("SELECT 1"))
    except SQLAlchemyError:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Database unavailable") from None
    return {"status": "ready"}
