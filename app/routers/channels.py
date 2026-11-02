from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import func
from sqlalchemy.orm import Session
from typing import List

from ..auth import get_current_user, get_db
from ..dependencies import ROLE_LEVELS, _get_project_for_thread, _get_project_for_channel
from ..access import filter_visible, require_view, require_edit, load_user_grants
from .. import models, schemas

router = APIRouter(tags=["channels"])


@router.get("/threads/{thread_id}/channels", response_model=List[schemas.ChannelDetailOut])
def list_channels(request: Request, thread_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread, project, membership = _get_project_for_thread(thread_id, current_user, db, "viewer")
    grants = load_user_grants(db, current_user.id)
    require_view(thread, current_user, membership, grants=grants)
    channels = db.query(models.Channel).filter(models.Channel.thread_id == thread_id).all()
    visible = filter_visible(channels, current_user, membership, parent_thread=thread, grants=grants)
    result = []
    for ch in visible:
        count = db.query(func.count(models.Message.id)).filter(models.Message.channel_id == ch.id).scalar()
        last_msg = (
            db.query(models.Message.content)
            .filter(models.Message.channel_id == ch.id)
            .order_by(models.Message.created_at.desc())
            .first()
        )
        result.append(schemas.ChannelDetailOut(
            id=ch.id, thread_id=ch.thread_id, name=ch.name, type=ch.type,
            is_private=ch.is_private, visibility=ch.visibility, edit_permission=ch.edit_permission,
            message_count=count,
            last_message=last_msg[0][:100] if last_msg else None,
        ))
    return result


@router.post("/threads/{thread_id}/channels", response_model=schemas.ChannelOut)
def create_channel(request: Request, thread_id: int, payload: schemas.ChannelCreate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread, project, membership = _get_project_for_thread(thread_id, current_user, db, "editor")
    require_view(thread, current_user, membership, grants=load_user_grants(db, current_user.id))
    ch = models.Channel(thread_id=thread_id, name=payload.name, type=payload.type, created_by_id=current_user.id)
    db.add(ch)
    db.commit()
    db.refresh(ch)
    return ch


@router.patch("/channels/{channel_id}", response_model=schemas.ChannelOut)
def rename_channel(request: Request, channel_id: int, payload: schemas.ChannelRename, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    channel, project, membership = _get_project_for_channel(channel_id, current_user, db, "editor")
    thread = db.get(models.Thread, channel.thread_id)
    grants = load_user_grants(db, current_user.id)
    require_edit(channel, current_user, membership, parent_thread=thread, grants=grants)
    channel.name = payload.name
    db.commit()
    db.refresh(channel)
    return channel


@router.delete("/channels/{channel_id}", status_code=204)
def delete_channel(request: Request, channel_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    channel, project, membership = _get_project_for_channel(channel_id, current_user, db, "editor")
    thread = db.get(models.Thread, channel.thread_id)
    grants = load_user_grants(db, current_user.id)
    require_edit(channel, current_user, membership, parent_thread=thread, grants=grants)
    db.delete(channel)
    db.commit()
