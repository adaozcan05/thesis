from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..auth import get_current_user, get_db
from ..dependencies import _require_role, _get_project_for_channel
from .. import models, schemas

router = APIRouter(tags=["privacy"])


@router.patch("/channels/{channel_id}/privacy")
def toggle_channel_privacy(request: Request, channel_id: int, payload: schemas.PrivacyToggleRequest, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    channel, project, membership = _get_project_for_channel(channel_id, current_user, db, "editor")
    if channel.created_by_id != current_user.id and membership.role != "owner":
        raise HTTPException(status_code=403, detail="Only the creator or project owner can change privacy")
    channel.is_private = payload.is_private
    db.commit()
    return {"detail": "Privacy updated", "is_private": channel.is_private}


@router.patch("/documents/{document_id}/privacy")
def toggle_document_privacy(request: Request, document_id: int, payload: schemas.PrivacyToggleRequest, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = db.get(models.Document, document_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    project, membership = _require_role(doc.thread.project_id, current_user, db, "editor")
    if doc.created_by_id != current_user.id and membership.role != "owner":
        raise HTTPException(status_code=403, detail="Only the creator or project owner can change privacy")
    doc.is_private = payload.is_private
    db.commit()
    return {"detail": "Privacy updated", "is_private": doc.is_private}


@router.patch("/sticky-notes/{note_id}/privacy")
def toggle_sticky_note_privacy(request: Request, note_id: int, payload: schemas.PrivacyToggleRequest, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    note = db.get(models.StickyNote, note_id)
    if not note:
        raise HTTPException(status_code=404, detail="Sticky note not found")
    project, membership = _require_role(note.thread.project_id, current_user, db, "editor")
    if note.created_by_id != current_user.id and membership.role != "owner":
        raise HTTPException(status_code=403, detail="Only the creator or project owner can change privacy")
    note.is_private = payload.is_private
    db.commit()
    return {"detail": "Privacy updated", "is_private": note.is_private}


@router.patch("/tasks/{task_id}/privacy")
def toggle_task_privacy(request: Request, task_id: int, payload: schemas.PrivacyToggleRequest, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    task = db.get(models.Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    project, membership = _require_role(task.thread.project_id, current_user, db, "editor")
    if task.created_by_id != current_user.id and membership.role != "owner":
        raise HTTPException(status_code=403, detail="Only the creator or project owner can change privacy")
    task.is_private = payload.is_private
    db.commit()
    return {"detail": "Privacy updated", "is_private": task.is_private}
