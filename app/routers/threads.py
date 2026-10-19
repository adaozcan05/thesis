from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import func
from sqlalchemy.orm import Session
from typing import List

from ..auth import get_current_user, get_db
from ..dependencies import _require_role, _get_project_for_thread
from ..access import filter_visible, require_view, require_edit, load_user_grants
from ..services.ai_service import openai_client
from .. import models, schemas

router = APIRouter(tags=["threads"])


def _thread_out(t, owner_email=None):
    return schemas.ThreadOut(
        id=t.id, project_id=t.project_id, title=t.title,
        owner_id=t.owner_id, status=t.status,
        owner_email=owner_email or (t.owner.email if t.owner else None),
        plan_summary=getattr(t, "plan_summary", None),
        next_step=getattr(t, "next_step", None),
        blocker_reason=getattr(t, "blocker_reason", None),
        visibility=t.visibility,
        edit_permission=t.edit_permission,
    )


@router.get("/projects/{project_id}/threads", response_model=List[schemas.ThreadDetailOut])
def list_threads(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    project, membership = _require_role(project_id, current_user, db, "viewer")
    threads = db.query(models.Thread).filter(models.Thread.project_id == project_id).all()
    grants = load_user_grants(db, current_user.id)
    visible = filter_visible(threads, current_user, membership, grants=grants)
    result = []
    for t in visible:
        ch_count = db.query(func.count(models.Channel.id)).filter(models.Channel.thread_id == t.id).scalar()
        owner_email = t.owner.email if t.owner else None
        result.append(schemas.ThreadDetailOut(
            id=t.id, project_id=t.project_id, title=t.title, channel_count=ch_count,
            owner_id=t.owner_id, status=t.status, owner_email=owner_email,
            plan_summary=getattr(t, "plan_summary", None),
            next_step=getattr(t, "next_step", None),
            blocker_reason=getattr(t, "blocker_reason", None),
            visibility=t.visibility,
            edit_permission=t.edit_permission,
        ))
    return result


@router.post("/projects/{project_id}/threads", response_model=schemas.ThreadOut)
def create_thread(request: Request, project_id: int, payload: schemas.ThreadCreate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_role(project_id, current_user, db, "editor")
    t = models.Thread(
        project_id=project_id, title=payload.title, owner_id=current_user.id,
        visibility=payload.visibility or "all",
        edit_permission=payload.edit_permission or "editors",
    )
    db.add(t)
    db.commit()
    db.refresh(t)
    return _thread_out(t)


@router.patch("/threads/{thread_id}", response_model=schemas.ThreadOut)
def update_thread(request: Request, thread_id: int, payload: schemas.ThreadUpdate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread, project, membership = _get_project_for_thread(thread_id, current_user, db, "editor")
    grants = load_user_grants(db, current_user.id)
    require_edit(thread, current_user, membership, grants=grants)
    if payload.title is not None:
        thread.title = payload.title
    if payload.owner_id is not None:
        thread.owner_id = payload.owner_id
    if payload.status is not None:
        if payload.status == "blocked" and not (payload.blocker_reason or getattr(thread, "blocker_reason", None)):
            raise HTTPException(status_code=422, detail="blocker_reason is required when setting status to blocked")
        thread.status = payload.status
        if payload.status != "blocked":
            thread.blocker_reason = None
    if payload.plan_summary is not None:
        thread.plan_summary = payload.plan_summary
    if payload.next_step is not None:
        thread.next_step = payload.next_step
    if payload.blocker_reason is not None:
        thread.blocker_reason = payload.blocker_reason
    if payload.visibility is not None:
        thread.visibility = payload.visibility
    if payload.edit_permission is not None:
        thread.edit_permission = payload.edit_permission
    db.commit()
    db.refresh(thread)
    return _thread_out(thread)


@router.delete("/threads/{thread_id}", status_code=204)
def delete_thread(request: Request, thread_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread, project, membership = _get_project_for_thread(thread_id, current_user, db, "admin")
    db.delete(thread)
    db.commit()


@router.post("/threads/{thread_id}/summarize", response_model=schemas.ThreadSummaryResponse)
def summarize_thread(request: Request, thread_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread, project, membership = _get_project_for_thread(thread_id, current_user, db, "viewer")
    grants = load_user_grants(db, current_user.id)
    require_view(thread, current_user, membership, grants=grants)
    if not openai_client:
        raise HTTPException(status_code=503, detail="AI features are disabled")
    channels = db.query(models.Channel).filter(models.Channel.thread_id == thread_id).all()
    visible_channels = filter_visible(channels, current_user, membership, parent_thread=thread, grants=grants)
    documents = filter_visible(
        db.query(models.Document).filter(models.Document.thread_id == thread_id).all(),
        current_user, membership, parent_thread=thread, grants=grants,
    )
    sticky_notes = filter_visible(
        db.query(models.StickyNote).filter(models.StickyNote.thread_id == thread_id).all(),
        current_user, membership, parent_thread=thread, grants=grants,
    )
    tasks = filter_visible(
        db.query(models.Task).filter(models.Task.thread_id == thread_id).all(),
        current_user, membership, parent_thread=thread, grants=grants,
    )
    context_parts = [f"Thread: {thread.title}"]
    for ch in visible_channels:
        msgs = db.query(models.Message).filter(models.Message.channel_id == ch.id).order_by(models.Message.created_at.desc()).limit(20).all()
        if msgs:
            context_parts.append(f"\nChat '{ch.name}':")
            for m in reversed(msgs):
                context_parts.append(f"  [{m.role}]: {m.content[:200]}")
    for doc in documents:
        context_parts.append(f"\nDocument '{doc.title}': {doc.content[:300]}")
    for note in sticky_notes:
        context_parts.append(f"\nSticky note: {note.content[:200]}")
    for task in tasks:
        status = "done" if task.done else "pending"
        context_parts.append(f"\nTask [{status}]: {task.title}")
    context = "\n".join(context_parts)
    resp = openai_client.chat.completions.create(
        model="gpt-4.1-mini",
        messages=[
            {"role": "system", "content": "Summarize this project thread concisely. Include key points, decisions, and status. Keep it under 200 words."},
            {"role": "user", "content": context},
        ],
        max_tokens=400,
    )
    return schemas.ThreadSummaryResponse(summary=resp.choices[0].message.content)
