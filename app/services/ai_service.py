import json
import logging
import os
import sys

from sqlalchemy.orm import Session

from .. import models, schemas

logger = logging.getLogger(__name__)

# --- OpenAI setup ---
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

# --- Constants ---
AI_MODEL = "gpt-4o-mini"
MAX_CONTEXT_CHARS = 60_000  # ~15k tokens approx
MAX_CHAT_HISTORY = 100
MAX_SHARED_MESSAGES_PER_CHANNEL = 30

# --- AI Tool definitions (OpenAI function calling) ---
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
            "name": "create_project_event",
            "description": "Create a calendar event visible to all project members. Use for milestones, meetings, deadlines.",
            "parameters": {
                "type": "object",
                "properties": {
                    "title": {"type": "string", "description": "Event title"},
                    "event_date": {"type": "string", "description": "Date in YYYY-MM-DD format"},
                    "event_type": {"type": "string", "enum": ["milestone", "meeting", "deadline", "custom"]},
                    "start_time": {"type": "string", "description": "Start time in HH:MM format"},
                    "end_time": {"type": "string", "description": "End time in HH:MM format"},
                    "description": {"type": "string", "description": "Event description"},
                },
                "required": ["title", "event_date"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_personal_event",
            "description": "Create a personal calendar event visible only to the current user.",
            "parameters": {
                "type": "object",
                "properties": {
                    "title": {"type": "string", "description": "Event title"},
                    "event_date": {"type": "string", "description": "Date in YYYY-MM-DD format"},
                    "start_time": {"type": "string", "description": "Start time in HH:MM format"},
                    "end_time": {"type": "string", "description": "End time in HH:MM format"},
                    "description": {"type": "string", "description": "Event description"},
                },
                "required": ["title", "event_date"],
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


def get_ai_tools() -> list[dict]:
    """Return the OpenAI tool definitions for AI chat."""
    return AI_TOOLS


# --- System prompt templates ---
CHAT_SYSTEM_PROMPT = (
    "You are a helpful project assistant embedded in a collaborative workspace. "
    "You have access to shared context from ALL threads and channels in this project, "
    "including documents, sticky notes, tasks, chat messages, and recent Git commits.\n\n"
    "Guidelines:\n"
    "- Be concise and actionable in your responses.\n"
    "- When referencing information from context, mention which thread or document it came from by name.\n"
    "- You can answer questions about documents, notes, tasks, and their status.\n"
    "- When asked about code changes, reference specific commits by author and date.\n"
    "- If you're unsure about something, say so rather than guessing.\n"
    "- Use markdown formatting for structure when helpful.\n"
    "- NEVER generate hyperlinks or URLs. Do not use markdown link syntax like [text](url). "
    "Instead, just mention document or thread names in plain text or bold.\n"
)

TOOL_INSTRUCTIONS = (
    "\n\nYou have tools to take actions in this project. "
    "When the user asks you to create tasks, calendar events, sticky notes, or update tasks, "
    "USE the appropriate tool — don't just describe what you would do. "
    "You can call multiple tools in parallel (e.g., to create several tasks at once). "
    "After executing tools, briefly confirm what you did.\n"
    "The current thread context is already set — you don't need to ask which thread.\n"
    "For task updates, use task IDs from the project context above.\n"
    "Today's date: {today}\n"
)

ASK_SYSTEM_PROMPT = (
    "You are a project assistant. You answer questions about a project "
    "using ONLY the messages provided below. Each message has an ID in brackets.\n\n"
    "Rules:\n"
    "- Only use information from the provided messages.\n"
    "- In your response, reference message IDs using [#ID] notation inline.\n"
    "- If the answer cannot be found in the messages, say so.\n"
    '- Respond in JSON format: {"answer": "...", "citations": [id1, id2]}\n'
)

INSIGHT_SYSTEM_PROMPT = (
    "You extract structured project insights and detect contradictions "
    "with previous decisions. Be precise and only extract genuinely meaningful insights."
)

BRIEFING_SYSTEM_PROMPT = (
    "You are a project intelligence assistant. Generate a comprehensive project briefing "
    "based on the data provided. Be concise, specific, and actionable.\n\n"
    "Output JSON with these sections:\n"
    '{"sections": [\n'
    '  {"title": "What Changed Recently", "items": ["..."]},\n'
    '  {"title": "Blocked Workstreams", "items": ["..."]},\n'
    '  {"title": "Decisions Made", "items": ["..."]},\n'
    '  {"title": "Who Is Working on What", "items": ["..."]},\n'
    '  {"title": "Open Questions", "items": ["..."]},\n'
    '  {"title": "Attention Signals", "items": ["..."]}\n'
    '],\n'
    '"raw_markdown": "A full markdown briefing combining all sections"}\n\n'
    "Rules:\n"
    "- Only include sections that have actual content.\n"
    "- For 'What Changed Recently', focus on the last 24-48 hours.\n"
    "- For 'Attention Signals', flag: threads with no recent activity, overdue tasks, unanswered questions.\n"
    "- Be factual. Do not invent information not in the provided data.\n"
    "- Keep each item to 1-2 sentences max.\n"
)

DAILY_SUMMARY_SYSTEM_PROMPT = (
    "You are a project assistant generating a daily standup-style summary. "
    "Based on the project data provided, create a summary covering:\n\n"
    "1. What each team member did (based on their messages and activity)\n"
    "2. What changed (new threads, completed tasks, new documents)\n"
    "3. What is blocked\n"
    "4. What needs attention today\n\n"
    "Output JSON:\n"
    '{"summary_markdown": "Full markdown summary with headers and bullet points"}\n\n'
    "Rules:\n"
    "- Group activity by person where possible.\n"
    "- Be concise and actionable.\n"
    "- Highlight blockers prominently.\n"
    "- Do not fabricate information.\n"
)


def _estimate_tokens(text: str) -> int:
    """Rough token estimate: ~4 chars per token for English text."""
    return len(text) // 4


def _truncate_to_budget(text: str, max_chars: int) -> str:
    """Truncate text to fit within character budget, preferring to keep recent content."""
    if len(text) <= max_chars:
        return text
    return text[-max_chars:]


def get_project_messages(project_id: int, db: Session, limit: int = 50):
    """Get recent user messages across all channels in a project."""
    thread_ids = db.query(models.Thread.id).filter(models.Thread.project_id == project_id).subquery()
    channel_ids = db.query(models.Channel.id).filter(models.Channel.thread_id.in_(thread_ids)).subquery()
    return (
        db.query(models.Message)
        .filter(
            models.Message.channel_id.in_(channel_ids),
            models.Message.role == "user",
        )
        .order_by(models.Message.created_at.desc())
        .limit(limit)
        .all()
    )


def extract_insights(project_id: int, db: Session):
    """Extract decisions, open questions, key facts, and contradictions from project messages."""
    if not openai_client:
        return

    messages = get_project_messages(project_id, db, limit=50)
    if not messages:
        return

    existing = db.query(models.Insight.content).filter(
        models.Insight.project_id == project_id
    ).all()
    existing_set = {row[0].lower().strip() for row in existing}

    existing_decisions = (
        db.query(models.Insight)
        .filter(models.Insight.project_id == project_id, models.Insight.type == "decision")
        .all()
    )
    decisions_text = "\n".join(f"- {d.content}" for d in existing_decisions) if existing_decisions else "(none yet)"

    context = "\n".join(f"[msg_id={m.id}] {m.content}" for m in reversed(messages))

    prompt = (
        "Analyze these project messages and extract structured insights.\n\n"
        "For each insight, include the msg_id of the message it came from.\n"
        "Only extract clear, meaningful insights — not every message is insightful.\n"
        "Skip anything trivial, greetings, or too vague.\n\n"
        "IMPORTANT — Contradiction detection:\n"
        "Compare new messages against these existing decisions:\n"
        f"{decisions_text}\n"
        "If any message contradicts, reverses, or conflicts with an existing decision, "
        "add it to the 'contradictions' array. Include WHAT was decided before and HOW the new message contradicts it.\n\n"
        "Already extracted (do NOT repeat these):\n"
        + ("\n".join(f"- {c}" for c in list(existing_set)[:30]) if existing_set else "- (none yet)")
        + "\n\n"
        f"Messages:\n{context}\n\n"
        "Respond in JSON:\n"
        '{"decisions": [{"content": "...", "source_message_id": 123}], '
        '"open_questions": [{"content": "...", "source_message_id": 456}], '
        '"key_facts": [{"content": "...", "source_message_id": 789}], '
        '"contradictions": [{"content": "Previously decided X, but now saying Y", "source_message_id": 101}]}\n'
        "Return empty arrays if nothing new to extract."
    )

    try:
        response = openai_client.chat.completions.create(
            model=AI_MODEL,
            messages=[
                {"role": "system", "content": INSIGHT_SYSTEM_PROMPT},
                {"role": "user", "content": prompt},
            ],
            response_format={"type": "json_object"},
        )
        parsed = json.loads(response.choices[0].message.content)
    except Exception as e:
        logger.warning("Insight extraction failed for project %d: %s", project_id, e)
        return

    type_map = {
        "decisions": "decision",
        "open_questions": "open_question",
        "key_facts": "key_fact",
        "contradictions": "contradiction",
    }

    for insight_type, db_type in type_map.items():
        for item in parsed.get(insight_type, []):
            content = item.get("content", "").strip()
            if not content or content.lower() in existing_set:
                continue
            insight = models.Insight(
                project_id=project_id,
                type=db_type,
                content=content,
                source_message_id=item.get("source_message_id"),
            )
            db.add(insight)
            existing_set.add(content.lower())

    db.commit()


def _add_section(context_parts: list, total_chars: int, section: str) -> tuple[list, int, bool]:
    """Add a section to context, respecting the character budget. Returns (parts, total, hit_limit)."""
    if total_chars + len(section) > MAX_CONTEXT_CHARS:
        remaining = MAX_CONTEXT_CHARS - total_chars
        if remaining > 200:
            context_parts.append(section[:remaining] + "\n[...truncated]")
        return context_parts, MAX_CONTEXT_CHARS, True
    context_parts.append(section)
    return context_parts, total_chars + len(section), False


def build_shared_context(channel_id: int, project_id: int, db: Session, user=None, membership=None, grants=None) -> str:
    """Build shared context from ALL threads in a project.

    Includes messages from other channels, plus documents, sticky notes,
    and tasks from every thread. Uses smart truncation to stay within
    context budget. When user/membership/grants are provided, filters
    by visibility permissions.
    """
    project_threads = db.query(models.Thread).filter(models.Thread.project_id == project_id).all()
    if user and membership:
        project_threads = _filter_items(project_threads, user, membership, grants=grants, for_ai=True)

    context_parts = []
    total_chars = 0

    for t in project_threads:
        # --- Documents ---
        docs = (
            db.query(models.Document)
            .filter(models.Document.thread_id == t.id)
            .order_by(models.Document.position)
            .all()
        )
        if user and membership:
            docs = _filter_items(docs, user, membership, parent_thread=t, grants=grants, for_ai=True)
        if docs:
            section = f"\n--- {t.title} > Documents ---\n"
            for d in docs:
                section += f"[Document: {d.title}]\n{d.content}\n\n"
            context_parts, total_chars, hit = _add_section(context_parts, total_chars, section)
            if hit:
                break

        # --- Sticky Notes ---
        notes = (
            db.query(models.StickyNote)
            .filter(models.StickyNote.thread_id == t.id)
            .order_by(models.StickyNote.position)
            .all()
        )
        if user and membership:
            notes = _filter_items(notes, user, membership, parent_thread=t, grants=grants, for_ai=True)
        if notes:
            section = f"\n--- {t.title} > Sticky Notes ---\n"
            section += "\n".join(f"- {n.content}" for n in notes)
            context_parts, total_chars, hit = _add_section(context_parts, total_chars, section)
            if hit:
                break

        # --- Tasks ---
        tasks = (
            db.query(models.Task)
            .filter(models.Task.thread_id == t.id)
            .order_by(models.Task.position)
            .all()
        )
        if user and membership:
            tasks = _filter_items(tasks, user, membership, parent_thread=t, grants=grants, for_ai=True)
        if tasks:
            section = f"\n--- {t.title} > Tasks ---\n"
            for tk in tasks:
                status = "done" if tk.done else "open"
                due = f" (due {tk.due_date})" if tk.due_date else ""
                section += f"- [{status}] {tk.title}{due}\n"
            context_parts, total_chars, hit = _add_section(context_parts, total_chars, section)
            if hit:
                break

        # --- Channel messages ---
        thread_channels = db.query(models.Channel).filter(models.Channel.thread_id == t.id).all()
        if user and membership:
            thread_channels = _filter_items(thread_channels, user, membership, parent_thread=t, grants=grants, for_ai=True)
        for ch in thread_channels:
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
                label = f"{t.title} > {ch_type}: {ch.name}"
                section = f"\n--- {label} ---\n"
                section += "\n".join(f"[{m.role}] {m.content}" for m in ch_messages)

                context_parts, total_chars, hit = _add_section(context_parts, total_chars, section)
                if hit:
                    break

        if total_chars >= MAX_CONTEXT_CHARS:
            break

    # --- GitHub commits (project-level) ---
    if total_chars < MAX_CONTEXT_CHARS:
        try:
            from .github_service import sync_commits as _sync, get_recent_commits_for_context
            _sync(project_id, db)  # respects cooldown internally
            commits_section = get_recent_commits_for_context(project_id, db, limit=20)
            if commits_section:
                context_parts, total_chars, _hit = _add_section(context_parts, total_chars, commits_section)
        except Exception:
            pass  # Don't block AI chat if sync fails

    return "\n".join(context_parts) if context_parts else ""


def _filter_items(items, user=None, membership=None, parent_thread=None, grants=None, for_ai=False):
    """Filter items by visibility and optionally by AI access."""
    if for_ai:
        from ..access import filter_ai_visible
        items = filter_ai_visible(items, parent_thread=parent_thread)
    if user and membership:
        from ..access import filter_visible
        return filter_visible(items, user, membership, parent_thread=parent_thread, grants=grants)
    return items


def build_system_prompt(shared_context: str) -> str:
    """Build the system prompt for AI chat."""
    from datetime import date as _date
    prompt = CHAT_SYSTEM_PROMPT
    if shared_context:
        prompt += f"\nProject-wide context:\n{shared_context}\n"
    prompt += TOOL_INSTRUCTIONS.format(today=_date.today().isoformat())
    prompt += "\nRespond helpfully and concisely."
    return prompt


def build_openai_messages(system_prompt: str, chat_history):
    """Build the OpenAI messages array from system prompt and chat history.

    Limits chat history to recent messages to stay within context window.
    """
    openai_messages = [{"role": "system", "content": system_prompt}]

    # Take only the most recent messages if history is long
    history = list(chat_history)
    if len(history) > MAX_CHAT_HISTORY:
        history = history[-MAX_CHAT_HISTORY:]

    for m in history:
        openai_messages.append({"role": m.role, "content": m.content})

    return openai_messages


def generate_briefing(project_id: int, db: Session, user=None, membership=None, grants=None) -> dict:
    """Generate an AI-powered project briefing."""
    if not openai_client:
        return {"sections": [], "raw_markdown": "AI features are disabled."}

    from datetime import datetime, timedelta

    threads = db.query(models.Thread).filter(models.Thread.project_id == project_id).all()
    if user and membership:
        threads = _filter_items(threads, user, membership, grants=grants, for_ai=True)
    cutoff = datetime.utcnow() - timedelta(hours=48)

    context_parts = ["=== THREADS ==="]
    for t in threads:
        owner_email = t.owner.email if t.owner else "unassigned"
        status = getattr(t, "status", "active")
        context_parts.append(f"Thread: {t.title} | Owner: {owner_email} | Status: {status}")

        channels = db.query(models.Channel).filter(models.Channel.thread_id == t.id).all()
        if user and membership:
            channels = _filter_items(channels, user, membership, parent_thread=t, grants=grants, for_ai=True)
        for ch in channels:
            recent_msgs = (
                db.query(models.Message)
                .filter(models.Message.channel_id == ch.id, models.Message.created_at >= cutoff)
                .order_by(models.Message.created_at.desc())
                .limit(10)
                .all()
            )
            for m in reversed(recent_msgs):
                context_parts.append(f"  [{m.role}] ({m.created_at.strftime('%Y-%m-%d %H:%M')}): {m.content[:200]}")

        tasks = db.query(models.Task).filter(models.Task.thread_id == t.id).all()
        if user and membership:
            tasks = _filter_items(tasks, user, membership, parent_thread=t, grants=grants, for_ai=True)
        for tk in tasks:
            status_str = "done" if tk.done else "open"
            due = f" (due {tk.due_date})" if tk.due_date else ""
            assignee = tk.assignee.email if tk.assignee else "unassigned"
            context_parts.append(f"  Task [{status_str}]: {tk.title}{due} - assigned to {assignee}")

        docs = db.query(models.Document).filter(models.Document.thread_id == t.id).all()
        if user and membership:
            docs = _filter_items(docs, user, membership, parent_thread=t, grants=grants, for_ai=True)
        for d in docs:
            context_parts.append(f"  Document: {d.title} (updated {d.updated_at.strftime('%Y-%m-%d')})")

    insights = db.query(models.Insight).filter(models.Insight.project_id == project_id).all()
    if insights:
        context_parts.append("\n=== INSIGHTS ===")
        for i in insights:
            context_parts.append(f"  [{i.type}]: {i.content}")

    members = db.query(models.ProjectMember).filter(models.ProjectMember.project_id == project_id).all()
    context_parts.append("\n=== TEAM MEMBERS ===")
    for m in members:
        u = db.get(models.User, m.user_id)
        if u:
            context_parts.append(f"  {u.email} ({m.role})")

    context = "\n".join(context_parts)
    context = _truncate_to_budget(context, MAX_CONTEXT_CHARS)

    try:
        response = openai_client.chat.completions.create(
            model=AI_MODEL,
            messages=[
                {"role": "system", "content": BRIEFING_SYSTEM_PROMPT},
                {"role": "user", "content": f"Generate a briefing for this project:\n\n{context}"},
            ],
            response_format={"type": "json_object"},
        )
        return json.loads(response.choices[0].message.content)
    except Exception as e:
        logger.warning("Briefing generation failed for project %d: %s", project_id, e)
        return {"sections": [], "raw_markdown": "Failed to generate briefing. Please try again."}


def generate_daily_summary(project_id: int, db: Session, user=None, membership=None, grants=None) -> dict:
    """Generate a daily standup-style summary."""
    if not openai_client:
        return {"summary_markdown": "AI features are disabled."}

    from datetime import datetime, timedelta

    cutoff = datetime.utcnow() - timedelta(hours=24)
    threads = db.query(models.Thread).filter(models.Thread.project_id == project_id).all()
    if user and membership:
        threads = _filter_items(threads, user, membership, grants=grants, for_ai=True)
    context_parts = ["=== PROJECT ACTIVITY (Last 24 Hours) ==="]

    for t in threads:
        status = getattr(t, "status", "active")
        owner_email = t.owner.email if t.owner else "unassigned"
        context_parts.append(f"\nThread: {t.title} (status: {status}, owner: {owner_email})")

        channels = db.query(models.Channel).filter(models.Channel.thread_id == t.id).all()
        if user and membership:
            channels = _filter_items(channels, user, membership, parent_thread=t, grants=grants, for_ai=True)
        for ch in channels:
            recent_msgs = (
                db.query(models.Message)
                .filter(models.Message.channel_id == ch.id, models.Message.created_at >= cutoff)
                .order_by(models.Message.created_at.asc())
                .all()
            )
            for m in recent_msgs:
                context_parts.append(f"  [{m.role}] {m.content[:200]}")

        tasks = db.query(models.Task).filter(models.Task.thread_id == t.id).all()
        if user and membership:
            tasks = _filter_items(tasks, user, membership, parent_thread=t, grants=grants, for_ai=True)
        for tk in tasks:
            status_str = "done" if tk.done else "open"
            due = f" (due {tk.due_date})" if tk.due_date else ""
            context_parts.append(f"  Task [{status_str}]: {tk.title}{due}")

    members = db.query(models.ProjectMember).filter(models.ProjectMember.project_id == project_id).all()
    context_parts.append("\n=== TEAM ===")
    for m in members:
        u = db.get(models.User, m.user_id)
        if u:
            context_parts.append(f"  {u.email}")

    context = "\n".join(context_parts)
    context = _truncate_to_budget(context, MAX_CONTEXT_CHARS)

    try:
        response = openai_client.chat.completions.create(
            model=AI_MODEL,
            messages=[
                {"role": "system", "content": DAILY_SUMMARY_SYSTEM_PROMPT},
                {"role": "user", "content": context},
            ],
            response_format={"type": "json_object"},
        )
        return json.loads(response.choices[0].message.content)
    except Exception as e:
        logger.warning("Daily summary failed for project %d: %s", project_id, e)
        return {"summary_markdown": "Failed to generate summary. Please try again."}
