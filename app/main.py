from dotenv import load_dotenv

load_dotenv()

import os

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.middleware.sessions import SessionMiddleware
from slowapi.errors import RateLimitExceeded

from .db import Base, engine, SessionLocal
from . import models
from .dependencies import limiter

from .routers import (
    auth, projects, threads, channels, messages,
    attachments, insights, ai, search, activity,
    members, invites, privacy, board, items, admin,
)

# Create tables
Base.metadata.create_all(bind=engine)


def _rate_limit_exceeded_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    retry_after = getattr(exc, "retry_after", 60)
    return JSONResponse(
        status_code=429,
        content={"detail": "Rate limit exceeded. Please try again later."},
        headers={"Retry-After": str(retry_after)},
    )


app = FastAPI(title="Project Brain")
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

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:5174", "http://localhost:5175"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.add_middleware(
    SessionMiddleware,
    secret_key=os.getenv("SESSION_SECRET", "change-me-in-production"),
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


# --- Startup ---
@app.on_event("startup")
def ensure_canvas_column():
    """Add canvas_data column to projects table if it doesn't exist."""
    from sqlalchemy import inspect, text
    inspector = inspect(engine)
    columns = [c['name'] for c in inspector.get_columns('projects')]
    if 'canvas_data' not in columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE projects ADD COLUMN canvas_data JSON"))


@app.on_event("startup")
def backfill_memberships():
    """Create ProjectMember rows for existing projects that don't have them."""
    db = SessionLocal()
    try:
        all_projects = db.query(models.Project).all()
        for p in all_projects:
            if p.owner_id is None:
                continue
            existing = (
                db.query(models.ProjectMember)
                .filter(
                    models.ProjectMember.project_id == p.id,
                    models.ProjectMember.user_id == p.owner_id,
                )
                .first()
            )
            if not existing:
                db.add(models.ProjectMember(project_id=p.id, user_id=p.owner_id, role="owner"))
        db.commit()
    finally:
        db.close()
