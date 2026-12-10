import os
import sys
from datetime import date

from sqlalchemy.orm import Session

from .. import models
from ..access import filter_ai_visible, filter_visible

_openai_key = os.getenv("OPENAI_API_KEY")
if not _openai_key:
    print("ERROR: OPENAI_API_KEY environment variable is required.")
    print("Set it in .env (use a placeholder to start without AI features).")
    sys.exit(1)

openai_client = None
if _openai_key != "your-api-key-here":
    from openai import OpenAI
    openai_client = OpenAI(api_key=_openai_key)
else:
    print("INFO: OPENAI_API_KEY is a placeholder. AI features are disabled.")

AI_MODEL = "gpt-4o-mini"
MAX_CONTEXT_CHARS = 60_000  # roughly 15k tokens
MAX_CHAT_HISTORY = 100
MAX_SHARED_MESSAGES_PER_CHANNEL = 30

# Tools the chat assistant can call (OpenAI function calling); tool_executor.py runs them
AI_TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "create_task",
            "description": "Create a new task in the current thread. Use when the user asks to add a task, to-do, or action item.",
            "parameters": {
                "type": "object",
                "properties": {
                    "title": {"type": "string", "description": "The task title"},
                    "due_date": {"type": "string", "description": "Due date in YYYY-MM-DD format"},
                },
                "required": ["title"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "update_task",
            "description": "Update an existing task. Can mark done/undone, change title or due date. Use task IDs from the project context.",
            "parameters": {
                "type": "object",
                "properties": {
                    "task_id": {"type": "integer", "description": "The ID of the task to update"},
                    "title": {"type": "string", "description": "New title"},
                    "done": {"type": "boolean", "description": "Mark as done (true) or not done (false)"},
                    "due_date": {"type": "string", "description": "New due date in YYYY-MM-DD format"},
                },
                "required": ["task_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_sticky_note",
            "description": "Create a sticky note in the current thread.",
            "parameters": {
                "type": "object",
                "properties": {
                    "content": {"type": "string", "description": "The note content"},
                    "color": {"type": "string", "enum": ["yellow", "pink", "blue", "green", "purple"]},
                },
                "required": ["content"],
            },
        },
    },
]

CHAT_SYSTEM_PROMPT = (
    "You are a helpful project assistant embedded in a collaborative workspace. "
    "You have access to shared context from ALL threads and channels in this project, "
    "including documents, sticky notes, tasks and chat messages.\n\n"
    "Guidelines:\n"
    "- Be concise and actionable in your responses.\n"
    "- When referencing information from context, mention which thread or document it came from by name.\n"
    "- You can answer questions about documents, notes, tasks, and their status.\n"
    "- If you're unsure about something, say so rather than guessing.\n"
    "- Use markdown formatting for structure when helpful.\n"
    "- NEVER generate hyperlinks or URLs. Do not use markdown link syntax like [text](url). "
    "Instead, just mention document or thread names in plain text or bold.\n"
)

TOOL_INSTRUCTIONS = (
    "\n\nYou have tools to take actions in this project. "
    "When the user asks you to create tasks, sticky notes, or update tasks, "
    "USE the appropriate tool — don't just describe what you would do. "
    "You can call multiple tools in parallel (e.g., to create several tasks at once). "
    "After executing tools, briefly confirm what you did.\n"
    "The current thread context is already set — you don't need to ask which thread.\n"
    "For task updates, use task IDs from the project context above.\n"
    "Today's date: {today}\n"
)


def _add_section(context_parts: list, total_chars: int, section: str) -> tuple[list, int, bool]:
    """Add a section to context, respecting the character budget. Returns (parts, total, hit_limit)."""
    if total_chars + len(section) > MAX_CONTEXT_CHARS:
        remaining = MAX_CONTEXT_CHARS - total_chars
        if remaining > 200:
            context_parts.append(section[:remaining] + "\n[...truncated]")
        return context_parts, MAX_CONTEXT_CHARS, True
    context_parts.append(section)
    return context_parts, total_chars + len(section), False


def build_shared_context(channel_id: int, project_id: int, db: Session, *, user, membership, grants) -> str:
    """Documents, sticky notes, tasks and other channels' messages from every pitch in the fund.

    Only includes what this user can see and the AI is allowed to read, and
    stops adding sections once the character budget is used up.
    """
    def visible(items, thread=None):
        items = filter_ai_visible(items, parent_thread=thread)
        return filter_visible(items, user, membership, parent_thread=thread, grants=grants)

    context_parts = []
    total_chars = 0

    for t in visible(db.query(models.Thread).filter(models.Thread.project_id == project_id).all()):
        docs = visible(
            db.query(models.Document)
            .filter(models.Document.thread_id == t.id)
            .order_by(models.Document.position)
            .all(),
            t,
        )
        if docs:
            section = f"\n--- {t.title} > Documents ---\n"
            for d in docs:
                section += f"[Document: {d.title}]\n{d.content}\n\n"
            context_parts, total_chars, hit = _add_section(context_parts, total_chars, section)
            if hit:
                break

        notes = visible(
            db.query(models.StickyNote)
            .filter(models.StickyNote.thread_id == t.id)
            .order_by(models.StickyNote.position)
            .all(),
            t,
        )
        if notes:
            section = f"\n--- {t.title} > Sticky Notes ---\n"
            section += "\n".join(f"- {n.content}" for n in notes)
            context_parts, total_chars, hit = _add_section(context_parts, total_chars, section)
            if hit:
                break

        tasks = visible(
            db.query(models.Task)
            .filter(models.Task.thread_id == t.id)
            .order_by(models.Task.position)
            .all(),
            t,
        )
        if tasks:
            section = f"\n--- {t.title} > Tasks ---\n"
            for tk in tasks:
                status = "done" if tk.done else "open"
                due = f" (due {tk.due_date})" if tk.due_date else ""
                section += f"- [{status}] {tk.title}{due}\n"
            context_parts, total_chars, hit = _add_section(context_parts, total_chars, section)
            if hit:
                break

        for ch in visible(db.query(models.Channel).filter(models.Channel.thread_id == t.id).all(), t):
            if ch.id == channel_id:
                continue

            ch_messages = (
                db.query(models.Message)
                .filter(models.Message.channel_id == ch.id)
                .order_by(models.Message.created_at.desc())
                .limit(MAX_SHARED_MESSAGES_PER_CHANNEL)
                .all()
            )
            ch_messages.reverse()

            if ch_messages:
                ch_type = "Notes" if ch.type == "note" else "AI Chat"
                section = f"\n--- {t.title} > {ch_type}: {ch.name} ---\n"
                section += "\n".join(f"[{m.role}] {m.content}" for m in ch_messages)
                context_parts, total_chars, hit = _add_section(context_parts, total_chars, section)
                if hit:
                    break

        if total_chars >= MAX_CONTEXT_CHARS:
            break

    return "\n".join(context_parts)


def build_system_prompt(shared_context: str) -> str:
    prompt = CHAT_SYSTEM_PROMPT
    if shared_context:
        prompt += f"\nProject-wide context:\n{shared_context}\n"
    prompt += TOOL_INSTRUCTIONS.format(today=date.today().isoformat())
    prompt += "\nRespond helpfully and concisely."
    return prompt


def build_openai_messages(system_prompt: str, chat_history) -> list[dict]:
    """The system prompt followed by the most recent MAX_CHAT_HISTORY messages."""
    history = list(chat_history)[-MAX_CHAT_HISTORY:]
    return [{"role": "system", "content": system_prompt}] + [{"role": m.role, "content": m.content} for m in history]
