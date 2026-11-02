from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..auth import get_current_user, get_db
from ..dependencies import _require_role
from ..access import load_user_grants
from ..services.ai_service import openai_client, generate_briefing, generate_daily_summary
from .. import models, schemas

router = APIRouter(tags=["briefing"])


@router.post("/projects/{project_id}/briefing", response_model=schemas.BriefingResponse)
def get_briefing(
    request: Request,
    project_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not openai_client:
        raise HTTPException(status_code=503, detail="AI features are disabled")
    project, membership = _require_role(project_id, current_user, db, "viewer")
    grants = load_user_grants(db, current_user.id)
    result = generate_briefing(project_id, db, user=current_user, membership=membership, grants=grants)
    sections = [
        schemas.BriefingSection(title=s["title"], items=s.get("items", []))
        for s in result.get("sections", [])
    ]
    return schemas.BriefingResponse(
        generated_at=datetime.utcnow(),
        sections=sections,
        raw_markdown=result.get("raw_markdown", ""),
    )


@router.post("/projects/{project_id}/daily-summary", response_model=schemas.DailySummaryResponse)
def get_daily_summary(
    request: Request,
    project_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not openai_client:
        raise HTTPException(status_code=503, detail="AI features are disabled")
    project, membership = _require_role(project_id, current_user, db, "viewer")
    grants = load_user_grants(db, current_user.id)
    result = generate_daily_summary(project_id, db, user=current_user, membership=membership, grants=grants)
    return schemas.DailySummaryResponse(
        generated_at=datetime.utcnow(),
        summary_markdown=result.get("summary_markdown", ""),
    )
