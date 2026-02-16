import json
import os
import sys
from datetime import datetime

from dotenv import load_dotenv

load_dotenv()

import uuid

from fastapi import FastAPI, Depends, HTTPException, Request, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse, FileResponse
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


@app.patch("/projects/{project_id}", response_model=schemas.ProjectOut)
@limiter.limit("20/minute")
def rename_project(request: Request, project_id: int, payload: schemas.ProjectRename, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    project = _require_owner(project_id, current_user, db)
    project.name = payload.name
    db.commit()
    db.refresh(project)
    return schemas.ProjectOut(id=project.id, name=project.name, role="owner")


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


@app.patch("/threads/{thread_id}", response_model=schemas.ThreadOut)
@limiter.limit("20/minute")
def rename_thread(request: Request, thread_id: int, payload: schemas.ThreadRename, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread = db.get(models.Thread, thread_id)
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    _get_user_project(thread.project_id, current_user, db)
    thread.title = payload.title
    db.commit()
    db.refresh(thread)
    return thread


@app.delete("/threads/{thread_id}", status_code=204)
@limiter.limit("10/minute")
def delete_thread(request: Request, thread_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread = db.get(models.Thread, thread_id)
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    _get_user_project(thread.project_id, current_user, db)
    db.delete(thread)
    db.commit()


@app.post("/threads/{thread_id}/summarize", response_model=schemas.ThreadSummaryResponse)
@limiter.limit("10/minute")
def summarize_thread(request: Request, thread_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread = db.get(models.Thread, thread_id)
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    _get_user_project(thread.project_id, current_user, db)
    if not openai_client:
        raise HTTPException(status_code=503, detail="AI features are disabled")
    channels = db.query(models.Channel).filter(models.Channel.thread_id == thread_id).all()
    documents = db.query(models.Document).filter(models.Document.thread_id == thread_id).all()
    sticky_notes = db.query(models.StickyNote).filter(models.StickyNote.thread_id == thread_id).all()
    tasks = db.query(models.Task).filter(models.Task.thread_id == thread_id).all()
    context_parts = [f"Thread: {thread.title}"]
    for ch in channels:
        msgs = db.query(models.Message).filter(models.Message.channel_id == ch.id).order_by(models.Message.created_at.desc()).limit(20).all()
        if msgs:
            context_parts.append(f"\nChat '{ch.name}':")
            for m in reversed(msgs):
                context_parts.append(f"  [{m.role}]: {m.content[:200]}")
    for doc in documents:
        context_parts.append(f"\nDocument '{doc.title}': {doc.content[:300]}")
    for note in sticky_notes:
        context_parts.append(f"\nSticky note: {note.content[:200]}")
    for task in tasks:
        status = "done" if task.done else "pending"
        context_parts.append(f"\nTask [{status}]: {task.title}")
    context = "\n".join(context_parts)
    resp = openai_client.chat.completions.create(
        model="gpt-4.1-mini",
        messages=[
            {"role": "system", "content": "Summarize this project thread concisely. Include key points, decisions, and status. Keep it under 200 words."},
            {"role": "user", "content": context},
        ],
        max_tokens=400,
    )
    return schemas.ThreadSummaryResponse(summary=resp.choices[0].message.content)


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


@app.patch("/channels/{channel_id}", response_model=schemas.ChannelOut)
@limiter.limit("20/minute")
def rename_channel(request: Request, channel_id: int, payload: schemas.ChannelRename, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    channel = db.get(models.Channel, channel_id)
    if not channel:
        raise HTTPException(status_code=404, detail="Channel not found")
    _get_user_project(channel.thread.project_id, current_user, db)
    channel.name = payload.name
    db.commit()
    db.refresh(channel)
    return channel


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
def list_messages(request: Request, channel_id: int, limit: int = 50, before: int | None = None, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    channel = db.get(models.Channel, channel_id)
    if not channel:
        raise HTTPException(status_code=404, detail="Channel not found")
    _get_user_project(channel.thread.project_id, current_user, db)
    limit = min(limit, 100)
    query = db.query(models.Message).filter(models.Message.channel_id == channel_id)
    if before:
        query = query.filter(models.Message.id < before)
    # Get latest N messages (order desc, then reverse)
    msgs = query.order_by(models.Message.id.desc()).limit(limit).all()
    msgs.reverse()
    return msgs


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


@app.patch("/messages/{message_id}", response_model=schemas.MessageOut)
@limiter.limit("30/minute")
def edit_message(request: Request, message_id: int, payload: schemas.MessageEdit, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    msg = db.get(models.Message, message_id)
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    channel = db.get(models.Channel, msg.channel_id)
    _get_user_project(channel.thread.project_id, current_user, db)
    if msg.role != "user":
        raise HTTPException(status_code=403, detail="Can only edit your own messages")
    msg.content = payload.content
    db.commit()
    db.refresh(msg)
    return msg


@app.delete("/messages/{message_id}", status_code=204)
@limiter.limit("30/minute")
def delete_message(request: Request, message_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    msg = db.get(models.Message, message_id)
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    channel = db.get(models.Channel, msg.channel_id)
    _get_user_project(channel.thread.project_id, current_user, db)
    db.delete(msg)
    db.commit()


@app.post("/channels/{channel_id}/messages/stream")
@limiter.limit("30/minute")
def create_message_stream(request: Request, channel_id: int, payload: schemas.MessageCreate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    channel = db.get(models.Channel, channel_id)
    if not channel:
        raise HTTPException(status_code=404, detail="Channel not found")
    _get_user_project(channel.thread.project_id, current_user, db)

    if channel.type != "ai_chat":
        raise HTTPException(status_code=400, detail="Streaming only for AI chat channels")

    # Save user message
    user_msg = models.Message(channel_id=channel_id, role="user", content=payload.content)
    db.add(user_msg)
    db.commit()
    db.refresh(user_msg)

    if not openai_client:
        ai_msg = models.Message(
            channel_id=channel_id, role="assistant",
            content="AI is disabled. Set OPENAI_API_KEY in .env to enable.",
        )
        db.add(ai_msg)
        db.commit()
        db.refresh(ai_msg)

        def no_ai_stream():
            yield f"data: {json.dumps({'type': 'user_msg', 'message': schemas.MessageOut.model_validate(user_msg).model_dump(mode='json')})}\n\n"
            yield f"data: {json.dumps({'type': 'ai_msg', 'message': schemas.MessageOut.model_validate(ai_msg).model_dump(mode='json')})}\n\n"
            yield "data: {\"type\": \"done\"}\n\n"

        return StreamingResponse(no_ai_stream(), media_type="text/event-stream")

    # Build shared context
    project_id = channel.thread.project_id
    project_threads = db.query(models.Thread).filter(models.Thread.project_id == project_id).all()
    context_parts = []
    for t in project_threads:
        thread_channels = db.query(models.Channel).filter(models.Channel.thread_id == t.id).all()
        for ch in thread_channels:
            if ch.id == channel_id:
                continue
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

    chat_history = (
        db.query(models.Message)
        .filter(models.Message.channel_id == channel_id)
        .order_by(models.Message.created_at.asc())
        .all()
    )
    openai_messages = [{"role": "system", "content": system_prompt}]
    for m in chat_history:
        openai_messages.append({"role": m.role, "content": m.content})

    def stream_response():
        yield f"data: {json.dumps({'type': 'user_msg', 'message': schemas.MessageOut.model_validate(user_msg).model_dump(mode='json')})}\n\n"

        full_content = ""
        try:
            stream = openai_client.chat.completions.create(
                model="gpt-4.1-mini",
                messages=openai_messages,
                stream=True,
            )
            for chunk in stream:
                delta = chunk.choices[0].delta
                if delta.content:
                    full_content += delta.content
                    yield f"data: {json.dumps({'type': 'chunk', 'content': delta.content})}\n\n"
        except Exception:
            full_content = "Sorry, I encountered an error. Please try again."
            yield f"data: {json.dumps({'type': 'chunk', 'content': full_content})}\n\n"

        # Save the complete AI message
        ai_msg = models.Message(channel_id=channel_id, role="assistant", content=full_content)
        db.add(ai_msg)
        db.commit()
        db.refresh(ai_msg)

        yield f"data: {json.dumps({'type': 'ai_msg', 'message': schemas.MessageOut.model_validate(ai_msg).model_dump(mode='json')})}\n\n"
        yield "data: {\"type\": \"done\"}\n\n"

        # Extract insights after streaming completes
        _extract_insights(project_id, db)

    return StreamingResponse(stream_response(), media_type="text/event-stream")


# ==================== ATTACHMENTS ====================

UPLOAD_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)
MAX_FILE_SIZE = 10 * 1024 * 1024  # 10MB
ALLOWED_TYPES = {
    "image/jpeg", "image/png", "image/gif", "image/webp",
    "application/pdf", "text/plain", "text/csv",
    "application/json", "application/zip",
}


@app.post("/channels/{channel_id}/upload", response_model=schemas.AttachmentOut)
@limiter.limit("20/minute")
async def upload_file(request: Request, channel_id: int, file: UploadFile = File(...), current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    channel = db.get(models.Channel, channel_id)
    if not channel:
        raise HTTPException(status_code=404, detail="Channel not found")
    _get_user_project(channel.thread.project_id, current_user, db)

    if file.content_type not in ALLOWED_TYPES:
        raise HTTPException(status_code=400, detail=f"File type not allowed: {file.content_type}")

    contents = await file.read()
    if len(contents) > MAX_FILE_SIZE:
        raise HTTPException(status_code=400, detail="File too large (max 10MB)")

    # Create a user message for the attachment
    user_msg = models.Message(channel_id=channel_id, role="user", content=f"[Attached: {file.filename}]")
    db.add(user_msg)
    db.flush()

    # Save file
    ext = os.path.splitext(file.filename)[1] if file.filename else ""
    stored_name = f"{uuid.uuid4().hex}{ext}"
    file_path = os.path.join(UPLOAD_DIR, stored_name)
    with open(file_path, "wb") as f:
        f.write(contents)

    attachment = models.Attachment(
        message_id=user_msg.id,
        filename=file.filename or "unnamed",
        content_type=file.content_type or "application/octet-stream",
        size=len(contents),
        storage_path=stored_name,
    )
    db.add(attachment)
    db.commit()
    db.refresh(attachment)
    return attachment


@app.get("/attachments/{attachment_id}")
@limiter.limit("60/minute")
def download_attachment(request: Request, attachment_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    attachment = db.get(models.Attachment, attachment_id)
    if not attachment:
        raise HTTPException(status_code=404, detail="Attachment not found")
    msg = db.get(models.Message, attachment.message_id)
    channel = db.get(models.Channel, msg.channel_id)
    _get_user_project(channel.thread.project_id, current_user, db)

    file_path = os.path.join(UPLOAD_DIR, attachment.storage_path)
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="File not found on disk")
    return FileResponse(file_path, filename=attachment.filename, media_type=attachment.content_type)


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


# ==================== ACTIVITY FEED ====================

@app.get("/projects/{project_id}/activity", response_model=List[schemas.ActivityItem])
@limiter.limit("30/minute")
def get_activity(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _get_user_project(project_id, current_user, db)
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


# ==================== EXPORT ====================

@app.get("/projects/{project_id}/export")
@limiter.limit("5/minute")
def export_project(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    project = _get_user_project(project_id, current_user, db)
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

    # Add insights
    insights = db.query(models.Insight).filter(models.Insight.project_id == project_id).all()
    export_data["insights"] = [
        {"type": i.type, "content": i.content, "created_at": i.created_at.isoformat()}
        for i in insights
    ]

    return JSONResponse(
        content=export_data,
        headers={"Content-Disposition": f'attachment; filename="project-{project.id}-export.json"'},
    )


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


# ==================== DASHBOARD STATS ====================

@app.get("/dashboard/stats", response_model=schemas.DashboardStats)
@limiter.limit("60/minute")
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


# ==================== BOARD ====================

@app.get("/projects/{project_id}/board", response_model=schemas.BoardOut)
@limiter.limit("60/minute")
def get_board(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _get_user_project(project_id, current_user, db)
    threads = db.query(models.Thread).filter(models.Thread.project_id == project_id).all()
    result = []
    for t in threads:
        channels = db.query(models.Channel).filter(models.Channel.thread_id == t.id).all()
        chats = []
        for ch in channels:
            count = db.query(func.count(models.Message.id)).filter(models.Message.channel_id == ch.id).scalar()
            last_msg = (
                db.query(models.Message.content)
                .filter(models.Message.channel_id == ch.id)
                .order_by(models.Message.created_at.desc())
                .first()
            )
            chats.append(schemas.ChannelDetailOut(
                id=ch.id, thread_id=ch.thread_id, name=ch.name, type=ch.type,
                message_count=count,
                last_message=last_msg[0][:100] if last_msg else None,
            ))
        documents = db.query(models.Document).filter(models.Document.thread_id == t.id).order_by(models.Document.position).all()
        sticky_notes = db.query(models.StickyNote).filter(models.StickyNote.thread_id == t.id).order_by(models.StickyNote.position).all()
        raw_tasks = db.query(models.Task).filter(models.Task.thread_id == t.id).order_by(models.Task.position).all()
        task_outs = []
        for task in raw_tasks:
            email = task.assignee.email if task.assignee else None
            task_outs.append(schemas.TaskOut(
                **{c.name: getattr(task, c.name) for c in task.__table__.columns},
                assignee_email=email,
            ))
        result.append(schemas.BoardThreadOut(
            id=t.id, title=t.title,
            chats=chats, documents=documents,
            sticky_notes=sticky_notes, tasks=task_outs,
        ))
    return schemas.BoardOut(threads=result)


# ==================== STICKY NOTES ====================

@app.post("/threads/{thread_id}/sticky-notes", response_model=schemas.StickyNoteOut)
@limiter.limit("30/minute")
def create_sticky_note(request: Request, thread_id: int, payload: schemas.StickyNoteCreate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread = db.get(models.Thread, thread_id)
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    _get_user_project(thread.project_id, current_user, db)
    note = models.StickyNote(thread_id=thread_id, content=payload.content, color=payload.color)
    db.add(note)
    db.commit()
    db.refresh(note)
    return note


@app.patch("/sticky-notes/{note_id}", response_model=schemas.StickyNoteOut)
@limiter.limit("30/minute")
def update_sticky_note(request: Request, note_id: int, payload: schemas.StickyNoteUpdate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    note = db.get(models.StickyNote, note_id)
    if not note:
        raise HTTPException(status_code=404, detail="Sticky note not found")
    _get_user_project(note.thread.project_id, current_user, db)
    if payload.content is not None:
        note.content = payload.content
    if payload.color is not None:
        note.color = payload.color
    db.commit()
    db.refresh(note)
    return note


@app.delete("/sticky-notes/{note_id}", status_code=204)
@limiter.limit("30/minute")
def delete_sticky_note(request: Request, note_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    note = db.get(models.StickyNote, note_id)
    if not note:
        raise HTTPException(status_code=404, detail="Sticky note not found")
    _get_user_project(note.thread.project_id, current_user, db)
    db.delete(note)
    db.commit()


# ==================== TASKS ====================

@app.post("/threads/{thread_id}/tasks", response_model=schemas.TaskOut)
@limiter.limit("30/minute")
def create_task(request: Request, thread_id: int, payload: schemas.TaskCreate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread = db.get(models.Thread, thread_id)
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    _get_user_project(thread.project_id, current_user, db)
    task = models.Task(thread_id=thread_id, title=payload.title, due_date=payload.due_date, assignee_id=payload.assignee_id)
    db.add(task)
    db.commit()
    db.refresh(task)
    email = task.assignee.email if task.assignee else None
    return schemas.TaskOut(**{c.name: getattr(task, c.name) for c in task.__table__.columns}, assignee_email=email)


@app.patch("/tasks/{task_id}", response_model=schemas.TaskOut)
@limiter.limit("30/minute")
def update_task(request: Request, task_id: int, payload: schemas.TaskUpdate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    task = db.get(models.Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    _get_user_project(task.thread.project_id, current_user, db)
    if payload.title is not None:
        task.title = payload.title
    if payload.done is not None:
        task.done = payload.done
    if payload.due_date is not None:
        task.due_date = payload.due_date
    if payload.assignee_id is not None:
        task.assignee_id = payload.assignee_id
    db.commit()
    db.refresh(task)
    email = task.assignee.email if task.assignee else None
    return schemas.TaskOut(**{c.name: getattr(task, c.name) for c in task.__table__.columns}, assignee_email=email)


@app.delete("/tasks/{task_id}", status_code=204)
@limiter.limit("30/minute")
def delete_task(request: Request, task_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    task = db.get(models.Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    _get_user_project(task.thread.project_id, current_user, db)
    db.delete(task)
    db.commit()


# ==================== DOCUMENTS ====================

@app.post("/threads/{thread_id}/documents", response_model=schemas.DocumentOut)
@limiter.limit("30/minute")
def create_document(request: Request, thread_id: int, payload: schemas.DocumentCreate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread = db.get(models.Thread, thread_id)
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    _get_user_project(thread.project_id, current_user, db)
    doc = models.Document(thread_id=thread_id, title=payload.title)
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return doc


@app.get("/documents/{document_id}", response_model=schemas.DocumentOut)
@limiter.limit("60/minute")
def get_document(request: Request, document_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = db.get(models.Document, document_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    _get_user_project(doc.thread.project_id, current_user, db)
    return doc


@app.patch("/documents/{document_id}", response_model=schemas.DocumentOut)
@limiter.limit("60/minute")
def update_document(request: Request, document_id: int, payload: schemas.DocumentUpdate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = db.get(models.Document, document_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    _get_user_project(doc.thread.project_id, current_user, db)
    if payload.title is not None:
        doc.title = payload.title
    if payload.content is not None:
        doc.content = payload.content
    doc.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(doc)
    return doc


@app.delete("/documents/{document_id}", status_code=204)
@limiter.limit("30/minute")
def delete_document(request: Request, document_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = db.get(models.Document, document_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    _get_user_project(doc.thread.project_id, current_user, db)
    db.delete(doc)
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
