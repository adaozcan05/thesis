import json

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from typing import List

from ..auth import get_current_user, get_db
from ..dependencies import _get_project_for_channel, limiter
from ..access import require_view, require_edit, load_user_grants
from ..services.ai_service import (
    openai_client, extract_insights,
    build_shared_context, build_system_prompt, build_openai_messages,
    AI_MODEL, get_ai_tools,
)
from ..services.tool_executor import ToolExecutionContext, execute_tool
from .. import models, schemas

router = APIRouter(tags=["messages"])


@router.get("/messages/{message_id}/context")
def get_message_context(request: Request, message_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    msg = db.get(models.Message, message_id)
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    channel, project, membership = _get_project_for_channel(msg.channel_id, current_user, db, "viewer")
    thread = db.get(models.Thread, channel.thread_id)
    # Titles of private threads/channels must not leak to members who can't see them
    require_view(channel, current_user, membership, parent_thread=thread, grants=load_user_grants(db, current_user.id))
    return {
        "id": msg.id,
        "channel_id": msg.channel_id,
        "thread_id": channel.thread_id,
        "thread_title": thread.title,
        "channel_name": channel.name,
    }


@router.get("/channels/{channel_id}/messages", response_model=List[schemas.MessageOut])
@limiter.limit("60/minute")
def list_messages(request: Request, channel_id: int, limit: int = 50, before: int | None = None, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    channel, project, membership = _get_project_for_channel(channel_id, current_user, db, "viewer")
    thread = db.get(models.Thread, channel.thread_id)
    grants = load_user_grants(db, current_user.id)
    require_view(channel, current_user, membership, parent_thread=thread, grants=grants)
    limit = min(limit, 100)
    query = db.query(models.Message).filter(models.Message.channel_id == channel_id)
    if before:
        query = query.filter(models.Message.id < before)
    msgs = query.order_by(models.Message.id.desc()).limit(limit).all()
    msgs.reverse()
    return msgs


@router.post("/channels/{channel_id}/messages", response_model=List[schemas.MessageOut])
@limiter.limit("30/minute")
def create_message(request: Request, channel_id: int, payload: schemas.MessageCreate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    channel, project, membership = _get_project_for_channel(channel_id, current_user, db, "editor")
    thread = db.get(models.Thread, channel.thread_id)
    grants = load_user_grants(db, current_user.id)
    require_edit(channel, current_user, membership, parent_thread=thread, grants=grants)

    user_msg = models.Message(channel_id=channel_id, role="user", content=payload.content, author_id=current_user.id)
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
        shared_context = build_shared_context(channel_id, project_id, db, user=current_user, membership=membership, grants=grants)
        system_prompt = build_system_prompt(shared_context)

        chat_history = (
            db.query(models.Message)
            .filter(models.Message.channel_id == channel_id)
            .order_by(models.Message.created_at.asc())
            .all()
        )
        openai_messages = build_openai_messages(system_prompt, chat_history)

        try:
            tools = get_ai_tools()
            tool_ctx = ToolExecutionContext(
                db=db, user=current_user,
                thread_id=channel.thread_id, project_id=project_id,
            )
            current_msgs = list(openai_messages)
            ai_content = ""

            for _ in range(5):
                response = openai_client.chat.completions.create(
                    model=AI_MODEL,
                    messages=current_msgs,
                    tools=tools,
                )
                msg = response.choices[0].message

                if msg.tool_calls:
                    current_msgs.append({
                        "role": "assistant",
                        "content": msg.content,
                        "tool_calls": [
                            {"id": tc.id, "type": "function", "function": {"name": tc.function.name, "arguments": tc.function.arguments}}
                            for tc in msg.tool_calls
                        ],
                    })
                    for tc in msg.tool_calls:
                        args = json.loads(tc.function.arguments)
                        tc_result = execute_tool(tc.function.name, args, tool_ctx)
                        current_msgs.append({"role": "tool", "tool_call_id": tc.id, "content": tc_result["result"]})
                    db.commit()
                else:
                    ai_content = msg.content or ""
                    break
            else:
                ai_content = ai_content or "I completed the requested actions."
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


def _message_for_change(message_id: int, current_user: models.User, db: Session):
    msg = db.get(models.Message, message_id)
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    channel, project, membership = _get_project_for_channel(msg.channel_id, current_user, db, "editor")
    thread = db.get(models.Thread, channel.thread_id)
    require_view(channel, current_user, membership, parent_thread=thread, grants=load_user_grants(db, current_user.id))
    return msg, membership


@router.patch("/messages/{message_id}", response_model=schemas.MessageOut)
def edit_message(request: Request, message_id: int, payload: schemas.MessageEdit, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    msg, membership = _message_for_change(message_id, current_user, db)
    if msg.role != "user" or msg.author_id != current_user.id:
        raise HTTPException(status_code=403, detail="You can only edit your own messages")
    msg.content = payload.content
    db.commit()
    db.refresh(msg)
    return msg


@router.delete("/messages/{message_id}", status_code=204)
def delete_message(request: Request, message_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    msg, membership = _message_for_change(message_id, current_user, db)
    is_admin = membership.role in ("owner", "admin")
    if not is_admin and not (msg.role == "user" and msg.author_id == current_user.id):
        raise HTTPException(status_code=403, detail="You can only delete your own messages")
    db.delete(msg)
    db.commit()


@router.post("/channels/{channel_id}/messages/stream")
@limiter.limit("30/minute")
def create_message_stream(request: Request, channel_id: int, payload: schemas.MessageCreate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    channel, project, membership = _get_project_for_channel(channel_id, current_user, db, "editor")
    thread = db.get(models.Thread, channel.thread_id)
    grants = load_user_grants(db, current_user.id)
    require_edit(channel, current_user, membership, parent_thread=thread, grants=grants)

    if channel.type != "ai_chat":
        raise HTTPException(status_code=400, detail="Streaming only for AI chat channels")

    user_msg = models.Message(channel_id=channel_id, role="user", content=payload.content, author_id=current_user.id)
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
    shared_context = build_shared_context(channel_id, project_id, db, user=current_user, membership=membership, grants=grants)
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

        tools = get_ai_tools()
        tool_ctx = ToolExecutionContext(
            db=db, user=current_user,
            thread_id=channel.thread_id, project_id=project_id,
        )
        current_messages = list(openai_messages)
        full_content = ""
        MAX_TOOL_ROUNDS = 5

        for _round in range(MAX_TOOL_ROUNDS):
            try:
                stream = openai_client.chat.completions.create(
                    model=AI_MODEL,
                    messages=current_messages,
                    tools=tools,
                    stream=True,
                )
            except Exception as e:
                print(f"OpenAI STREAM ERROR: {e}")
                full_content += "Sorry, I encountered an error. Please try again."
                yield f"data: {json.dumps({'type': 'chunk', 'content': 'Sorry, I encountered an error. Please try again.'})}\n\n"
                break

            round_content = ""
            tool_calls_acc = {}  # index -> {id, name, arguments}
            finish_reason = None

            for chunk in stream:
                choice = chunk.choices[0]
                delta = choice.delta
                if choice.finish_reason:
                    finish_reason = choice.finish_reason

                if delta.content:
                    round_content += delta.content
                    full_content += delta.content
                    yield f"data: {json.dumps({'type': 'chunk', 'content': delta.content})}\n\n"

                if delta.tool_calls:
                    for tc_delta in delta.tool_calls:
                        idx = tc_delta.index
                        if idx not in tool_calls_acc:
                            tool_calls_acc[idx] = {"id": "", "name": "", "arguments": ""}
                        if tc_delta.id:
                            tool_calls_acc[idx]["id"] = tc_delta.id
                        if tc_delta.function and tc_delta.function.name:
                            tool_calls_acc[idx]["name"] = tc_delta.function.name
                        if tc_delta.function and tc_delta.function.arguments:
                            tool_calls_acc[idx]["arguments"] += tc_delta.function.arguments

            # No tool calls — done
            if finish_reason != "tool_calls" or not tool_calls_acc:
                break

            # --- Execute tool calls ---
            sorted_calls = sorted(tool_calls_acc.items())

            # Notify frontend
            tool_summaries = []
            for _, tc in sorted_calls:
                try:
                    args = json.loads(tc["arguments"])
                    label = args.get("title", args.get("content", tc["name"]))
                except Exception:
                    label = tc["name"]
                tool_summaries.append({"tool": tc["name"], "label": label})
            yield f"data: {json.dumps({'type': 'tool_start', 'tools': tool_summaries})}\n\n"

            # Build assistant message for conversation history
            current_messages.append({
                "role": "assistant",
                "content": round_content or None,
                "tool_calls": [
                    {"id": tc["id"], "type": "function", "function": {"name": tc["name"], "arguments": tc["arguments"]}}
                    for _, tc in sorted_calls
                ],
            })

            # Execute and collect results
            tool_results = []
            for _, tc in sorted_calls:
                try:
                    args = json.loads(tc["arguments"])
                except json.JSONDecodeError:
                    args = {}
                result = execute_tool(tc["name"], args, tool_ctx)
                tool_results.append((tc["id"], tc["name"], result))
                yield f"data: {json.dumps({'type': 'tool_result', 'tool': tc['name'], 'success': result['success'], 'action_type': result['action_type'], 'data': result['data']})}\n\n"

            # Commit all tool changes
            try:
                db.commit()
            except Exception:
                db.rollback()
                yield f"data: {json.dumps({'type': 'tool_error', 'error': 'Failed to save changes'})}\n\n"
                full_content += "\n\nSorry, I was unable to save the changes."
                yield f"data: {json.dumps({'type': 'chunk', 'content': chr(10) + chr(10) + 'Sorry, I was unable to save the changes.'})}\n\n"
                break

            # Append tool results to conversation
            for tc_id, _tc_name, result in tool_results:
                current_messages.append({
                    "role": "tool",
                    "tool_call_id": tc_id,
                    "content": result["result"],
                })
            # Loop: OpenAI will now generate a text response

        ai_msg = models.Message(channel_id=channel_id, role="assistant", content=full_content)
        db.add(ai_msg)
        db.commit()
        db.refresh(ai_msg)

        yield f"data: {json.dumps({'type': 'ai_msg', 'message': schemas.MessageOut.model_validate(ai_msg).model_dump(mode='json')})}\n\n"
        yield "data: {\"type\": \"done\"}\n\n"

        extract_insights(project_id, db)

    return StreamingResponse(stream_response(), media_type="text/event-stream")
