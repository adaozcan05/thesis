from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session
from typing import List

from ..auth import get_current_user, get_db
from ..dependencies import _require_role, _get_project_for_channel, _get_project_for_thread
from ..access import (
    can_manage_permissions, validate_child_visibility,
    load_user_grants, require_view,
)
from .. import models, schemas

router = APIRouter(tags=["permissions"])

# --- Mapping item_type string to model class ---
ITEM_MODELS = {
    "thread": models.Thread,
    "channel": models.Channel,
    "document": models.Document,
    "sticky_note": models.StickyNote,
    "task": models.Task,
}

ITEM_TYPE_DB_NAMES = {
    "threads": "thread",
    "channels": "channel",
    "documents": "document",
    "sticky-notes": "sticky_note",
    "tasks": "task",
}


def _get_item_and_project(item_type_slug: str, item_id: int, current_user, db):
    """Load item, resolve project membership, and return (item, item_type, project, membership, parent_thread)."""
    item_type = ITEM_TYPE_DB_NAMES.get(item_type_slug)
    if not item_type:
        raise HTTPException(status_code=400, detail=f"Invalid item type: {item_type_slug}")

    model_class = ITEM_MODELS[item_type]
    item = db.get(model_class, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

    # Resolve project_id and parent thread
    parent_thread = None
    if item_type == "thread":
        project_id = item.project_id
    elif item_type == "channel":
        parent_thread = db.get(models.Thread, item.thread_id)
        project_id = parent_thread.project_id
    else:
        parent_thread = item.thread
        project_id = parent_thread.project_id

    project, membership = _require_role(project_id, current_user, db, "editor")
    return item, item_type, project, membership, parent_thread


# --- Set visibility + edit_permission ---

@router.patch("/{item_type_slug}/{item_id}/permissions")
def set_item_permissions(
    request: Request,
    item_type_slug: str,
    item_id: int,
    payload: schemas.VisibilityUpdate,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item, item_type, project, membership, parent_thread = _get_item_and_project(
        item_type_slug, item_id, current_user, db,
    )
    if not can_manage_permissions(item, current_user, membership):
        raise HTTPException(status_code=403, detail="You cannot change permissions on this item")

    # Validate child visibility against parent thread
    if parent_thread and not validate_child_visibility(payload.visibility, parent_thread):
        raise HTTPException(
            status_code=422,
            detail=f"Visibility '{payload.visibility}' is less restrictive than the parent thread's visibility '{parent_thread.visibility}'",
        )

    item.visibility = payload.visibility
    if payload.edit_permission is not None:
        item.edit_permission = payload.edit_permission

    # Also update is_private for backward compat
    if hasattr(item, "is_private"):
        item.is_private = payload.visibility == "private"

    db.commit()
    return {
        "detail": "Permissions updated",
        "visibility": item.visibility,
        "edit_permission": item.edit_permission,
    }


# --- Per-item access grants ---

@router.get("/{item_type_slug}/{item_id}/access", response_model=List[schemas.ItemAccessOut])
def list_item_access(
    request: Request,
    item_type_slug: str,
    item_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item, item_type, project, membership, parent_thread = _get_item_and_project(
        item_type_slug, item_id, current_user, db,
    )
    grants = load_user_grants(db, current_user.id)
    require_view(item, current_user, membership, parent_thread=parent_thread, grants=grants)

    rows = (
        db.query(models.ItemAccess)
        .filter(models.ItemAccess.item_type == item_type, models.ItemAccess.item_id == item_id)
        .all()
    )
    result = []
    for r in rows:
        user = db.get(models.User, r.user_id)
        result.append(schemas.ItemAccessOut(
            id=r.id,
            user_id=r.user_id,
            email=user.email if user else None,
            display_name=getattr(user, "display_name", None) if user else None,
            permission=r.permission,
            created_at=r.created_at,
        ))
    return result


@router.post("/{item_type_slug}/{item_id}/access", response_model=schemas.ItemAccessOut)
def grant_item_access(
    request: Request,
    item_type_slug: str,
    item_id: int,
    payload: schemas.ItemAccessGrant,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item, item_type, project, membership, parent_thread = _get_item_and_project(
        item_type_slug, item_id, current_user, db,
    )
    if not can_manage_permissions(item, current_user, membership):
        raise HTTPException(status_code=403, detail="You cannot manage access on this item")

    # Check target user exists and is a project member
    target_user = db.get(models.User, payload.user_id)
    if not target_user:
        raise HTTPException(status_code=404, detail="User not found")
    target_membership = (
        db.query(models.ProjectMember)
        .filter(models.ProjectMember.project_id == project.id, models.ProjectMember.user_id == payload.user_id)
        .first()
    )
    if not target_membership:
        raise HTTPException(status_code=400, detail="User is not a member of this project")

    # Upsert
    existing = (
        db.query(models.ItemAccess)
        .filter(
            models.ItemAccess.item_type == item_type,
            models.ItemAccess.item_id == item_id,
            models.ItemAccess.user_id == payload.user_id,
        )
        .first()
    )
    if existing:
        existing.permission = payload.permission
        db.commit()
        db.refresh(existing)
        grant = existing
    else:
        grant = models.ItemAccess(
            item_type=item_type,
            item_id=item_id,
            user_id=payload.user_id,
            permission=payload.permission,
            granted_by=current_user.id,
        )
        db.add(grant)
        db.commit()
        db.refresh(grant)

    return schemas.ItemAccessOut(
        id=grant.id,
        user_id=grant.user_id,
        email=target_user.email,
        display_name=getattr(target_user, "display_name", None),
        permission=grant.permission,
        created_at=grant.created_at,
    )


@router.delete("/{item_type_slug}/{item_id}/access")
def revoke_item_access(
    request: Request,
    item_type_slug: str,
    item_id: int,
    payload: schemas.ItemAccessRevoke,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item, item_type, project, membership, parent_thread = _get_item_and_project(
        item_type_slug, item_id, current_user, db,
    )
    if not can_manage_permissions(item, current_user, membership):
        raise HTTPException(status_code=403, detail="You cannot manage access on this item")

    existing = (
        db.query(models.ItemAccess)
        .filter(
            models.ItemAccess.item_type == item_type,
            models.ItemAccess.item_id == item_id,
            models.ItemAccess.user_id == payload.user_id,
        )
        .first()
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Access grant not found")

    db.delete(existing)
    db.commit()
    return {"detail": "Access revoked"}


# --- AI access toggle ---

@router.patch("/{item_type_slug}/{item_id}/ai-access")
def set_ai_access(
    request: Request,
    item_type_slug: str,
    item_id: int,
    payload: schemas.AiAccessUpdate,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item, item_type, project, membership, parent_thread = _get_item_and_project(
        item_type_slug, item_id, current_user, db,
    )
    if not can_manage_permissions(item, current_user, membership):
        raise HTTPException(status_code=403, detail="You cannot change AI access on this item")

    item.ai_access = payload.ai_access
    db.commit()
    return {"detail": "AI access updated", "ai_access": item.ai_access}
