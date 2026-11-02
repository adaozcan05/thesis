"""
Centralized access control for items (threads, channels, documents, sticky_notes, tasks).

Visibility tiers (ordered by restriction):
  all      → all project members
  editors  → editors, admins, owner
  admins   → admins, owner only
  private  → creator + admins only

Edit permission tiers:
  editors    → all editors+ can edit
  admins     → admins only can edit
  owner_only → only the creator can edit

Overrides:
  - Admins/owner always have full access
  - Creator always has view access to own items
  - Explicit ItemAccess grants override tiers
  - Thread visibility is a ceiling for child items
"""

from sqlalchemy.orm import Session
from fastapi import HTTPException
from . import models
from .dependencies import ROLE_LEVELS

VISIBILITY_LEVELS = {"all": 0, "editors": 1, "admins": 2, "private": 3}
EDIT_LEVELS = {"editors": 1, "admins": 2, "owner_only": 3}

ITEM_TYPE_MAP = {
    models.Thread: "thread",
    models.Channel: "channel",
    models.Document: "document",
    models.StickyNote: "sticky_note",
    models.Task: "task",
}


def _is_privileged(membership: models.ProjectMember) -> bool:
    return ROLE_LEVELS.get(membership.role, 0) >= ROLE_LEVELS["admin"]


def _get_item_type(item) -> str:
    return ITEM_TYPE_MAP.get(type(item), "unknown")


def _get_creator_id(item) -> int | None:
    return getattr(item, "created_by_id", None) or getattr(item, "owner_id", None)


def load_user_grants(db: Session, user_id: int) -> set[tuple[str, int, str]]:
    """Batch-load all ItemAccess grants for a user. Returns set of (item_type, item_id, permission)."""
    rows = db.query(
        models.ItemAccess.item_type,
        models.ItemAccess.item_id,
        models.ItemAccess.permission,
    ).filter(models.ItemAccess.user_id == user_id).all()
    return {(r[0], r[1], r[2]) for r in rows}


def _has_grant(grants: set | None, item_type: str, item_id: int, permission: str = "view") -> bool:
    if grants is None:
        return False
    if permission == "view":
        return (item_type, item_id, "view") in grants or (item_type, item_id, "edit") in grants
    return (item_type, item_id, "edit") in grants


def effective_visibility(item, parent_thread=None) -> str:
    """Return the effective visibility, accounting for thread cascade."""
    item_vis = getattr(item, "visibility", "all")
    if parent_thread is None or isinstance(item, models.Thread):
        return item_vis
    thread_vis = getattr(parent_thread, "visibility", "all")
    if VISIBILITY_LEVELS.get(thread_vis, 0) > VISIBILITY_LEVELS.get(item_vis, 0):
        return thread_vis
    return item_vis


def can_view(
    item,
    user: models.User,
    membership: models.ProjectMember,
    parent_thread=None,
    grants: set | None = None,
) -> bool:
    """Check if user can view this item."""
    if _is_privileged(membership):
        return True

    creator_id = _get_creator_id(item)
    if creator_id == user.id:
        return True

    vis = effective_visibility(item, parent_thread)
    user_level = ROLE_LEVELS.get(membership.role, 0)

    if vis == "all":
        return True
    elif vis == "editors":
        if user_level >= ROLE_LEVELS["editor"]:
            return True
    # "admins" and "private" fall through (admin already returned True above)

    # Check explicit grants on this item
    item_type = _get_item_type(item)
    if _has_grant(grants, item_type, item.id, "view"):
        return True

    # Check parent thread grant for child items
    if parent_thread and not isinstance(item, models.Thread):
        if _has_grant(grants, "thread", parent_thread.id, "view"):
            return True

    return False


def can_edit(
    item,
    user: models.User,
    membership: models.ProjectMember,
    parent_thread=None,
    grants: set | None = None,
) -> bool:
    """Check if user can edit this item. Requires view access AND edit permission."""
    if not can_view(item, user, membership, parent_thread, grants):
        return False

    if _is_privileged(membership):
        return True

    edit_perm = getattr(item, "edit_permission", "editors")
    user_level = ROLE_LEVELS.get(membership.role, 0)
    creator_id = _get_creator_id(item)

    if edit_perm == "editors":
        if user_level >= ROLE_LEVELS["editor"]:
            return True
    elif edit_perm == "owner_only":
        if creator_id == user.id:
            return True
    # "admins" → non-admins can't edit (admin already returned True)

    # Check explicit edit grant
    item_type = _get_item_type(item)
    if _has_grant(grants, item_type, item.id, "edit"):
        return True

    return False


def require_view(item, user, membership, parent_thread=None, grants=None):
    """Raise 404 if user cannot view item."""
    if not can_view(item, user, membership, parent_thread, grants):
        raise HTTPException(status_code=404, detail="Not found")


def require_edit(item, user, membership, parent_thread=None, grants=None):
    """Raise 403 if user cannot edit item."""
    require_view(item, user, membership, parent_thread, grants)
    if not can_edit(item, user, membership, parent_thread, grants):
        raise HTTPException(status_code=403, detail="You do not have permission to edit this item")


def filter_visible(items, user, membership, parent_thread=None, grants=None):
    """Filter a list of items to only those the user can view."""
    return [item for item in items if can_view(item, user, membership, parent_thread, grants)]


def can_manage_permissions(item, user, membership) -> bool:
    """Check if user can change an item's visibility/edit_permission."""
    if _is_privileged(membership):
        return True
    return _get_creator_id(item) == user.id


def filter_ai_visible(items, parent_thread=None):
    """Filter items to only those with ai_access=True. Respects thread cascade."""
    result = []
    for item in items:
        if not getattr(item, "ai_access", True):
            continue
        if parent_thread and not getattr(parent_thread, "ai_access", True):
            continue
        result.append(item)
    return result


def validate_child_visibility(child_visibility: str, parent_thread) -> bool:
    """Validate that a child's visibility is not less restrictive than the parent thread."""
    thread_level = VISIBILITY_LEVELS.get(getattr(parent_thread, "visibility", "all"), 0)
    child_level = VISIBILITY_LEVELS.get(child_visibility, 0)
    return child_level >= thread_level
