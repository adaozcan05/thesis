from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import func
from sqlalchemy.orm import Session
from typing import List

from ..auth import get_current_user, get_db
from ..dependencies import _require_role, _get_project_for_thread
from ..services.ai_service import openai_client
from .. import models, schemas

router = APIRouter(tags=["threads"])


@router.get("/projects/{project_id}/threads", response_model=List[schemas.ThreadDetailOut])
def list_threads(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_role(project_id, current_user, db, "viewer")
    threads = db.query(models.Thread).filter(models.Thread.project_id == project_id).all()
    result = []
    for t in threads:
        ch_count = db.query(func.count(models.Channel.id)).filter(models.Channel.thread_id == t.id).scalar()
        owner_email = t.owner.email if t.owner else None
        result.append(schemas.ThreadDetailOut(
            id=t.id, project_id=t.project_id, title=t.title, channel_count=ch_count,
            owner_id=t.owner_id, status=t.status, owner_email=owner_email,
            plan_summary=getattr(t, "plan_summary", None),
            next_step=getattr(t, "next_step", None),
            blocker_reason=getattr(t, "blocker_reason", None),
        ))
    return result


@router.post("/projects/{project_id}/threads", response_model=schemas.ThreadOut)
def create_thread(request: Request, project_id: int, payload: schemas.ThreadCreate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_role(project_id, current_user, db, "editor")
    t = models.Thread(project_id=project_id, title=payload.title, owner_id=current_user.id)
    db.add(t)
    db.commit()
    db.refresh(t)
    owner_email = t.owner.email if t.owner else None
    return schemas.ThreadOut(
        id=t.id, project_id=t.project_id, title=t.title,
        owner_id=t.owner_id, status=t.status, owner_email=owner_email,
        plan_summary=getattr(t, "plan_summary", None),
        next_step=getattr(t, "next_step", None),
        blocker_reason=getattr(t, "blocker_reason", None),
    )


@router.patch("/threads/{thread_id}", response_model=schemas.ThreadOut)
def update_thread(request: Request, thread_id: int, payload: schemas.ThreadUpdate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread, project, membership = _get_project_for_thread(thread_id, current_user, db, "editor")
    if payload.title is not None:
        thread.title = payload.title
    if payload.owner_id is not None:
        thread.owner_id = payload.owner_id
    if payload.status is not None:
        if payload.status == "blocked" and not (payload.blocker_reason or getattr(thread, "blocker_reason", None)):
            raise HTTPException(status_code=422, detail="blocker_reason is required when setting status to blocked")
        thread.status = payload.status
        if payload.status != "blocked":
            thread.blocker_reason = None  # clear blocker when unblocking
    if payload.plan_summary is not None:
        thread.plan_summary = payload.plan_summary
    if payload.next_step is not None:
        thread.next_step = payload.next_step
    if payload.blocker_reason is not None:
        thread.blocker_reason = payload.blocker_reason
    db.commit()
    db.refresh(thread)
    owner_email = thread.owner.email if thread.owner else None
    return schemas.ThreadOut(
        id=thread.id, project_id=thread.project_id, title=thread.title,
        owner_id=thread.owner_id, status=thread.status, owner_email=owner_email,
        plan_summary=getattr(thread, "plan_summary", None),
        next_step=getattr(thread, "next_step", None),
        blocker_reason=getattr(thread, "blocker_reason", None),
    )


@router.delete("/threads/{thread_id}", status_code=204)
def delete_thread(request: Request, thread_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread, project, membership = _get_project_for_thread(thread_id, current_user, db, "admin")
    db.delete(thread)
    db.commit()


@router.post("/threads/{thread_id}/summarize", response_model=schemas.ThreadSummaryResponse)
def summarize_thread(request: Request, thread_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread, project, membership = _get_project_for_thread(thread_id, current_user, db, "viewer")
    if not openai_client:
        raise HTTPException(status_code=503, detail="AI features are disabled")
    channels = db.query(models.Channel).filter(models.Channel.thread_id == thread_id).all()
    documents = db.query(models.Document).filter(models.Document.thread_id == thread_id).all()
    sticky_notes = db.query(models.StickyNote).filter(models.StickyNote.thread_id == thread_id).all()
    tasks = db.query(models.Task).filter(models.Task.thread_id == thread_id).all()
    context_parts = [f"Thread: {thread.title}"]
    for ch in channels:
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
