from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..auth import get_current_user, get_db
from ..dependencies import ROLE_LEVELS, _require_role, _get_project_for_thread
from ..access import require_view, require_edit, load_user_grants
from .. import models, schemas

router = APIRouter(tags=["items"])


# ==================== STICKY NOTES ====================

@router.post("/threads/{thread_id}/sticky-notes", response_model=schemas.StickyNoteOut)
def create_sticky_note(request: Request, thread_id: int, payload: schemas.StickyNoteCreate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread, project, membership = _get_project_for_thread(thread_id, current_user, db, "editor")
    require_view(thread, current_user, membership, grants=load_user_grants(db, current_user.id))
    note = models.StickyNote(thread_id=thread_id, content=payload.content, color=payload.color, created_by_id=current_user.id)
    db.add(note)
    db.commit()
    db.refresh(note)
    return note


@router.patch("/sticky-notes/{note_id}", response_model=schemas.StickyNoteOut)
def update_sticky_note(request: Request, note_id: int, payload: schemas.StickyNoteUpdate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    note = db.get(models.StickyNote, note_id)
    if not note:
        raise HTTPException(status_code=404, detail="Sticky note not found")
    project, membership = _require_role(note.thread.project_id, current_user, db, "editor")
    grants = load_user_grants(db, current_user.id)
    require_edit(note, current_user, membership, parent_thread=note.thread, grants=grants)
    if payload.content is not None:
        note.content = payload.content
    if payload.color is not None:
        note.color = payload.color
    db.commit()
    db.refresh(note)
    return note


@router.delete("/sticky-notes/{note_id}", status_code=204)
def delete_sticky_note(request: Request, note_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    note = db.get(models.StickyNote, note_id)
    if not note:
        raise HTTPException(status_code=404, detail="Sticky note not found")
    project, membership = _require_role(note.thread.project_id, current_user, db, "editor")
    grants = load_user_grants(db, current_user.id)
    require_edit(note, current_user, membership, parent_thread=note.thread, grants=grants)
    db.delete(note)
    db.commit()


# ==================== TASKS ====================

@router.post("/threads/{thread_id}/tasks", response_model=schemas.TaskOut)
def create_task(request: Request, thread_id: int, payload: schemas.TaskCreate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread, project, membership = _get_project_for_thread(thread_id, current_user, db, "editor")
    require_view(thread, current_user, membership, grants=load_user_grants(db, current_user.id))
    task = models.Task(thread_id=thread_id, title=payload.title, due_date=payload.due_date, assignee_id=payload.assignee_id, created_by_id=current_user.id)
    db.add(task)
    db.commit()
    db.refresh(task)
    email = task.assignee.email if task.assignee else None
    return schemas.TaskOut(**{c.name: getattr(task, c.name) for c in task.__table__.columns}, assignee_email=email)


@router.patch("/tasks/{task_id}", response_model=schemas.TaskOut)
def update_task(request: Request, task_id: int, payload: schemas.TaskUpdate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    task = db.get(models.Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    project, membership = _require_role(task.thread.project_id, current_user, db, "editor")
    grants = load_user_grants(db, current_user.id)
    require_edit(task, current_user, membership, parent_thread=task.thread, grants=grants)
    if payload.title is not None:
        task.title = payload.title
    if payload.done is not None:
        task.done = payload.done
    if payload.due_date is not None:
        task.due_date = payload.due_date
    if payload.assignee_id is not None:
        task.assignee_id = payload.assignee_id
    db.commit()
    db.refresh(task)
    email = task.assignee.email if task.assignee else None
    return schemas.TaskOut(**{c.name: getattr(task, c.name) for c in task.__table__.columns}, assignee_email=email)


@router.delete("/tasks/{task_id}", status_code=204)
def delete_task(request: Request, task_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    task = db.get(models.Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    project, membership = _require_role(task.thread.project_id, current_user, db, "editor")
    grants = load_user_grants(db, current_user.id)
    require_edit(task, current_user, membership, parent_thread=task.thread, grants=grants)
    db.delete(task)
    db.commit()


# ==================== DOCUMENTS ====================

@router.post("/threads/{thread_id}/documents", response_model=schemas.DocumentOut)
def create_document(request: Request, thread_id: int, payload: schemas.DocumentCreate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread, project, membership = _get_project_for_thread(thread_id, current_user, db, "editor")
    require_view(thread, current_user, membership, grants=load_user_grants(db, current_user.id))
    doc = models.Document(thread_id=thread_id, title=payload.title, created_by_id=current_user.id)
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return doc


@router.get("/documents/{document_id}", response_model=schemas.DocumentOut)
def get_document(request: Request, document_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = db.get(models.Document, document_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    project, membership = _require_role(doc.thread.project_id, current_user, db, "viewer")
    grants = load_user_grants(db, current_user.id)
    require_view(doc, current_user, membership, parent_thread=doc.thread, grants=grants)
    return doc


@router.patch("/documents/{document_id}", response_model=schemas.DocumentOut)
def update_document(request: Request, document_id: int, payload: schemas.DocumentUpdate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = db.get(models.Document, document_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    project, membership = _require_role(doc.thread.project_id, current_user, db, "editor")
    grants = load_user_grants(db, current_user.id)
    require_edit(doc, current_user, membership, parent_thread=doc.thread, grants=grants)
    if payload.title is not None:
        doc.title = payload.title
    if payload.content is not None:
        doc.content = payload.content
    doc.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(doc)
    return doc


@router.delete("/documents/{document_id}", status_code=204)
def delete_document(request: Request, document_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = db.get(models.Document, document_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    project, membership = _require_role(doc.thread.project_id, current_user, db, "editor")
    grants = load_user_grants(db, current_user.id)
    require_edit(doc, current_user, membership, parent_thread=doc.thread, grants=grants)
    db.delete(doc)
    db.commit()
