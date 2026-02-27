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
        result.append(schemas.ThreadDetailOut(
            id=t.id, project_id=t.project_id, title=t.title, channel_count=ch_count,
        ))
    return result


@router.post("/projects/{project_id}/threads", response_model=schemas.ThreadOut)
def create_thread(request: Request, project_id: int, payload: schemas.ThreadCreate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_role(project_id, current_user, db, "editor")
    t = models.Thread(project_id=project_id, title=payload.title)
    db.add(t)
    db.commit()
    db.refresh(t)
    return t


@router.patch("/threads/{thread_id}", response_model=schemas.ThreadOut)
def rename_thread(request: Request, thread_id: int, payload: schemas.ThreadRename, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread, project, membership = _get_project_for_thread(thread_id, current_user, db, "editor")
    thread.title = payload.title
    db.commit()
    db.refresh(thread)
    return thread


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
