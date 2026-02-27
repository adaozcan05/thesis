from fastapi import HTTPException
from slowapi import Limiter
from slowapi.util import get_remote_address
from sqlalchemy.orm import Session

from . import models

limiter = Limiter(key_func=get_remote_address)

ROLE_LEVELS = {"viewer": 1, "editor": 2, "admin": 3, "owner": 4}


def _require_role(
    project_id: int,
    user: models.User,
    db: Session,
    min_role: str = "viewer",
) -> tuple[models.Project, models.ProjectMember]:
    """Verify user has at least `min_role` on this project. Returns (project, membership)."""
    project = db.get(models.Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    membership = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == user.id,
        )
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="Project not found")

    if ROLE_LEVELS.get(membership.role, 0) < ROLE_LEVELS.get(min_role, 0):
        raise HTTPException(status_code=403, detail=f"Requires {min_role} role or higher")

    return project, membership


def _get_project_for_thread(thread_id: int, user: models.User, db: Session, min_role: str = "viewer"):
    """Look up thread, then check project role. Returns (thread, project, membership)."""
    thread = db.get(models.Thread, thread_id)
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    project, membership = _require_role(thread.project_id, user, db, min_role)
    return thread, project, membership


def _get_project_for_channel(channel_id: int, user: models.User, db: Session, min_role: str = "viewer"):
    """Look up channel -> thread -> project role. Returns (channel, project, membership)."""
    channel = db.get(models.Channel, channel_id)
    if not channel:
        raise HTTPException(status_code=404, detail="Channel not found")
    project, membership = _require_role(channel.thread.project_id, user, db, min_role)
    return channel, project, membership
