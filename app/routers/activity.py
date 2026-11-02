from datetime import datetime

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session
from typing import List

from ..auth import get_current_user, get_db
from ..dependencies import _require_role
from ..access import filter_visible, load_user_grants
from .. import models, schemas

router = APIRouter(tags=["activity"])


@router.get("/projects/{project_id}/activity", response_model=List[schemas.ActivityItem])
def get_activity(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    project, membership = _require_role(project_id, current_user, db, "viewer")
    grants = load_user_grants(db, current_user.id)

    # Get visible threads
    all_threads = db.query(models.Thread).filter(models.Thread.project_id == project_id).all()
    visible_threads = filter_visible(all_threads, current_user, membership, grants=grants)
    thread_map = {t.id: t for t in visible_threads}

    if not thread_map:
        return []

    # Get visible channels within visible threads
    visible_channel_ids = []
    channel_map = {}
    for t in visible_threads:
        channels = db.query(models.Channel).filter(models.Channel.thread_id == t.id).all()
        visible_chs = filter_visible(channels, current_user, membership, parent_thread=t, grants=grants)
        for ch in visible_chs:
            visible_channel_ids.append(ch.id)
            channel_map[ch.id] = ch

    if not visible_channel_ids:
        return []

    recent = (
        db.query(models.Message)
        .filter(models.Message.channel_id.in_(visible_channel_ids))
        .order_by(models.Message.created_at.desc())
        .limit(30)
        .all()
    )
    result = []
    for m in recent:
        channel = channel_map.get(m.channel_id)
        if not channel:
            continue
        thread = thread_map.get(channel.thread_id)
        if not thread:
            continue
        result.append(schemas.ActivityItem(
            id=m.id,
            channel_id=m.channel_id,
            channel_name=channel.name,
            thread_title=thread.title,
            role=m.role,
            content=m.content[:200],
            created_at=m.created_at,
        ))
    return result


@router.get("/projects/{project_id}/export")
def export_project(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    project, membership = _require_role(project_id, current_user, db, "viewer")
    grants = load_user_grants(db, current_user.id)

    all_threads = db.query(models.Thread).filter(models.Thread.project_id == project_id).all()
    visible_threads = filter_visible(all_threads, current_user, membership, grants=grants)

    export_data = {
        "project": {"id": project.id, "name": project.name},
        "exported_at": datetime.utcnow().isoformat(),
        "threads": [],
    }

    for t in visible_threads:
        thread_data = {"id": t.id, "title": t.title, "channels": []}
        all_channels = db.query(models.Channel).filter(models.Channel.thread_id == t.id).all()
        visible_channels = filter_visible(all_channels, current_user, membership, parent_thread=t, grants=grants)
        for ch in visible_channels:
            messages = (
                db.query(models.Message)
                .filter(models.Message.channel_id == ch.id)
                .order_by(models.Message.created_at.asc())
                .all()
            )
            channel_data = {
                "id": ch.id,
                "name": ch.name,
                "type": ch.type,
                "messages": [
                    {
                        "id": m.id,
                        "role": m.role,
                        "content": m.content,
                        "created_at": m.created_at.isoformat(),
                    }
                    for m in messages
                ],
            }
            thread_data["channels"].append(channel_data)
        export_data["threads"].append(thread_data)

    insights = db.query(models.Insight).filter(models.Insight.project_id == project_id).all()
    export_data["insights"] = [
        {"type": i.type, "content": i.content, "created_at": i.created_at.isoformat()}
        for i in insights
    ]

    return JSONResponse(
        content=export_data,
        headers={"Content-Disposition": f'attachment; filename="project-{project.id}-export.json"'},
    )
