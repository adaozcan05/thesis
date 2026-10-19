import logging
from datetime import date

from sqlalchemy.orm import Session

from .. import models

logger = logging.getLogger(__name__)


class ToolExecutionContext:
    """Holds everything needed to execute tools on behalf of a user."""

    def __init__(self, db: Session, user: models.User, thread_id: int, project_id: int):
        self.db = db
        self.user = user
        self.thread_id = thread_id
        self.project_id = project_id


def execute_tool(name: str, arguments: dict, ctx: ToolExecutionContext) -> dict:
    """Execute a single tool call. Returns {success, result, data, action_type}."""
    handlers = {
        "create_task": _create_task,
        "update_task": _update_task,
        "create_project_event": _create_project_event,
        "create_personal_event": _create_personal_event,
        "create_sticky_note": _create_sticky_note,
    }
    handler = handlers.get(name)
    if not handler:
        return {"success": False, "result": f"Unknown tool: {name}", "data": {}, "action_type": "error"}
    try:
        return handler(arguments, ctx)
    except Exception as e:
        logger.warning("Tool execution failed for %s: %s", name, e)
        return {"success": False, "result": f"Error: {str(e)}", "data": {}, "action_type": "error"}


def _create_task(args: dict, ctx: ToolExecutionContext) -> dict:
    due = None
    if args.get("due_date"):
        due = date.fromisoformat(args["due_date"])
    task = models.Task(
        thread_id=ctx.thread_id,
        title=args["title"],
        due_date=due,
        created_by_id=ctx.user.id,
    )
    ctx.db.add(task)
    ctx.db.flush()
    return {
        "success": True,
        "result": f"Created task '{task.title}' (ID: {task.id})" + (f" due {due}" if due else ""),
        "data": {"id": task.id, "title": task.title, "due_date": str(due) if due else None},
        "action_type": "task_created",
    }


def _update_task(args: dict, ctx: ToolExecutionContext) -> dict:
    task = ctx.db.get(models.Task, args["task_id"])
    if not task:
        return {"success": False, "result": f"Task {args['task_id']} not found", "data": {}, "action_type": "error"}
    if task.thread.project_id != ctx.project_id:
        return {"success": False, "result": "Task does not belong to this project", "data": {}, "action_type": "error"}
    changes = []
    if args.get("title"):
        task.title = args["title"]
        changes.append(f"title -> '{args['title']}'")
    if "done" in args and args["done"] is not None:
        task.done = args["done"]
        changes.append("marked done" if args["done"] else "marked not done")
    if args.get("due_date"):
        task.due_date = date.fromisoformat(args["due_date"])
        changes.append(f"due date -> {args['due_date']}")
    ctx.db.flush()
    return {
        "success": True,
        "result": f"Updated task '{task.title}': {', '.join(changes)}",
        "data": {"id": task.id, "title": task.title, "done": task.done},
        "action_type": "task_updated",
    }


def _create_project_event(args: dict, ctx: ToolExecutionContext) -> dict:
    event = models.CalendarEvent(
        project_id=ctx.project_id,
        title=args["title"],
        event_date=date.fromisoformat(args["event_date"]),
        event_type=args.get("event_type", "milestone"),
        start_time=args.get("start_time"),
        end_time=args.get("end_time"),
        description=args.get("description"),
        created_by_id=ctx.user.id,
    )
    ctx.db.add(event)
    ctx.db.flush()
    return {
        "success": True,
        "result": f"Created {event.event_type} '{event.title}' on {event.event_date}",
        "data": {"id": event.id, "title": event.title, "event_date": str(event.event_date), "event_type": event.event_type},
        "action_type": "project_event_created",
    }


def _create_personal_event(args: dict, ctx: ToolExecutionContext) -> dict:
    event = models.PersonalEvent(
        user_id=ctx.user.id,
        title=args["title"],
        event_date=date.fromisoformat(args["event_date"]),
        start_time=args.get("start_time"),
        end_time=args.get("end_time"),
        description=args.get("description"),
    )
    ctx.db.add(event)
    ctx.db.flush()
    return {
        "success": True,
        "result": f"Created personal event '{event.title}' on {event.event_date}",
        "data": {"id": event.id, "title": event.title, "event_date": str(event.event_date)},
        "action_type": "personal_event_created",
    }


def _create_sticky_note(args: dict, ctx: ToolExecutionContext) -> dict:
    note = models.StickyNote(
        thread_id=ctx.thread_id,
        content=args["content"],
        color=args.get("color", "yellow"),
        created_by_id=ctx.user.id,
    )
    ctx.db.add(note)
    ctx.db.flush()
    return {
        "success": True,
        "result": f"Created sticky note (ID: {note.id})",
        "data": {"id": note.id, "content": note.content, "color": note.color},
        "action_type": "sticky_note_created",
    }
