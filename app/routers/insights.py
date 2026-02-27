from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..auth import get_current_user, get_db
from ..dependencies import _require_role
from ..services.ai_service import openai_client, extract_insights as _extract_insights
from .. import models, schemas

router = APIRouter(tags=["insights"])


@router.get("/projects/{project_id}/insights", response_model=schemas.InsightsResponse)
def get_insights(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_role(project_id, current_user, db, "viewer")
    all_insights = (
        db.query(models.Insight)
        .filter(models.Insight.project_id == project_id)
        .order_by(models.Insight.created_at.desc())
        .all()
    )
    return schemas.InsightsResponse(
        decisions=[i for i in all_insights if i.type == "decision"],
        open_questions=[i for i in all_insights if i.type == "open_question"],
        key_facts=[i for i in all_insights if i.type == "key_fact"],
        contradictions=[i for i in all_insights if i.type == "contradiction"],
    )


@router.post("/projects/{project_id}/extract", response_model=schemas.InsightsResponse)
def extract_insights_endpoint(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_role(project_id, current_user, db, "editor")
    if not openai_client:
        raise HTTPException(status_code=503, detail="AI feature is disabled.")
    _extract_insights(project_id, db)
    all_insights = (
        db.query(models.Insight)
        .filter(models.Insight.project_id == project_id)
        .order_by(models.Insight.created_at.desc())
        .all()
    )
    return schemas.InsightsResponse(
        decisions=[i for i in all_insights if i.type == "decision"],
        open_questions=[i for i in all_insights if i.type == "open_question"],
        key_facts=[i for i in all_insights if i.type == "key_fact"],
        contradictions=[i for i in all_insights if i.type == "contradiction"],
    )
