from fastapi import APIRouter, HTTPException, Request

from .. import models, schemas
from ..access import (
    can_manage_permissions,
    load_user_grants,
    require_view,
    validate_child_visibility,
)
from ..auth import CurrentUser, SessionDep
from ..dependencies import _require_role

router = APIRouter(tags=["permissions"])

ITEM_MODELS = {
    "thread": models.Thread,
    "channel": models.Channel,
    "document": models.Document,
    "sticky_note": models.StickyNote,
    "task": models.Task,
}

# URL segment -> ItemAccess.item_type
ITEM_TYPE_DB_NAMES = {
    "threads": "thread",
    "channels": "channel",
    "documents": "document",
    "sticky-notes": "sticky_note",
    "tasks": "task",
}


def _get_item_and_project(item_type_slug: str, item_id: int, current_user, db):
    """Returns (item, item_type, project, membership, parent_thread). Requires editor role in the fund."""
    item_type = ITEM_TYPE_DB_NAMES.get(item_type_slug)
    if not item_type:
        raise HTTPException(status_code=400, detail=f"Invalid item type: {item_type_slug}")

    model_class = ITEM_MODELS[item_type]
    item = db.get(model_class, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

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


@router.patch("/{item_type_slug}/{item_id}/permissions")
def set_item_permissions(
    request: Request,
    item_type_slug: str,
    item_id: int,
    payload: schemas.VisibilityUpdate,
    current_user: CurrentUser,
    db: SessionDep,
):
    item, _, _, membership, parent_thread = _get_item_and_project(
        item_type_slug, item_id, current_user, db,
    )
    if not can_manage_permissions(item, current_user, membership):
        raise HTTPException(status_code=403, detail="You cannot change permissions on this item")

    if parent_thread and not validate_child_visibility(payload.visibility, parent_thread):
        raise HTTPException(
            status_code=422,
            detail=f"Visibility '{payload.visibility}' is less restrictive than the parent thread's visibility '{parent_thread.visibility}'",
        )

    item.visibility = payload.visibility
    if payload.edit_permission is not None:
        item.edit_permission = payload.edit_permission
    db.commit()
    return {
        "detail": "Permissions updated",
        "visibility": item.visibility,
        "edit_permission": item.edit_permission,
    }


@router.get("/{item_type_slug}/{item_id}/access", response_model=list[schemas.ItemAccessOut])
def list_item_access(
    request: Request,
    item_type_slug: str,
    item_id: int,
    current_user: CurrentUser,
    db: SessionDep,
):
    item, item_type, _, membership, parent_thread = _get_item_and_project(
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
            display_name=user.display_name if user else None,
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
    current_user: CurrentUser,
    db: SessionDep,
):
    item, item_type, project, membership, _ = _get_item_and_project(
        item_type_slug, item_id, current_user, db,
    )
    if not can_manage_permissions(item, current_user, membership):
        raise HTTPException(status_code=403, detail="You cannot manage access on this item")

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
        display_name=target_user.display_name,
        permission=grant.permission,
        created_at=grant.created_at,
    )


@router.delete("/{item_type_slug}/{item_id}/access")
def revoke_item_access(
    request: Request,
    item_type_slug: str,
    item_id: int,
    payload: schemas.ItemAccessRevoke,
    current_user: CurrentUser,
    db: SessionDep,
):
    item, item_type, _, membership, _ = _get_item_and_project(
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


@router.patch("/{item_type_slug}/{item_id}/ai-access")
def set_ai_access(
    request: Request,
    item_type_slug: str,
    item_id: int,
    payload: schemas.AiAccessUpdate,
    current_user: CurrentUser,
    db: SessionDep,
):
    item, _, _, membership, _ = _get_item_and_project(
        item_type_slug, item_id, current_user, db,
    )
    if not can_manage_permissions(item, current_user, membership):
        raise HTTPException(status_code=403, detail="You cannot change AI access on this item")

    item.ai_access = payload.ai_access
    db.commit()
    return {"detail": "AI access updated", "ai_access": item.ai_access}
