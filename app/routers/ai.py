import json

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..auth import get_current_user, get_db
from ..dependencies import _require_role, limiter
from ..access import filter_visible, filter_ai_visible, load_user_grants
from ..services.ai_service import openai_client, AI_MODEL, ASK_SYSTEM_PROMPT
from .. import models, schemas

router = APIRouter(tags=["ai"])


@router.post("/projects/{project_id}/ask", response_model=schemas.AskResponse)
@limiter.limit("5/minute")
def ask_project(request: Request, project_id: int, payload: schemas.AskRequest, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not openai_client:
        raise HTTPException(
            status_code=503,
            detail="AI feature is disabled. Set OPENAI_API_KEY in .env to enable."
        )

    project, membership = _require_role(project_id, current_user, db, "viewer")
    grants = load_user_grants(db, current_user.id)

    # Only include messages from visible threads/channels
    all_threads = db.query(models.Thread).filter(models.Thread.project_id == project_id).all()
    visible_threads = filter_visible(all_threads, current_user, membership, grants=grants)
    visible_threads = filter_ai_visible(visible_threads)

    visible_channel_ids = []
    for t in visible_threads:
        channels = db.query(models.Channel).filter(models.Channel.thread_id == t.id).all()
        visible_chs = filter_visible(channels, current_user, membership, parent_thread=t, grants=grants)
        visible_chs = filter_ai_visible(visible_chs, parent_thread=t)
        visible_channel_ids.extend(ch.id for ch in visible_chs)

    if not visible_channel_ids:
        return schemas.AskResponse(answer="This project has no messages yet.", citations=[])

    messages = (
        db.query(models.Message)
        .filter(models.Message.channel_id.in_(visible_channel_ids))
        .order_by(models.Message.created_at.asc())
        .limit(200)
        .all()
    )

    if not messages:
        return schemas.AskResponse(answer="This project has no messages yet.", citations=[])

    context = "\n".join(f"[Message {m.id}] {m.content}" for m in messages)

    system_prompt = ASK_SYSTEM_PROMPT + f"\nProject messages:\n{context}"

    try:
        response = openai_client.chat.completions.create(
            model=AI_MODEL,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": payload.question},
            ],
            response_format={"type": "json_object"},
        )
    except Exception:
        raise HTTPException(
            status_code=502,
            detail="AI service is temporarily unavailable. Please try again later."
        )

    result = response.choices[0].message.content
    parsed = json.loads(result)

    return schemas.AskResponse(
        answer=parsed.get("answer", "No answer returned."),
        citations=parsed.get("citations", [])
    )
