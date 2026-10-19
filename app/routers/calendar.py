from datetime import date
from calendar import monthrange

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy.orm import Session

from ..auth import get_current_user, get_db
from ..dependencies import _require_role
from ..access import filter_visible, load_user_grants
from .. import models, schemas

router = APIRouter(tags=["calendar"])


def _sync_assignees(db: Session, event: models.CalendarEvent, assignee_ids: list[int], project_id: int):
    """Replace event assignees. Validates all IDs are project members."""
    # Clear existing
    db.query(models.CalendarEventAssignee).filter(
        models.CalendarEventAssignee.event_id == event.id
    ).delete()
    if not assignee_ids:
        return
    # Validate all are project members
    member_user_ids = {
        uid for (uid,) in db.query(models.ProjectMember.user_id)
        .filter(models.ProjectMember.project_id == project_id).all()
    }
    invalid = set(assignee_ids) - member_user_ids
    if invalid:
        raise HTTPException(status_code=400, detail=f"Users {list(invalid)} are not project members")
    for uid in set(assignee_ids):
        db.add(models.CalendarEventAssignee(event_id=event.id, user_id=uid))


def _build_assignees_out(db: Session, event_id: int, project_id: int) -> list[schemas.EventAssigneeOut]:
    """Build assignee output list for a calendar event."""
    rows = db.query(models.CalendarEventAssignee).filter(
        models.CalendarEventAssignee.event_id == event_id
    ).all()
    out = []
    for a in rows:
        user = db.get(models.User, a.user_id)
        if not user:
            continue
        member = db.query(models.ProjectMember).filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == a.user_id,
        ).first()
        out.append(schemas.EventAssigneeOut(
            user_id=user.id, email=user.email,
            display_name=user.display_name,
            role=member.role if member else "member",
        ))
    return out


def _event_to_out(db: Session, event: models.CalendarEvent) -> schemas.CalendarEventOut:
    """Convert CalendarEvent ORM to CalendarEventOut with assignees."""
    return schemas.CalendarEventOut(
        id=event.id, project_id=event.project_id, title=event.title,
        description=event.description, event_type=event.event_type,
        event_date=event.event_date, start_time=event.start_time,
        end_time=event.end_time, color=event.color,
        created_by_id=event.created_by_id, created_at=event.created_at,
        assignees=_build_assignees_out(db, event.id, event.project_id),
    )


def _parse_month(month_str: str) -> tuple[date, date]:
    """Parse 'YYYY-MM' into (first_day, last_day) of that month."""
    try:
        year, month = month_str.split("-")
        year, month = int(year), int(month)
        first = date(year, month, 1)
        last_day = monthrange(year, month)[1]
        last = date(year, month, last_day)
        return first, last
    except (ValueError, IndexError):
        raise HTTPException(status_code=400, detail="Invalid month format. Use YYYY-MM.")


# ── Combined project calendar ──

