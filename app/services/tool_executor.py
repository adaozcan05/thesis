import logging
from datetime import date

from sqlalchemy.orm import Session

from .. import models
from ..access import can_edit, load_user_grants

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
        "create_sticky_note": _create_sticky_note,
    }
    handler = handlers.get(name)
    if not handler:
        return {"success": False, "result": f"Unknown tool: {name}", "data": {}, "action_type": "error"}
    try:
        return handler(arguments, ctx)
    except Exception as e:
        logger.warning("Tool execution failed for %s", name, exc_info=True)
        return {"success": False, "result": f"Error: {e}", "data": {}, "action_type": "error"}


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
    # The AI acts as the user, so it gets exactly the user's permissions
    membership = ctx.db.query(models.ProjectMember).filter_by(project_id=ctx.project_id, user_id=ctx.user.id).first()
    if not membership or not can_edit(task, ctx.user, membership, parent_thread=task.thread,
                                      grants=load_user_grants(ctx.db, ctx.user.id)):
        return {"success": False, "result": "You don't have permission to edit that task", "data": {}, "action_type": "error"}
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
