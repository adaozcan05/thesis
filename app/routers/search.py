from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session
from typing import List

from ..auth import get_current_user, get_db
from ..dependencies import _require_role
from .. import models, schemas

router = APIRouter(tags=["search"])


@router.get("/projects/{project_id}/search", response_model=List[schemas.SearchResultOut])
def search_messages(request: Request, project_id: int, q: str, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_role(project_id, current_user, db, "viewer")
    if not q or len(q.strip()) < 2:
        return []
    term = f"%{q.strip()}%"
    thread_ids = db.query(models.Thread.id).filter(models.Thread.project_id == project_id).subquery()
    channel_ids = db.query(models.Channel.id).filter(models.Channel.thread_id.in_(thread_ids)).subquery()
    results = (
        db.query(models.Message)
        .filter(
            models.Message.channel_id.in_(channel_ids),
            models.Message.content.ilike(term),
        )
        .order_by(models.Message.created_at.desc())
        .limit(50)
        .all()
    )
    return [
        schemas.SearchResultOut(
            id=m.id, channel_id=m.channel_id, role=m.role,
            content=m.content, created_at=m.created_at,
        )
        for m in results
    ]
