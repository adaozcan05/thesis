import json
import os
import sys

from dotenv import load_dotenv

load_dotenv()

from fastapi import FastAPI, Depends, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import Limiter
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded
from sqlalchemy import func
from sqlalchemy.orm import Session
from typing import List

from .db import Base, engine, SessionLocal
from . import models, schemas
from .auth import (
    hash_password, verify_password, create_access_token,
    get_current_user, get_db,
)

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

Base.metadata.create_all(bind=engine)

# --- Rate limiter ---
limiter = Limiter(key_func=get_remote_address)


def _rate_limit_exceeded_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    retry_after = getattr(exc, "retry_after", 60)
    return JSONResponse(
        status_code=429,
        content={"detail": "Rate limit exceeded. Please try again later."},
        headers={"Retry-After": str(retry_after)},
    )


app = FastAPI(title="Project Brain MVP")
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)


from starlette.middleware.base import BaseHTTPMiddleware

class SafeErrorMiddleware(BaseHTTPMiddleware):
    """Catch unhandled exceptions to prevent stack trace leaks in responses."""
    async def dispatch(self, request, call_next):
        try:
            return await call_next(request)
        except Exception:
            return JSONResponse(
                status_code=500,
                content={"detail": "An internal error occurred."},
            )

app.add_middleware(SafeErrorMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# --- Helpers: project authorization ---
def _get_user_project(project_id: int, user: models.User, db: Session) -> models.Project:
    """Verify user is owner OR member of this project."""
    project = db.get(models.Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    if project.owner_id == user.id:
        return project
    membership = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == user.id,
        )
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="Project not found")
    return project


def _require_owner(project_id: int, user: models.User, db: Session) -> models.Project:
    """Verify user is the OWNER of this project."""
    project = db.get(models.Project, project_id)
    if not project or project.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Project not found")
    return project


# ==================== AUTH ====================

