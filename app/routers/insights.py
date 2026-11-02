from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..auth import get_current_user, get_db
from ..dependencies import _require_role
from ..access import can_view, load_user_grants
from ..services.ai_service import openai_client, extract_insights as _extract_insights
from .. import models, schemas

router = APIRouter(tags=["insights"])


def _visible_insights(project_id, user, membership, db):
    """Hide insights whose source message is in a channel this user can't see (e.g. extracted before
    extraction was limited to shared channels)."""
    grants = load_user_grants(db, user.id)
    rows = (db.query(models.Insight).filter(models.Insight.project_id == project_id)
            .order_by(models.Insight.created_at.desc()).all())
    out = []
    for i in rows:
        msg = i.source_message
        if msg is not None:
            channel = msg.channel
            if not can_view(channel, user, membership, parent_thread=channel.thread, grants=grants):
                continue
        out.append(i)
    return schemas.InsightsResponse(
        decisions=[i for i in out if i.type == "decision"],
        open_questions=[i for i in out if i.type == "open_question"],
        key_facts=[i for i in out if i.type == "key_fact"],
        contradictions=[i for i in out if i.type == "contradiction"],
    )


@router.get("/projects/{project_id}/insights", response_model=schemas.InsightsResponse)
def get_insights(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    project, membership = _require_role(project_id, current_user, db, "viewer")
    return _visible_insights(project_id, current_user, membership, db)


@router.post("/projects/{project_id}/extract", response_model=schemas.InsightsResponse)
def extract_insights_endpoint(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    project, membership = _require_role(project_id, current_user, db, "editor")
    if not openai_client:
        raise HTTPException(status_code=503, detail="AI feature is disabled.")
    _extract_insights(project_id, db)
    return _visible_insights(project_id, current_user, membership, db)
