from fastapi import APIRouter, Depends, Request
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..auth import get_current_user, get_db
from ..dependencies import ROLE_LEVELS, _require_role
from .. import models, schemas

router = APIRouter(tags=["board"])


@router.get("/dashboard/stats", response_model=schemas.DashboardStats)
def get_dashboard_stats(request: Request, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    project_ids = [
        m.project_id for m in
        db.query(models.ProjectMember.project_id)
        .filter(models.ProjectMember.user_id == current_user.id)
        .all()
    ]
    if not project_ids:
        return schemas.DashboardStats()
    total_threads = db.query(func.count(models.Thread.id)).filter(models.Thread.project_id.in_(project_ids)).scalar()
    thread_ids = [t.id for t in db.query(models.Thread.id).filter(models.Thread.project_id.in_(project_ids)).all()]
    total_messages = 0
    total_tasks = 0
    tasks_done = 0
    if thread_ids:
        channel_ids = [c.id for c in db.query(models.Channel.id).filter(models.Channel.thread_id.in_(thread_ids)).all()]
        if channel_ids:
            total_messages = db.query(func.count(models.Message.id)).filter(models.Message.channel_id.in_(channel_ids)).scalar()
        total_tasks = db.query(func.count(models.Task.id)).filter(models.Task.thread_id.in_(thread_ids)).scalar()
        tasks_done = db.query(func.count(models.Task.id)).filter(models.Task.thread_id.in_(thread_ids), models.Task.done == True).scalar()
    return schemas.DashboardStats(
        total_projects=len(project_ids),
        total_threads=total_threads,
        total_messages=total_messages,
        total_tasks=total_tasks,
        tasks_done=tasks_done,
    )


@router.get("/projects/{project_id}/board", response_model=schemas.BoardOut)
def get_board(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    project, membership = _require_role(project_id, current_user, db, "viewer")
    threads = db.query(models.Thread).filter(models.Thread.project_id == project_id).all()
    is_privileged = ROLE_LEVELS.get(membership.role, 0) >= ROLE_LEVELS["admin"]
    result = []
    for t in threads:
        channels = db.query(models.Channel).filter(models.Channel.thread_id == t.id).all()
        chats = []
        for ch in channels:
            if ch.is_private and ch.created_by_id != current_user.id and not is_privileged:
                continue
            count = db.query(func.count(models.Message.id)).filter(models.Message.channel_id == ch.id).scalar()
            last_msg = (
                db.query(models.Message.content)
                .filter(models.Message.channel_id == ch.id)
                .order_by(models.Message.created_at.desc())
                .first()
            )
            chats.append(schemas.ChannelDetailOut(
                id=ch.id, thread_id=ch.thread_id, name=ch.name, type=ch.type,
                is_private=ch.is_private, created_by_id=ch.created_by_id,
                message_count=count,
                last_message=last_msg[0][:100] if last_msg else None,
            ))

        all_documents = db.query(models.Document).filter(models.Document.thread_id == t.id).order_by(models.Document.position).all()
        documents = [d for d in all_documents if not d.is_private or d.created_by_id == current_user.id or is_privileged]

        all_sticky_notes = db.query(models.StickyNote).filter(models.StickyNote.thread_id == t.id).order_by(models.StickyNote.position).all()
        sticky_notes = [n for n in all_sticky_notes if not n.is_private or n.created_by_id == current_user.id or is_privileged]

        all_tasks = db.query(models.Task).filter(models.Task.thread_id == t.id).order_by(models.Task.position).all()
        raw_tasks = [tk for tk in all_tasks if not tk.is_private or tk.created_by_id == current_user.id or is_privileged]
        task_outs = []
        for task in raw_tasks:
            email = task.assignee.email if task.assignee else None
            task_outs.append(schemas.TaskOut(
                **{c.name: getattr(task, c.name) for c in task.__table__.columns},
                assignee_email=email,
            ))
        # Compute last_activity from most recent message in thread's channels
        channel_ids = [ch.id for ch in channels]
        last_msg_time = None
        if channel_ids:
            row = (
                db.query(func.max(models.Message.created_at))
                .filter(models.Message.channel_id.in_(channel_ids))
                .scalar()
            )
            last_msg_time = row

        result.append(schemas.BoardThreadOut(
            id=t.id, title=t.title,
            owner_id=t.owner_id,
            status=t.status,
            owner_email=t.owner.email if t.owner else None,
            plan_summary=getattr(t, "plan_summary", None),
            next_step=getattr(t, "next_step", None),
            blocker_reason=getattr(t, "blocker_reason", None),
            created_at=t.created_at,
            updated_at=t.updated_at,
            last_activity=last_msg_time or t.updated_at,
            chats=chats, documents=documents,
            sticky_notes=sticky_notes, tasks=task_outs,
        ))
    return schemas.BoardOut(threads=result)


@router.get("/projects/{project_id}/canvas")
def get_canvas(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    project, _ = _require_role(project_id, current_user, db, "viewer")
    return {"canvas_data": project.canvas_data}


@router.put("/projects/{project_id}/canvas")
def save_canvas(request: Request, project_id: int, body: schemas.CanvasUpdate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    project, _ = _require_role(project_id, current_user, db, "editor")
    project.canvas_data = body.canvas_data
    db.commit()
    return {"ok": True}
