from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session
from typing import List

from ..auth import get_current_user, get_db
from ..dependencies import _require_role
from ..access import filter_visible, load_user_grants
from .. import models, schemas

router = APIRouter(tags=["search"])


@router.get("/projects/{project_id}/search", response_model=List[schemas.SearchResultOut])
def search_messages(request: Request, project_id: int, q: str, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    project, membership = _require_role(project_id, current_user, db, "viewer")
    if not q or len(q.strip()) < 2:
        return []

    grants = load_user_grants(db, current_user.id)

    # Filter threads by visibility
    all_threads = db.query(models.Thread).filter(models.Thread.project_id == project_id).all()
    visible_threads = filter_visible(all_threads, current_user, membership, grants=grants)
    if not visible_threads:
        return []

    # Filter channels by visibility within visible threads
    visible_channel_ids = []
    for t in visible_threads:
        channels = db.query(models.Channel).filter(models.Channel.thread_id == t.id).all()
        visible_chs = filter_visible(channels, current_user, membership, parent_thread=t, grants=grants)
        visible_channel_ids.extend(ch.id for ch in visible_chs)

    if not visible_channel_ids:
        return []

    term = f"%{q.strip()}%"
    results = (
        db.query(models.Message)
        .filter(
            models.Message.channel_id.in_(visible_channel_ids),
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
