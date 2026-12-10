import logging
from contextlib import asynccontextmanager

from alembic.command import upgrade
from alembic.config import Config
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.middleware.sessions import SessionMiddleware

from . import config
from .dependencies import limiter
from .routers import (
    admin,
    attachments,
    auth,
    channels,
    invites,
    items,
    market,
    members,
    messages,
    pitches,
    portfolio,
    privacy,
    projects,
    threads,
    votes,
)

logger = logging.getLogger(__name__)

ROUTERS = (
    auth, projects, threads, channels, messages, attachments, members, invites,
    privacy, pitches, items, admin, market, votes, portfolio,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    upgrade(Config("alembic.ini"), "head")
    yield


def _rate_limit_exceeded_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    return JSONResponse(
        status_code=429,
        content={"detail": "Rate limit exceeded. Please try again later."},
        headers={"Retry-After": "60"},
    )


class SafeErrorMiddleware(BaseHTTPMiddleware):
    """Return a generic 500 for unhandled exceptions so stack traces never reach the client."""
    async def dispatch(self, request, call_next):
        try:
            return await call_next(request)
        except Exception:
            logger.exception("Unhandled error on %s %s", request.method, request.url.path)
            return JSONResponse(
                status_code=500,
                content={"detail": "An internal error occurred."},
            )


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        if config.IS_PRODUCTION:
            response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        return response


app = FastAPI(title="Thesis", lifespan=lifespan)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(SafeErrorMiddleware)
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(
    SessionMiddleware,
    secret_key=config.SESSION_SECRET,
    https_only=config.IS_PRODUCTION,
)

for module in ROUTERS:
    app.include_router(module.router)