@router.get("/projects/{project_id}/calendar", response_model=schemas.CalendarMonthResponse)
def get_project_calendar(
    request: Request,
    project_id: int,
    month: str = Query(..., description="Month in YYYY-MM format"),
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project, membership = _require_role(project_id, current_user, db, "viewer")
    first, last = _parse_month(month)
    grants = load_user_grants(db, current_user.id)

    # 1. Tasks with due_date in this month
    all_threads = db.query(models.Thread).filter(models.Thread.project_id == project_id).all()
    visible_threads = filter_visible(all_threads, current_user, membership, grants=grants)
    thread_map = {t.id: t for t in visible_threads}
    visible_thread_ids = list(thread_map.keys())

    task_items = []
    if visible_thread_ids:
        tasks = (
            db.query(models.Task)
            .filter(
                models.Task.thread_id.in_(visible_thread_ids),
                models.Task.due_date >= first,
                models.Task.due_date <= last,
            )
            .all()
        )
        for t in tasks:
            thread = thread_map.get(t.thread_id)
            task_items.append(schemas.CalendarItem(
                source="task",
                id=t.id,
                title=t.title,
                event_date=t.due_date,
                done=t.done,
                thread_id=t.thread_id,
                thread_title=thread.title if thread else None,
                assignee_email=t.assignee.email if t.assignee else None,
            ))

    # 2. Project calendar events
    project_events_raw = (
        db.query(models.CalendarEvent)
        .filter(
            models.CalendarEvent.project_id == project_id,
            models.CalendarEvent.event_date >= first,
            models.CalendarEvent.event_date <= last,
        )
        .order_by(models.CalendarEvent.event_date)
        .all()
    )
    project_event_items = [
        schemas.CalendarItem(
            source="project_event",
            id=e.id,
            title=e.title,
            event_date=e.event_date,
            event_type=e.event_type,
            start_time=e.start_time,
            end_time=e.end_time,
            color=e.color,
            description=e.description,
            assignees=_build_assignees_out(db, e.id, project_id),
        )
        for e in project_events_raw
    ]

    # 3. Personal events
    personal_events_raw = (
        db.query(models.PersonalEvent)
        .filter(
            models.PersonalEvent.user_id == current_user.id,
            models.PersonalEvent.event_date >= first,
            models.PersonalEvent.event_date <= last,
        )
        .order_by(models.PersonalEvent.event_date)
        .all()
    )
    personal_event_items = [
        schemas.CalendarItem(
            source="personal_event",
            id=e.id,
            title=e.title,
            event_date=e.event_date,
            start_time=e.start_time,
            end_time=e.end_time,
            color=e.color,
            description=e.description,
        )
        for e in personal_events_raw
    ]

    return schemas.CalendarMonthResponse(
        tasks=task_items,
        project_events=project_event_items,
        personal_events=personal_event_items,
    )


# ── Personal events CRUD ──

@router.get("/calendar/personal", response_model=list[schemas.PersonalEventOut])
def list_personal_events(
    request: Request,
    month: str = Query(..., description="Month in YYYY-MM format"),
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    first, last = _parse_month(month)
    return (
        db.query(models.PersonalEvent)
        .filter(
            models.PersonalEvent.user_id == current_user.id,
            models.PersonalEvent.event_date >= first,
            models.PersonalEvent.event_date <= last,
        )
        .order_by(models.PersonalEvent.event_date)
        .all()
    )


@router.post("/calendar/personal", response_model=schemas.PersonalEventOut, status_code=201)
def create_personal_event(
    request: Request,
    payload: schemas.PersonalEventCreate,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    event = models.PersonalEvent(
        user_id=current_user.id,
        title=payload.title,
        description=payload.description,
        event_date=payload.event_date,
        start_time=payload.start_time,
        end_time=payload.end_time,
        color=payload.color,
    )
    db.add(event)
    db.commit()
    db.refresh(event)
    return event


@router.patch("/calendar/personal/{event_id}", response_model=schemas.PersonalEventOut)
def update_personal_event(
    request: Request,
    event_id: int,
    payload: schemas.PersonalEventUpdate,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    event = db.get(models.PersonalEvent, event_id)
    if not event or event.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Event not found")
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(event, field, val)
    db.commit()
    db.refresh(event)
    return event


@router.delete("/calendar/personal/{event_id}", status_code=204)
def delete_personal_event(
    request: Request,
    event_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    event = db.get(models.PersonalEvent, event_id)
    if not event or event.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Event not found")
    db.delete(event)
    db.commit()


# ── Project calendar events CRUD ──

@router.post("/projects/{project_id}/calendar/events", response_model=schemas.CalendarEventOut, status_code=201)
def create_project_event(
    request: Request,
    project_id: int,
    payload: schemas.CalendarEventCreate,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_role(project_id, current_user, db, "editor")
    event = models.CalendarEvent(
        project_id=project_id,
        title=payload.title,
        description=payload.description,
        event_type=payload.event_type,
        event_date=payload.event_date,
        start_time=payload.start_time,
        end_time=payload.end_time,
        color=payload.color,
        created_by_id=current_user.id,
    )
    db.add(event)
    db.commit()
    db.refresh(event)
    if payload.assignee_ids:
        _sync_assignees(db, event, payload.assignee_ids, project_id)
        db.commit()
    return _event_to_out(db, event)


@router.patch("/projects/{project_id}/calendar/events/{event_id}", response_model=schemas.CalendarEventOut)
def update_project_event(
    request: Request,
    project_id: int,
    event_id: int,
    payload: schemas.CalendarEventUpdate,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_role(project_id, current_user, db, "editor")
    event = db.get(models.CalendarEvent, event_id)
    if not event or event.project_id != project_id:
        raise HTTPException(status_code=404, detail="Event not found")
    update_data = payload.model_dump(exclude_unset=True)
    assignee_ids = update_data.pop("assignee_ids", None)
    for field, val in update_data.items():
        setattr(event, field, val)
    if assignee_ids is not None:
        _sync_assignees(db, event, assignee_ids, project_id)
    db.commit()
    db.refresh(event)
    return _event_to_out(db, event)


@router.delete("/projects/{project_id}/calendar/events/{event_id}", status_code=204)
def delete_project_event(
    request: Request,
    project_id: int,
    event_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_role(project_id, current_user, db, "editor")
    event = db.get(models.CalendarEvent, event_id)
    if not event or event.project_id != project_id:
        raise HTTPException(status_code=404, detail="Event not found")
    db.delete(event)
    db.commit()
