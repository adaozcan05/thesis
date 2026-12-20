"""
Access checks for threads, channels, documents, sticky notes and tasks.

visibility:      all, editors, admins, private (creator + admins)
edit_permission: editors, admins, owner_only (creator only)

Admins and the owner can do anything, creators can always see their own items,
ItemAccess grants override the tiers, and a thread's visibility is a ceiling
for everything in it.
"""

from fastapi import HTTPException
from sqlalchemy.orm import Session

from . import models
from .dependencies import ROLE_LEVELS

VISIBILITY_LEVELS = {"all": 0, "editors": 1, "admins": 2, "private": 3}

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
    # A pitch's "creator" is its owner, which can be reassigned
    return item.owner_id if isinstance(item, models.Thread) else item.created_by_id


def load_user_grants(db: Session, user_id: int) -> set[tuple[str, int, str]]:
    """All of a user's grants as a set of (item_type, item_id, permission)."""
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
    """The stricter of the item's and its thread's visibility."""
    if parent_thread is None or isinstance(item, models.Thread):
        return item.visibility
    if VISIBILITY_LEVELS.get(parent_thread.visibility, 0) > VISIBILITY_LEVELS.get(item.visibility, 0):
        return parent_thread.visibility
    return item.visibility


def can_view(
    item,
    user: models.User,
    membership: models.ProjectMember,
    parent_thread=None,
    grants: set | None = None,
) -> bool:
    if _is_privileged(membership):
        return True

    creator_id = _get_creator_id(item)
    if creator_id == user.id:
        return True

    vis = effective_visibility(item, parent_thread)
    user_level = ROLE_LEVELS.get(membership.role, 0)

    if vis == "all" or (vis == "editors" and user_level >= ROLE_LEVELS["editor"]):
        return True
    # "admins"/"private": admins already returned above

    if _has_grant(grants, _get_item_type(item), item.id, "view"):
        return True
    # A grant on the pitch covers everything in it
    return bool(
        parent_thread
        and not isinstance(item, models.Thread)
        and _has_grant(grants, "thread", parent_thread.id, "view")
    )


def can_edit(
    item,
    user: models.User,
    membership: models.ProjectMember,
    parent_thread=None,
    grants: set | None = None,
) -> bool:
    """Needs view access as well as edit permission."""
    if not can_view(item, user, membership, parent_thread, grants):
        return False

    if _is_privileged(membership):
        return True

    edit_perm = item.edit_permission
    if edit_perm == "editors" and ROLE_LEVELS.get(membership.role, 0) >= ROLE_LEVELS["editor"]:
        return True
    if edit_perm == "owner_only" and _get_creator_id(item) == user.id:
        return True
    # "admins": only admins, who already returned above

    return _has_grant(grants, _get_item_type(item), item.id, "edit")


def require_view(item, user, membership, parent_thread=None, grants=None):
    """404, not 403, so a hidden item doesn't give away that it exists."""
    if not can_view(item, user, membership, parent_thread, grants):
        raise HTTPException(status_code=404, detail="Not found")


def require_edit(item, user, membership, parent_thread=None, grants=None):
    require_view(item, user, membership, parent_thread, grants)
    if not can_edit(item, user, membership, parent_thread, grants):
        raise HTTPException(status_code=403, detail="You do not have permission to edit this item")


def filter_visible(items, user, membership, parent_thread=None, grants=None):
    return [item for item in items if can_view(item, user, membership, parent_thread, grants)]


def can_manage_permissions(item, user, membership) -> bool:
    """Who can change visibility/edit_permission: admins and the creator."""
    if _is_privileged(membership):
        return True
    return _get_creator_id(item) == user.id


def filter_ai_visible(items, parent_thread=None):
    """Items with ai_access on, and only if the thread has it on too."""
    result = []
    for item in items:
        if not item.ai_access:
            continue
        if parent_thread and not parent_thread.ai_access:
            continue
        result.append(item)
    return result


def validate_child_visibility(child_visibility: str, parent_thread) -> bool:
    """A child can't be more visible than its thread."""
    thread_level = VISIBILITY_LEVELS.get(parent_thread.visibility, 0)
    child_level = VISIBILITY_LEVELS.get(child_visibility, 0)
    return child_level >= thread_level
