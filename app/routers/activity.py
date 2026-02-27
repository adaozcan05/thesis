from datetime import datetime

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session
from typing import List

from ..auth import get_current_user, get_db
from ..dependencies import _require_role
from .. import models, schemas

router = APIRouter(tags=["activity"])


@router.get("/projects/{project_id}/activity", response_model=List[schemas.ActivityItem])
def get_activity(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_role(project_id, current_user, db, "viewer")
    thread_ids = db.query(models.Thread.id).filter(models.Thread.project_id == project_id).subquery()
    channel_ids = db.query(models.Channel.id).filter(models.Channel.thread_id.in_(thread_ids)).subquery()
    recent = (
        db.query(models.Message)
        .filter(models.Message.channel_id.in_(channel_ids))
        .order_by(models.Message.created_at.desc())
        .limit(30)
        .all()
    )
    result = []
    for m in recent:
        channel = db.get(models.Channel, m.channel_id)
        thread = db.get(models.Thread, channel.thread_id)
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
    threads = db.query(models.Thread).filter(models.Thread.project_id == project_id).all()

    export_data = {
        "project": {"id": project.id, "name": project.name},
        "exported_at": datetime.utcnow().isoformat(),
        "threads": [],
    }

    for t in threads:
        thread_data = {"id": t.id, "title": t.title, "channels": []}
        channels = db.query(models.Channel).filter(models.Channel.thread_id == t.id).all()
        for ch in channels:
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