@app.post("/auth/register", response_model=schemas.TokenResponse)
@limiter.limit("5/minute")
def register(request: Request, payload: schemas.RegisterRequest, db: Session = Depends(get_db)):
    existing = db.query(models.User).filter(models.User.email == payload.email).first()
    if existing:
        raise HTTPException(status_code=409, detail="Email already registered")
    user = models.User(
        email=payload.email,
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token(user.id, user.email)
    return schemas.TokenResponse(access_token=token)


@app.post("/auth/login", response_model=schemas.TokenResponse)
@limiter.limit("10/minute")
def login(request: Request, payload: schemas.LoginRequest, db: Session = Depends(get_db)):
    user = db.query(models.User).filter(models.User.email == payload.email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    token = create_access_token(user.id, user.email)
    return schemas.TokenResponse(access_token=token)


@app.get("/auth/me", response_model=schemas.UserOut)
@limiter.limit("60/minute")
def get_me(request: Request, current_user: models.User = Depends(get_current_user)):
    return current_user


@app.put("/auth/password")
@limiter.limit("5/minute")
def change_password(request: Request, payload: schemas.ChangePasswordRequest, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    current_user.password_hash = hash_password(payload.new_password)
    db.commit()
    return {"detail": "Password changed successfully"}


# ==================== PROJECTS ====================

@app.get("/projects", response_model=List[schemas.ProjectOut])
@limiter.limit("60/minute")
def list_projects(request: Request, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    memberships = (
        db.query(models.ProjectMember)
        .filter(models.ProjectMember.user_id == current_user.id)
        .all()
    )
    result = []
    for m in memberships:
        project = db.get(models.Project, m.project_id)
        if project:
            result.append(schemas.ProjectOut(id=project.id, name=project.name, role=m.role))
    return result


@app.post("/projects", response_model=schemas.ProjectOut)
@limiter.limit("10/minute")
def create_project(request: Request, payload: schemas.ProjectCreate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    p = models.Project(name=payload.name, owner_id=current_user.id)
    db.add(p)
    db.flush()
    member = models.ProjectMember(project_id=p.id, user_id=current_user.id, role="owner")
    db.add(member)
    db.commit()
    db.refresh(p)
    return schemas.ProjectOut(id=p.id, name=p.name, role="owner")


@app.delete("/projects/{project_id}", status_code=204)
@limiter.limit("10/minute")
def delete_project(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    project = _require_owner(project_id, current_user, db)
    db.delete(project)
    db.commit()


# ==================== THREADS ====================

@app.get("/projects/{project_id}/threads", response_model=List[schemas.ThreadDetailOut])
@limiter.limit("60/minute")
def list_threads(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _get_user_project(project_id, current_user, db)
    threads = db.query(models.Thread).filter(models.Thread.project_id == project_id).all()
    result = []
    for t in threads:
        ch_count = db.query(func.count(models.Channel.id)).filter(models.Channel.thread_id == t.id).scalar()
        result.append(schemas.ThreadDetailOut(
            id=t.id, project_id=t.project_id, title=t.title, channel_count=ch_count,
        ))
    return result


@app.post("/projects/{project_id}/threads", response_model=schemas.ThreadOut)
@limiter.limit("20/minute")
def create_thread(request: Request, project_id: int, payload: schemas.ThreadCreate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _get_user_project(project_id, current_user, db)
    t = models.Thread(project_id=project_id, title=payload.title)
    db.add(t)
    db.commit()
    db.refresh(t)
    return t


@app.delete("/threads/{thread_id}", status_code=204)
@limiter.limit("10/minute")
def delete_thread(request: Request, thread_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread = db.get(models.Thread, thread_id)
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    _get_user_project(thread.project_id, current_user, db)
    db.delete(thread)
    db.commit()


# ==================== CHANNELS ====================

@app.get("/threads/{thread_id}/channels", response_model=List[schemas.ChannelDetailOut])
@limiter.limit("60/minute")
def list_channels(request: Request, thread_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread = db.get(models.Thread, thread_id)
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    _get_user_project(thread.project_id, current_user, db)
    channels = db.query(models.Channel).filter(models.Channel.thread_id == thread_id).all()
    result = []
    for ch in channels:
        count = db.query(func.count(models.Message.id)).filter(models.Message.channel_id == ch.id).scalar()
        last_msg = (
            db.query(models.Message.content)
            .filter(models.Message.channel_id == ch.id)
            .order_by(models.Message.created_at.desc())
            .first()
        )
        result.append(schemas.ChannelDetailOut(
            id=ch.id, thread_id=ch.thread_id, name=ch.name, type=ch.type,
            message_count=count,
            last_message=last_msg[0][:100] if last_msg else None,
        ))
    return result


@app.post("/threads/{thread_id}/channels", response_model=schemas.ChannelOut)
@limiter.limit("20/minute")
def create_channel(request: Request, thread_id: int, payload: schemas.ChannelCreate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread = db.get(models.Thread, thread_id)
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    _get_user_project(thread.project_id, current_user, db)
    ch = models.Channel(thread_id=thread_id, name=payload.name, type=payload.type)
    db.add(ch)
    db.commit()
    db.refresh(ch)
    return ch


@app.delete("/channels/{channel_id}", status_code=204)
@limiter.limit("10/minute")
def delete_channel(request: Request, channel_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    channel = db.get(models.Channel, channel_id)
    if not channel:
        raise HTTPException(status_code=404, detail="Channel not found")
    _get_user_project(channel.thread.project_id, current_user, db)
    db.delete(channel)
    db.commit()


# ==================== MESSAGES ====================

@app.get("/channels/{channel_id}/messages", response_model=List[schemas.MessageOut])
@limiter.limit("60/minute")
def list_messages(request: Request, channel_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    channel = db.get(models.Channel, channel_id)
    if not channel:
        raise HTTPException(status_code=404, detail="Channel not found")
    _get_user_project(channel.thread.project_id, current_user, db)
    return (
        db.query(models.Message)
        .filter(models.Message.channel_id == channel_id)
        .order_by(models.Message.created_at.asc())
        .all()
    )


@app.post("/channels/{channel_id}/messages", response_model=List[schemas.MessageOut])
@limiter.limit("30/minute")
def create_message(request: Request, channel_id: int, payload: schemas.MessageCreate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    channel = db.get(models.Channel, channel_id)
    if not channel:
        raise HTTPException(status_code=404, detail="Channel not found")
    _get_user_project(channel.thread.project_id, current_user, db)

    # Save the user message
    user_msg = models.Message(channel_id=channel_id, role="user", content=payload.content)
    db.add(user_msg)
    db.commit()
    db.refresh(user_msg)

    result = [user_msg]

    # If AI chat channel, generate auto-reply
    if channel.type == "ai_chat":
        if not openai_client:
            ai_msg = models.Message(
                channel_id=channel_id, role="assistant",
                content="AI is disabled. Set OPENAI_API_KEY in .env to enable.",
            )
            db.add(ai_msg)
            db.commit()
            db.refresh(ai_msg)
            result.append(ai_msg)
            return result

        # Build shared context from ALL channels across ALL threads in this project
        project_id = channel.thread.project_id
        project_threads = (
            db.query(models.Thread)
            .filter(models.Thread.project_id == project_id)
            .all()
        )
        context_parts = []
        for t in project_threads:
            thread_channels = (
                db.query(models.Channel)
                .filter(models.Channel.thread_id == t.id)
                .all()
            )
            for ch in thread_channels:
                if ch.id == channel_id:
                    continue  # current channel goes as chat history, not context
                ch_messages = (
                    db.query(models.Message)
                    .filter(models.Message.channel_id == ch.id)
                    .order_by(models.Message.created_at.asc())
                    .limit(50)
                    .all()
                )
                if ch_messages:
                    ch_type = "Notes" if ch.type == "note" else "AI Chat"
                    label = f"{t.title} > {ch_type}: {ch.name}"
                    context_parts.append(f"\n--- {label} ---")
                    for m in ch_messages:
                        context_parts.append(f"[{m.role}] {m.content}")

        shared_context = "\n".join(context_parts) if context_parts else ""

        system_prompt = (
            "You are a helpful project assistant embedded in a collaborative workspace. "
            "You have access to shared context from ALL threads and channels in this project.\n"
        )
        if shared_context:
            system_prompt += f"\nProject-wide context:\n{shared_context}\n"
        system_prompt += "\nRespond helpfully and concisely."

        # Build chat history from current channel
        chat_history = (
            db.query(models.Message)
            .filter(models.Message.channel_id == channel_id)
            .order_by(models.Message.created_at.asc())
            .all()
        )
        openai_messages = [{"role": "system", "content": system_prompt}]
        for m in chat_history:
            openai_messages.append({"role": m.role, "content": m.content})

        try:
            response = openai_client.chat.completions.create(
                model="gpt-4.1-mini",
                messages=openai_messages,
            )
            ai_content = response.choices[0].message.content
        except Exception:
            ai_content = "Sorry, I encountered an error. Please try again."

        ai_msg = models.Message(channel_id=channel_id, role="assistant", content=ai_content)
        db.add(ai_msg)
        db.commit()
        db.refresh(ai_msg)
        result.append(ai_msg)

    # Trigger insight extraction after message is saved
    project_id = channel.thread.project_id
    _extract_insights(project_id, db)

    return result


# ==================== INSIGHTS (Auto-Extraction) ====================

def _get_project_messages(project_id: int, db: Session, limit: int = 50):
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


def _extract_insights(project_id: int, db: Session):
    """Extract decisions, open questions, key facts, and contradictions from project messages."""
    if not openai_client:
        return

    messages = _get_project_messages(project_id, db, limit=50)
    if not messages:
        return

    # Get existing insight contents to avoid duplicates
    existing = db.query(models.Insight.content).filter(
        models.Insight.project_id == project_id
    ).all()
    existing_set = {row[0].lower().strip() for row in existing}

    # Get existing decisions for contradiction checking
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
            model="gpt-4.1-mini",
            messages=[
                {"role": "system", "content": "You extract structured project insights and detect contradictions with previous decisions."},
                {"role": "user", "content": prompt},
            ],
            response_format={"type": "json_object"},
        )
        parsed = json.loads(response.choices[0].message.content)
    except Exception:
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


@app.get("/projects/{project_id}/insights", response_model=schemas.InsightsResponse)
@limiter.limit("60/minute")
def get_insights(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _get_user_project(project_id, current_user, db)
    all_insights = (
        db.query(models.Insight)
        .filter(models.Insight.project_id == project_id)
        .order_by(models.Insight.created_at.desc())
        .all()
    )
    return schemas.InsightsResponse(
        decisions=[i for i in all_insights if i.type == "decision"],
        open_questions=[i for i in all_insights if i.type == "open_question"],
        key_facts=[i for i in all_insights if i.type == "key_fact"],
        contradictions=[i for i in all_insights if i.type == "contradiction"],
    )


@app.post("/projects/{project_id}/extract", response_model=schemas.InsightsResponse)
@limiter.limit("5/minute")
def extract_insights(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _get_user_project(project_id, current_user, db)
    if not openai_client:
        raise HTTPException(status_code=503, detail="AI feature is disabled.")
    _extract_insights(project_id, db)
    # Return updated insights
    all_insights = (
        db.query(models.Insight)
        .filter(models.Insight.project_id == project_id)
        .order_by(models.Insight.created_at.desc())
        .all()
    )
    return schemas.InsightsResponse(
        decisions=[i for i in all_insights if i.type == "decision"],
        open_questions=[i for i in all_insights if i.type == "open_question"],
        key_facts=[i for i in all_insights if i.type == "key_fact"],
        contradictions=[i for i in all_insights if i.type == "contradiction"],
    )


# ==================== ASK PROJECT ====================

@app.post("/projects/{project_id}/ask", response_model=schemas.AskResponse)
@limiter.limit("5/minute")
def ask_project(request: Request, project_id: int, payload: schemas.AskRequest, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not openai_client:
        raise HTTPException(
            status_code=503,
            detail="AI feature is disabled. Set OPENAI_API_KEY in .env to enable."
        )

    _get_user_project(project_id, current_user, db)

    # Get all messages across all channels in all threads for this project
    thread_ids = db.query(models.Thread.id).filter(models.Thread.project_id == project_id).subquery()
    channel_ids = db.query(models.Channel.id).filter(models.Channel.thread_id.in_(thread_ids)).subquery()
    messages = (
        db.query(models.Message)
        .filter(models.Message.channel_id.in_(channel_ids))
        .order_by(models.Message.created_at.asc())
        .limit(200)
        .all()
    )

    if not messages:
        return schemas.AskResponse(answer="This project has no messages yet.", citations=[])

    context = "\n".join(f"[Message {m.id}] {m.content}" for m in messages)

    system_prompt = (
        "You are a project assistant. You answer questions about a project "
        "using ONLY the messages provided below. Each message has an ID in brackets.\n\n"
        "Rules:\n"
        "- Only use information from the provided messages.\n"
        "- In your response, cite the message IDs you used.\n"
        "- If the answer cannot be found in the messages, say so.\n"
        '- Respond in JSON format: {"answer": "...", "citations": [id1, id2]}\n\n'
        f"Project messages:\n{context}"
    )

    try:
        response = openai_client.chat.completions.create(
            model="gpt-4.1-mini",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": payload.question},
            ],
            response_format={"type": "json_object"},
        )
    except Exception:
        raise HTTPException(
            status_code=502,
            detail="AI service is temporarily unavailable. Please try again later."
        )

    result = response.choices[0].message.content
    parsed = json.loads(result)

    return schemas.AskResponse(
        answer=parsed.get("answer", "No answer returned."),
        citations=parsed.get("citations", [])
    )


# ==================== SEARCH ====================

@app.get("/projects/{project_id}/search", response_model=List[schemas.SearchResultOut])
@limiter.limit("30/minute")
def search_messages(request: Request, project_id: int, q: str, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _get_user_project(project_id, current_user, db)
    if not q or len(q.strip()) < 2:
        return []
    term = f"%{q.strip()}%"
    thread_ids = db.query(models.Thread.id).filter(models.Thread.project_id == project_id).subquery()
    channel_ids = db.query(models.Channel.id).filter(models.Channel.thread_id.in_(thread_ids)).subquery()
    results = (
        db.query(models.Message)
        .filter(
            models.Message.channel_id.in_(channel_ids),
            models.Message.content.ilike(term),
        )
        .order_by(models.Message.created_at.desc())
        .limit(50)
        .all()
    )
    return [
        schemas.SearchResultOut(
            id=m.id, channel_id=m.channel_id, role=m.role,
            content=m.content, created_at=m.created_at,
        )
        for m in results
    ]


# ==================== MEMBERS ====================

@app.get("/projects/{project_id}/members", response_model=List[schemas.MemberOut])
@limiter.limit("60/minute")
def list_members(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _get_user_project(project_id, current_user, db)
    members = (
        db.query(models.ProjectMember)
        .filter(models.ProjectMember.project_id == project_id)
        .all()
    )
    result = []
    for m in members:
        user = db.get(models.User, m.user_id)
        result.append(schemas.MemberOut(
            id=m.id, user_id=m.user_id, email=user.email,
            role=m.role, joined_at=m.joined_at,
        ))
    return result


@app.post("/projects/{project_id}/members", response_model=schemas.MemberOut)
@limiter.limit("10/minute")
def invite_member(request: Request, project_id: int, payload: schemas.MemberInviteRequest, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_owner(project_id, current_user, db)
    target_user = db.query(models.User).filter(models.User.email == payload.email).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="No user found with that email")
    if target_user.id == current_user.id:
        raise HTTPException(status_code=400, detail="You are already the owner")
    existing = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == target_user.id,
        )
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail="User is already a member")
    member = models.ProjectMember(project_id=project_id, user_id=target_user.id, role="member")
    db.add(member)
    db.commit()
    db.refresh(member)
    return schemas.MemberOut(
        id=member.id, user_id=target_user.id, email=target_user.email,
        role=member.role, joined_at=member.joined_at,
    )


@app.delete("/projects/{project_id}/members/{member_id}", status_code=204)
@limiter.limit("10/minute")
def remove_member(request: Request, project_id: int, member_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_owner(project_id, current_user, db)
    member = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.id == member_id,
            models.ProjectMember.project_id == project_id,
        )
        .first()
    )
    if not member:
        raise HTTPException(status_code=404, detail="Member not found")
    if member.role == "owner":
        raise HTTPException(status_code=400, detail="Cannot remove the project owner")
    db.delete(member)
    db.commit()


# ==================== STARTUP ====================

@app.on_event("startup")
def backfill_memberships():
    """Create ProjectMember rows for existing projects that don't have them."""
    db = SessionLocal()
    try:
        projects = db.query(models.Project).all()
        for p in projects:
            if p.owner_id is None:
                continue
            existing = (
                db.query(models.ProjectMember)
                .filter(
                    models.ProjectMember.project_id == p.id,
                    models.ProjectMember.user_id == p.owner_id,
                )
                .first()
            )
            if not existing:
                db.add(models.ProjectMember(project_id=p.id, user_id=p.owner_id, role="owner"))
        db.commit()
    finally:
        db.close()
