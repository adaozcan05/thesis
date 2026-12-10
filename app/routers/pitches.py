from fastapi import APIRouter, Request
from sqlalchemy import func

from .. import models, schemas
from ..access import filter_visible, load_user_grants
from ..auth import CurrentUser, SessionDep
from ..dependencies import _require_role

router = APIRouter(tags=["pitches"])


def _pitch_out(thread, user, membership, grants, db) -> schemas.PitchOut:
    def visible(items):
        return filter_visible(items, user, membership, parent_thread=thread, grants=grants)

    channels = db.query(models.Channel).filter(models.Channel.thread_id == thread.id).all()
    chats = []
    for ch in visible(channels):
        count = db.query(func.count(models.Message.id)).filter(models.Message.channel_id == ch.id).scalar()
        last_msg = (
            db.query(models.Message.content)
            .filter(models.Message.channel_id == ch.id)
            .order_by(models.Message.created_at.desc())
            .first()
        )
        chats.append(schemas.ChannelDetailOut(
            id=ch.id, thread_id=ch.thread_id, name=ch.name, type=ch.type,
            created_by_id=ch.created_by_id,
            visibility=ch.visibility, edit_permission=ch.edit_permission,
            ai_access=ch.ai_access,
            message_count=count,
            last_message=last_msg[0][:100] if last_msg else None,
        ))

    def children(model):
        return visible(db.query(model).filter(model.thread_id == thread.id).order_by(model.position).all())

    last_message_at = None
    if channels:
        last_message_at = (
            db.query(func.max(models.Message.created_at))
            .filter(models.Message.channel_id.in_([ch.id for ch in channels]))
            .scalar()
        )

    return schemas.PitchOut(
        id=thread.id, title=thread.title,
        owner_id=thread.owner_id,
        owner_email=thread.owner.email if thread.owner else None,
        visibility=thread.visibility,
        edit_permission=thread.edit_permission,
        ai_access=thread.ai_access,
        **thread.pitch_fields(),
        created_at=thread.created_at,
        updated_at=thread.updated_at,
        last_activity=last_message_at or thread.updated_at,
        chats=chats,
        documents=children(models.Document),
        sticky_notes=children(models.StickyNote),
        tasks=children(models.Task),
    )


@router.get("/projects/{project_id}/pitches", response_model=schemas.PitchListOut)
def list_pitches(request: Request, project_id: int, current_user: CurrentUser, db: SessionDep):
    """Every pitch in the fund the user can see, with the chats, documents, notes and tasks they can see."""
    _, membership = _require_role(project_id, current_user, db, "viewer")
    grants = load_user_grants(db, current_user.id)
    threads = db.query(models.Thread).filter(models.Thread.project_id == project_id).all()
    return schemas.PitchListOut(threads=[
        _pitch_out(t, current_user, membership, grants, db)
        for t in filter_visible(threads, current_user, membership, grants=grants)
    ])
