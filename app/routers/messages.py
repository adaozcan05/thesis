import json

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from typing import List

from ..auth import get_current_user, get_db
from ..dependencies import _get_project_for_channel
from ..services.ai_service import (
    openai_client, extract_insights,
    build_shared_context, build_system_prompt, build_openai_messages,
    AI_MODEL,
)
from .. import models, schemas

router = APIRouter(tags=["messages"])


@router.get("/messages/{message_id}/context")
def get_message_context(request: Request, message_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    msg = db.get(models.Message, message_id)
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    channel = db.get(models.Channel, msg.channel_id)
    thread = db.get(models.Thread, channel.thread_id)
    membership = db.query(models.ProjectMember).filter(
        models.ProjectMember.project_id == thread.project_id,
        models.ProjectMember.user_id == current_user.id,
    ).first()
    if not membership:
        raise HTTPException(status_code=403, detail="Access denied")
    return {
        "id": msg.id,
        "channel_id": msg.channel_id,
        "thread_id": channel.thread_id,
        "thread_title": thread.title,
        "channel_name": channel.name,
    }


@router.get("/channels/{channel_id}/messages", response_model=List[schemas.MessageOut])
def list_messages(request: Request, channel_id: int, limit: int = 50, before: int | None = None, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    channel, project, membership = _get_project_for_channel(channel_id, current_user, db, "viewer")
    limit = min(limit, 100)
    query = db.query(models.Message).filter(models.Message.channel_id == channel_id)
    if before:
        query = query.filter(models.Message.id < before)
    msgs = query.order_by(models.Message.id.desc()).limit(limit).all()
    msgs.reverse()
    return msgs


@router.post("/channels/{channel_id}/messages", response_model=List[schemas.MessageOut])
def create_message(request: Request, channel_id: int, payload: schemas.MessageCreate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    channel, project, membership = _get_project_for_channel(channel_id, current_user, db, "editor")

    user_msg = models.Message(channel_id=channel_id, role="user", content=payload.content)
    db.add(user_msg)
    db.commit()
    db.refresh(user_msg)

    result = [user_msg]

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

        project_id = channel.thread.project_id
        shared_context = build_shared_context(channel_id, project_id, db)
        system_prompt = build_system_prompt(shared_context)

        chat_history = (
            db.query(models.Message)
            .filter(models.Message.channel_id == channel_id)
            .order_by(models.Message.created_at.asc())
            .all()
        )
        openai_messages = build_openai_messages(system_prompt, chat_history)

        try:
            response = openai_client.chat.completions.create(
                model=AI_MODEL,
                messages=openai_messages,
            )
            ai_content = response.choices[0].message.content
        except Exception as e:
            print(f"OpenAI ERROR: {e}")
            ai_content = "Sorry, I encountered an error. Please try again."

        ai_msg = models.Message(channel_id=channel_id, role="assistant", content=ai_content)
        db.add(ai_msg)
        db.commit()
        db.refresh(ai_msg)
        result.append(ai_msg)

    project_id = channel.thread.project_id
    extract_insights(project_id, db)

    return result


@router.patch("/messages/{message_id}", response_model=schemas.MessageOut)
def edit_message(request: Request, message_id: int, payload: schemas.MessageEdit, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    msg = db.get(models.Message, message_id)
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    channel, project, membership = _get_project_for_channel(msg.channel_id, current_user, db, "editor")
    if msg.role != "user":
        raise HTTPException(status_code=403, detail="Can only edit your own messages")
    msg.content = payload.content
    db.commit()
    db.refresh(msg)
    return msg


@router.delete("/messages/{message_id}", status_code=204)
def delete_message(request: Request, message_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    msg = db.get(models.Message, message_id)
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    channel, project, membership = _get_project_for_channel(msg.channel_id, current_user, db, "editor")
    db.delete(msg)
    db.commit()


@router.post("/channels/{channel_id}/messages/stream")
def create_message_stream(request: Request, channel_id: int, payload: schemas.MessageCreate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    channel, project, membership = _get_project_for_channel(channel_id, current_user, db, "editor")

    if channel.type != "ai_chat":
        raise HTTPException(status_code=400, detail="Streaming only for AI chat channels")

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

    project_id = channel.thread.project_id
    shared_context = build_shared_context(channel_id, project_id, db)
    system_prompt = build_system_prompt(shared_context)

    chat_history = (
        db.query(models.Message)
        .filter(models.Message.channel_id == channel_id)
        .order_by(models.Message.created_at.asc())
        .all()
    )
    openai_messages = build_openai_messages(system_prompt, chat_history)

    def stream_response():
        yield f"data: {json.dumps({'type': 'user_msg', 'message': schemas.MessageOut.model_validate(user_msg).model_dump(mode='json')})}\n\n"

        full_content = ""
        try:
            stream = openai_client.chat.completions.create(
                model=AI_MODEL,
                messages=openai_messages,
                stream=True,
            )
            for chunk in stream:
                delta = chunk.choices[0].delta
                if delta.content:
                    full_content += delta.content
                    yield f"data: {json.dumps({'type': 'chunk', 'content': delta.content})}\n\n"
        except Exception as e:
            print(f"OpenAI STREAM ERROR: {e}")
            full_content = "Sorry, I encountered an error. Please try again."
            yield f"data: {json.dumps({'type': 'chunk', 'content': full_content})}\n\n"

        ai_msg = models.Message(channel_id=channel_id, role="assistant", content=full_content)
        db.add(ai_msg)
        db.commit()
        db.refresh(ai_msg)

        yield f"data: {json.dumps({'type': 'ai_msg', 'message': schemas.MessageOut.model_validate(ai_msg).model_dump(mode='json')})}\n\n"
        yield "data: {\"type\": \"done\"}\n\n"

        extract_insights(project_id, db)

    return StreamingResponse(stream_response(), media_type="text/event-stream")
