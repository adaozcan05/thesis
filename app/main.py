from dotenv import load_dotenv

load_dotenv()

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.middleware.sessions import SessionMiddleware
from slowapi.errors import RateLimitExceeded

from . import config
from .dependencies import limiter

from .routers import (
    auth, projects, threads, channels, messages,
    attachments, insights, ai, search, activity,
    members, invites, privacy, board, items, admin,
    briefing, feed, market, votes, portfolio,
)


def _rate_limit_exceeded_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    retry_after = getattr(exc, "retry_after", 60)
    return JSONResponse(
        status_code=429,
        content={"detail": "Rate limit exceeded. Please try again later."},
        headers={"Retry-After": str(retry_after)},
    )


app = FastAPI(title="Thesis")
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)


from starlette.middleware.base import BaseHTTPMiddleware


class SafeErrorMiddleware(BaseHTTPMiddleware):
    """Catch unhandled exceptions to prevent stack trace leaks in responses."""
    async def dispatch(self, request, call_next):
        try:
            return await call_next(request)
        except Exception:
            return JSONResponse(
                status_code=500,
                content={"detail": "An internal error occurred."},
            )


app.add_middleware(SafeErrorMiddleware)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Baseline browser security headers (REQUIREMENTS.md §4)."""
    async def dispatch(self, request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        if config.IS_PRODUCTION:
            response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        return response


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

# --- Include routers ---
app.include_router(auth.router)
app.include_router(projects.router)
app.include_router(threads.router)
app.include_router(channels.router)
app.include_router(messages.router)
app.include_router(attachments.router)
app.include_router(insights.router)
app.include_router(ai.router)
app.include_router(search.router)
app.include_router(activity.router)
app.include_router(members.router)
app.include_router(invites.router)
app.include_router(privacy.router)
app.include_router(board.router)
app.include_router(items.router)
app.include_router(admin.router)
app.include_router(briefing.router)
app.include_router(feed.router)
app.include_router(market.router)
app.include_router(votes.router)
app.include_router(portfolio.router)


# --- Startup ---
@app.on_event("startup")
def run_migrations():
    """Run Alembic migrations on startup."""
    from alembic.config import Config
    from alembic import command
    alembic_cfg = Config("alembic.ini")
    command.upgrade(alembic_cfg, "head")
