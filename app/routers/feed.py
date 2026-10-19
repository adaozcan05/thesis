from datetime import datetime, date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..auth import get_current_user, get_db
from ..dependencies import _require_role, _get_project_for_thread, ROLE_LEVELS
from ..access import filter_visible, filter_ai_visible, load_user_grants
from ..services.ai_service import openai_client
from .. import models, schemas

router = APIRouter(tags=["feed"])


def _touch_last_seen(db: Session, user_id: int, project_id: int):
    """Update user's last-seen timestamp for this project."""
    row = (
        db.query(models.UserProjectLastSeen)
        .filter(
            models.UserProjectLastSeen.user_id == user_id,
            models.UserProjectLastSeen.project_id == project_id,
        )
        .first()
    )
    now = datetime.utcnow()
    if row:
        old = row.last_seen_at
        row.last_seen_at = now
        db.commit()
        return old
    else:
        db.add(models.UserProjectLastSeen(
            user_id=user_id, project_id=project_id, last_seen_at=now,
        ))
        db.commit()
        return now - timedelta(days=7)  # first visit, show last week


@router.get("/projects/{project_id}/feed", response_model=schemas.FeedResponse)
def get_feed(
    request: Request,
    project_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project, membership = _require_role(project_id, current_user, db, "viewer")
    grants = load_user_grants(db, current_user.id)

    # Get last_seen (do NOT touch here — client calls POST /seen after rendering)
    ls_row = (
        db.query(models.UserProjectLastSeen)
        .filter(
            models.UserProjectLastSeen.user_id == current_user.id,
            models.UserProjectLastSeen.project_id == project_id,
        )
        .first()
    )
    last_seen = ls_row.last_seen_at if ls_row else (datetime.utcnow() - timedelta(days=7))

    all_threads = db.query(models.Thread).filter(models.Thread.project_id == project_id).all()
    threads = filter_visible(all_threads, current_user, membership, grants=grants)
    today = date.today()

    needs_attention = []
    your_work = []
    recent_changes = []

    # Stats counters
    stat_active = 0
    stat_blocked = 0
    stat_done = 0
    stat_total_tasks = 0
    stat_tasks_done = 0

    for t in threads:
        owner_email = t.owner.email if t.owner else None

        # Count thread stats
        if t.status == "done":
            stat_done += 1
        elif t.status == "blocked":
            stat_blocked += 1
        else:
            stat_active += 1

        # --- NEEDS ATTENTION: blocked threads ---
        if t.status == "blocked":
            blocker_desc = getattr(t, "blocker_reason", None) or f"Owner: {owner_email or 'unassigned'}"
            needs_attention.append(schemas.FeedSignal(
                type="blocked_thread",
                title=f'"{t.title}" is blocked',
                description=blocker_desc,
                reason="This thread was marked as blocked by its owner.",
                thread_id=t.id,
                owner_email=owner_email,
            ))

        # --- NEEDS ATTENTION: unassigned threads ---
        if not t.owner_id:
            needs_attention.append(schemas.FeedSignal(
                type="unassigned_thread",
                title=f'"{t.title}" has no owner',
                description="Assign someone to this workstream",
                reason="Threads without an owner can stall without anyone noticing.",
                thread_id=t.id,
            ))

        # --- Tasks for this thread (permission-aware) ---
        all_tasks = db.query(models.Task).filter(models.Task.thread_id == t.id).all()
        tasks = filter_visible(all_tasks, current_user, membership, parent_thread=t, grants=grants)

        total_tasks = len(tasks)
        open_tasks = sum(1 for tk in tasks if not tk.done)
        stat_total_tasks += total_tasks
        stat_tasks_done += total_tasks - open_tasks

        # --- NEEDS ATTENTION: overdue tasks ---
        for tk in tasks:
            if tk.due_date and tk.due_date < today and not tk.done:
                assignee_email = tk.assignee.email if tk.assignee else None
                days_overdue = (today - tk.due_date).days
                needs_attention.append(schemas.FeedSignal(
                    type="overdue_task",
                    title=f'Task "{tk.title}" is overdue',
                    description=f"Due {tk.due_date} in thread \"{t.title}\"",
                    reason=f"This task is {days_overdue} day{'s' if days_overdue != 1 else ''} past its due date.",
                    thread_id=t.id,
                    task_id=tk.id,
                    owner_email=assignee_email,
                    due_date=tk.due_date,
                ))

        # --- Channels for this thread (used by drift detection + recent changes) ---
        channels = db.query(models.Channel).filter(models.Channel.thread_id == t.id).all()
        visible_channels = filter_visible(channels, current_user, membership, parent_thread=t, grants=grants)
        visible_channel_ids = [ch.id for ch in visible_channels]

        # --- INCOMPLETE STRUCTURE: drift prevention (active threads only) ---
        if t.status == "active":
            # Stale thread: no messages in 3+ days
            if visible_channel_ids:
                last_activity = (
                    db.query(func.max(models.Message.created_at))
                    .filter(models.Message.channel_id.in_(visible_channel_ids))
                    .scalar()
                )
                if last_activity and (datetime.utcnow() - last_activity).days >= 3:
                    days_stale = (datetime.utcnow() - last_activity).days
                    needs_attention.append(schemas.FeedSignal(
                        type="stale_thread",
                        title=f'"{t.title}" has no activity',
                        description=f"No messages in {days_stale} days",
                        reason="Active threads without recent activity may be drifting.",
                        thread_id=t.id,
                        owner_email=owner_email,
                    ))

            # No next_step defined
            if not getattr(t, "next_step", None):
                needs_attention.append(schemas.FeedSignal(
                    type="no_next_step",
                    title=f'"{t.title}" has no next step',
                    description="Define what happens next",
                    reason="Without a clear next step, work can stall.",
                    thread_id=t.id,
                    owner_email=owner_email,
                ))

            # No tasks at all
            if total_tasks == 0:
                needs_attention.append(schemas.FeedSignal(
                    type="no_tasks",
                    title=f'"{t.title}" has no tasks',
                    description="Add tasks to track progress",
                    reason="Threads without tasks have no measurable progress.",
                    thread_id=t.id,
                    owner_email=owner_email,
                ))

        # --- YOUR WORK: threads assigned to current user ---
        if t.owner_id == current_user.id:
            your_work.append(schemas.FeedYourWork(
                thread_id=t.id,
                thread_title=t.title,
                status=t.status,
                plan_summary=getattr(t, "plan_summary", None),
                next_step=getattr(t, "next_step", None),
                blocker_reason=getattr(t, "blocker_reason", None),
                open_tasks=open_tasks,
                total_tasks=total_tasks,
            ))

        # --- RECENT CHANGES: activity since last visit ---
        new_msg_count = 0
        if visible_channel_ids:
            new_msg_count = (
                db.query(func.count(models.Message.id))
                .filter(
                    models.Message.channel_id.in_(visible_channel_ids),
                    models.Message.created_at > last_seen,
                )
                .scalar()
            )

        tasks_completed_since = sum(
            1 for tk in tasks
            if tk.done and tk.created_at and tk.created_at > last_seen
        )

        if new_msg_count > 0 or tasks_completed_since > 0:
            parts = []
            if new_msg_count > 0:
                parts.append(f"{new_msg_count} new message{'s' if new_msg_count != 1 else ''}")
            if tasks_completed_since > 0:
                parts.append(f"{tasks_completed_since} task{'s' if tasks_completed_since != 1 else ''} completed")
            recent_changes.append(schemas.FeedRecentChange(
                thread_id=t.id,
                thread_title=t.title,
                new_messages=new_msg_count,
                tasks_completed=tasks_completed_since,
                description=", ".join(parts),
            ))

    # --- NEEDS ATTENTION: open questions older than 48h ---
    cutoff_48h = datetime.utcnow() - timedelta(hours=48)
    old_questions = (
        db.query(models.Insight)
        .filter(
            models.Insight.project_id == project_id,
            models.Insight.type == "open_question",
            models.Insight.created_at < cutoff_48h,
        )
        .all()
    )
    for q in old_questions:
        age_days = (datetime.utcnow() - q.created_at).days
        needs_attention.append(schemas.FeedSignal(
            type="open_question",
            title="Unanswered question",
            description=q.content[:150],
            reason=f"This question has been open for {age_days} day{'s' if age_days != 1 else ''}.",
            insight_id=q.id,
            timestamp=q.created_at,
        ))

    # Sort signals by severity
    severity_order = {
        "blocked_thread": 0, "unassigned_thread": 1, "overdue_task": 2,
        "open_question": 3, "stale_thread": 4, "no_next_step": 5, "no_tasks": 6,
    }
    needs_attention.sort(key=lambda s: severity_order.get(s.type, 9))

    # --- TEAM PULSE: member activity ---
    team_pulse = []
    members = (
        db.query(models.ProjectMember)
        .filter(models.ProjectMember.project_id == project_id)
        .all()
    )
    for m in members:
        user = m.user
        # Find their active thread (owned, non-done)
        active_thread = (
            db.query(models.Thread)
            .filter(
                models.Thread.project_id == project_id,
                models.Thread.owner_id == user.id,
                models.Thread.status != "done",
            )
            .first()
        )
        # Find last message by this user in any visible channel
        last_msg = (
            db.query(models.Message.created_at)
            .join(models.Channel, models.Message.channel_id == models.Channel.id)
            .join(models.Thread, models.Channel.thread_id == models.Thread.id)
            .filter(
                models.Thread.project_id == project_id,
                models.Message.role == "user",
            )
            .order_by(models.Message.created_at.desc())
            .first()
        )

        thread_status = active_thread.status if active_thread else "idle"
        team_pulse.append(schemas.TeamPulseMember(
            user_id=user.id,
            email=user.email,
            display_name=getattr(user, "display_name", None),
            active_thread=active_thread.title if active_thread else None,
            status=thread_status,
            last_activity=last_msg[0] if last_msg else None,
        ))

    stat_open_questions = sum(1 for s in needs_attention if s.type == "open_question")

    return schemas.FeedResponse(
        stats=schemas.FeedStats(
            active_threads=stat_active,
            blocked_threads=stat_blocked,
            done_threads=stat_done,
            open_questions=stat_open_questions,
            total_tasks=stat_total_tasks,
            tasks_done=stat_tasks_done,
        ),
        needs_attention=needs_attention,
        your_work=your_work,
        recent_changes=recent_changes,
        team_pulse=team_pulse,
    )


@router.post("/projects/{project_id}/seen", status_code=204)
def mark_project_seen(
    request: Request,
    project_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Mark this project as seen — called by frontend after feed renders."""
    _require_role(project_id, current_user, db, "viewer")
    _touch_last_seen(db, current_user.id, project_id)


# --- AI Snapshot endpoints ---

def _ai_json_call(prompt: str, context: str, fallback: dict) -> dict:
    """Call OpenAI with JSON output format. Retry once on invalid JSON."""
    import json
    from ..services.ai_service import AI_MODEL, _truncate_to_budget, MAX_CONTEXT_CHARS

    context = _truncate_to_budget(context, MAX_CONTEXT_CHARS)

    for attempt in range(2):
        try:
            response = openai_client.chat.completions.create(
                model=AI_MODEL,
                messages=[
                    {"role": "system", "content": prompt},
                    {"role": "user", "content": context},
                ],
                response_format={"type": "json_object"},
            )
            content = json.loads(response.choices[0].message.content)
            return content
        except Exception:
            if attempt == 0:
                continue  # retry once
            return fallback


def _build_project_context(project_id: int, db: Session, current_user: models.User, membership: models.ProjectMember, grants: set) -> str:
    """Build permissioned project context for AI."""
    all_threads = db.query(models.Thread).filter(models.Thread.project_id == project_id).all()
    threads = filter_ai_visible(filter_visible(all_threads, current_user, membership, grants=grants))
    cutoff = datetime.utcnow() - timedelta(hours=48)
    parts = []

    for t in threads:
        owner_email = t.owner.email if t.owner else "unassigned"
        status = getattr(t, "status", "active")
        plan = getattr(t, "plan_summary", None)
        plan_str = f" | Plan: {plan}" if plan else ""
        parts.append(f"Thread: {t.title} | Owner: {owner_email} | Status: {status}{plan_str}")

        channels = db.query(models.Channel).filter(models.Channel.thread_id == t.id).all()
        visible_channels = filter_ai_visible(
            filter_visible(channels, current_user, membership, parent_thread=t, grants=grants),
            parent_thread=t,
        )
        for ch in visible_channels:
            recent_msgs = (
                db.query(models.Message)
                .filter(models.Message.channel_id == ch.id, models.Message.created_at >= cutoff)
                .order_by(models.Message.created_at.desc())
                .limit(10)
                .all()
            )
            for m in reversed(recent_msgs):
                parts.append(f"  [{m.role}] ({m.created_at.strftime('%H:%M')}): {m.content[:200]}")

        all_tasks = db.query(models.Task).filter(models.Task.thread_id == t.id).all()
        visible_tasks = filter_ai_visible(
            filter_visible(all_tasks, current_user, membership, parent_thread=t, grants=grants),
            parent_thread=t,
        )
        for tk in visible_tasks:
            done_str = "done" if tk.done else "open"
            due = f" (due {tk.due_date})" if tk.due_date else ""
            assignee = tk.assignee.email if tk.assignee else "unassigned"
            parts.append(f"  Task [{done_str}]: {tk.title}{due} → {assignee}")

        all_docs = db.query(models.Document).filter(models.Document.thread_id == t.id).all()
        visible_docs = filter_ai_visible(
            filter_visible(all_docs, current_user, membership, parent_thread=t, grants=grants),
            parent_thread=t,
        )
        for d in visible_docs:
            parts.append(f"  Doc: {d.title}")

    insights = db.query(models.Insight).filter(models.Insight.project_id == project_id).all()
    if insights:
        parts.append("\n=== INSIGHTS ===")
        for i in insights:
            parts.append(f"  [{i.type}]: {i.content}")

    return "\n".join(parts)


@router.post("/projects/{project_id}/ai/snapshot", response_model=schemas.AISnapshotResponse)
def generate_project_snapshot(
    request: Request,
    project_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not openai_client:
        raise HTTPException(status_code=503, detail="AI features are disabled")
    project, membership = _require_role(project_id, current_user, db, "viewer")
    grants = load_user_grants(db, current_user.id)

    context = _build_project_context(project_id, db, current_user, membership, grants)

    # Load previous snapshot for comparison
    prev = (
        db.query(models.AISnapshot)
        .filter(
            models.AISnapshot.project_id == project_id,
            models.AISnapshot.type == "project_snapshot",
        )
        .order_by(models.AISnapshot.created_at.desc())
        .first()
    )
    prev_context = ""
    if prev:
        prev_summary = prev.content_json.get("summary", "")
        if prev_summary:
            prev_context = f"\n\n=== PREVIOUS SNAPSHOT ({prev.created_at.strftime('%Y-%m-%d %H:%M')}) ===\n{prev_summary[:1000]}"

    prompt = (
        "Generate a directional project snapshot. You MUST output valid JSON matching this exact schema:\n"
        "{\n"
        '  "current_focus": ["(string) who is doing what right now", ...],\n'
        '  "risks": ["(string) risk or concern", ...],\n'
        '  "next_actions": ["(string) specific recommended action", ...],\n'
        '  "decisions_made": ["(string) decision item", ...]\n'
        "}\n"
        "Rules:\n"
        "- current_focus: show each person's active work. e.g. 'Ada finishing design', 'Kerim updating tasks'\n"
        "- risks: unassigned threads, overdue tasks, stale conversations, open questions. Be specific.\n"
        "- next_actions: numbered, actionable steps. e.g. '1. Assign owner to X thread', '2. Clarify scope of Y'\n"
        "- decisions_made: only include if decisions were actually recorded.\n"
        "- All arrays default to []. Be factual. Be concise. Guide, don't just describe.\n"
        "- If a previous snapshot is provided, highlight what changed since then.\n"
        "- Do NOT add any keys not in the schema above."
    )

    content = _ai_json_call(
        prompt, context + prev_context,
        fallback={"summary": "Failed to generate snapshot. Please try again."},
    )

    snapshot = models.AISnapshot(
        project_id=project_id,
        type="project_snapshot",
        content_json=content,
        created_by_user_id=current_user.id,
    )
    db.add(snapshot)
    db.commit()
    db.refresh(snapshot)

    return schemas.AISnapshotResponse(
        id=snapshot.id, type=snapshot.type,
        content=snapshot.content_json, created_at=snapshot.created_at,
    )


@router.get("/projects/{project_id}/ai/snapshot/latest", response_model=schemas.AISnapshotResponse | None)
def get_latest_project_snapshot(
    request: Request,
    project_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_role(project_id, current_user, db, "viewer")
    snapshot = (
        db.query(models.AISnapshot)
        .filter(
            models.AISnapshot.project_id == project_id,
            models.AISnapshot.type == "project_snapshot",
        )
        .order_by(models.AISnapshot.created_at.desc())
        .first()
    )
    if not snapshot:
        return None
    return schemas.AISnapshotResponse(
        id=snapshot.id, type=snapshot.type,
        content=snapshot.content_json, created_at=snapshot.created_at,
    )


@router.post("/projects/{project_id}/ai/what-should-i-do", response_model=schemas.AISnapshotResponse)
def what_should_i_do(
    request: Request,
    project_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not openai_client:
        raise HTTPException(status_code=503, detail="AI features are disabled")
    project, membership = _require_role(project_id, current_user, db, "viewer")
    grants = load_user_grants(db, current_user.id)

    context = _build_project_context(project_id, db, current_user, membership, grants)
    user_context = f"Current user: {current_user.email}\n\n{context}"

    prompt = (
        f"You are helping {current_user.email} figure out what to do next on this project.\n"
        "Based on the project data, generate a prioritized action list for THIS USER ONLY.\n"
        "You MUST output valid JSON matching this exact schema:\n"
        "{\n"
        '  "actions": [\n'
        "    {\n"
        '      "priority": "(string) P0 | P1 | P2",\n'
        '      "action": "(string) specific actionable instruction",\n'
        '      "reason": "(string) why this matters now",\n'
        '      "thread": "(string) thread name, or null"\n'
        "    }\n"
        "  ]\n"
        "}\n"
        "Rules:\n"
        "- P0 = urgent/blocked, P1 = important, P2 = nice-to-do.\n"
        "- Only suggest actions relevant to this user (their threads, their tasks, questions they can answer).\n"
        "- Max 5 actions. Be specific and actionable.\n"
        "- Do not mention content from private chats/docs the user cannot see.\n"
        "- Do NOT add any keys not in the schema above."
    )

    content = _ai_json_call(
        prompt, user_context,
        fallback={"actions": [{"priority": "P0", "action": "Failed to generate actions. Try again.", "reason": ""}]},
    )

    snapshot = models.AISnapshot(
        project_id=project_id,
        type="what_should_i_do",
        content_json=content,
        created_by_user_id=current_user.id,
    )
    db.add(snapshot)
    db.commit()
    db.refresh(snapshot)

    return schemas.AISnapshotResponse(
        id=snapshot.id, type=snapshot.type,
        content=snapshot.content_json, created_at=snapshot.created_at,
    )


@router.post("/threads/{thread_id}/ai/snapshot", response_model=schemas.AISnapshotResponse)
def generate_thread_snapshot(
    request: Request,
    thread_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not openai_client:
        raise HTTPException(status_code=503, detail="AI features are disabled")
    thread, project, membership = _get_project_for_thread(thread_id, current_user, db, "viewer")
    grants = load_user_grants(db, current_user.id)

    parts = []
    owner_email = thread.owner.email if thread.owner else "unassigned"
    plan = getattr(thread, "plan_summary", None)
    parts.append(f"Thread: {thread.title} | Owner: {owner_email} | Status: {thread.status}")
    if plan:
        parts.append(f"Plan: {plan}")

    channels = db.query(models.Channel).filter(models.Channel.thread_id == thread_id).all()
    visible_channels = filter_ai_visible(
        filter_visible(channels, current_user, membership, parent_thread=thread, grants=grants),
        parent_thread=thread,
    )
    for ch in visible_channels:
        msgs = (
            db.query(models.Message)
            .filter(models.Message.channel_id == ch.id)
            .order_by(models.Message.created_at.desc())
            .limit(20)
            .all()
        )
        if msgs:
            parts.append(f"\nChat '{ch.name}':")
            for m in reversed(msgs):
                parts.append(f"  [{m.role}]: {m.content[:200]}")

    visible_tasks = filter_ai_visible(
        filter_visible(
            db.query(models.Task).filter(models.Task.thread_id == thread_id).all(),
            current_user, membership, parent_thread=thread, grants=grants,
        ),
        parent_thread=thread,
    )
    for tk in visible_tasks:
        done_str = "done" if tk.done else "open"
        due = f" (due {tk.due_date})" if tk.due_date else ""
        parts.append(f"Task [{done_str}]: {tk.title}{due}")

    visible_docs = filter_ai_visible(
        filter_visible(
            db.query(models.Document).filter(models.Document.thread_id == thread_id).all(),
            current_user, membership, parent_thread=thread, grants=grants,
        ),
        parent_thread=thread,
    )
    for d in visible_docs:
        parts.append(f"Doc: {d.title} — {d.content[:200]}")

    visible_notes = filter_ai_visible(
        filter_visible(
            db.query(models.StickyNote).filter(models.StickyNote.thread_id == thread_id).all(),
            current_user, membership, parent_thread=thread, grants=grants,
        ),
        parent_thread=thread,
    )
    for n in visible_notes:
        parts.append(f"Note: {n.content[:200]}")

    context = "\n".join(parts)

    prompt = (
        "Generate a thread snapshot. You MUST output valid JSON matching this exact schema:\n"
        "{\n"
        '  "goal": "(string) what this thread is about",\n'
        '  "current_focus": "(string) what is actively being worked on",\n'
        '  "blockers": ["(string) blocker item", ...],\n'
        '  "open_questions": ["(string) question item", ...],\n'
        '  "next_steps": ["(string) next step item", ...]\n'
        "}\n"
        "Rules:\n"
        "- goal and current_focus are REQUIRED strings.\n"
        "- Arrays default to []. Omit empty arrays.\n"
        "- Be concise. Be factual.\n"
        "- Do NOT add any keys not in the schema above."
    )

    content = _ai_json_call(
        prompt, context,
        fallback={"goal": "Failed to generate snapshot.", "current_focus": "", "blockers": [], "next_steps": []},
    )

    snapshot = models.AISnapshot(
        project_id=thread.project_id,
        type="thread_snapshot",
        thread_id=thread_id,
        content_json=content,
        created_by_user_id=current_user.id,
    )
    db.add(snapshot)
    db.commit()
    db.refresh(snapshot)

    return schemas.AISnapshotResponse(
        id=snapshot.id, type=snapshot.type,
        content=snapshot.content_json, created_at=snapshot.created_at,
    )
