import os
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile, File
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from ..auth import get_current_user, get_db
from ..dependencies import _get_project_for_channel, limiter
from ..access import require_view, require_edit, load_user_grants
from .. import models, schemas

router = APIRouter(tags=["attachments"])

UPLOAD_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)
MAX_FILE_SIZE = 10 * 1024 * 1024  # 10MB
ALLOWED_TYPES = {
    "image/jpeg", "image/png", "image/gif", "image/webp",
    "application/pdf", "text/plain", "text/csv",
    "application/json", "application/zip",
}


@router.post("/channels/{channel_id}/upload", response_model=schemas.AttachmentOut)
@limiter.limit("20/minute")
async def upload_file(request: Request, channel_id: int, file: UploadFile = File(...), current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    channel, project, membership = _get_project_for_channel(channel_id, current_user, db, "editor")
    require_edit(channel, current_user, membership, parent_thread=channel.thread, grants=load_user_grants(db, current_user.id))

    if file.content_type not in ALLOWED_TYPES:
        raise HTTPException(status_code=400, detail=f"File type not allowed: {file.content_type}")

    contents = await file.read()
    if len(contents) > MAX_FILE_SIZE:
        raise HTTPException(status_code=400, detail="File too large (max 10MB)")

    user_msg = models.Message(channel_id=channel_id, role="user", content=f"[Attached: {file.filename}]", author_id=current_user.id)
    db.add(user_msg)
    db.flush()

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


@router.get("/attachments/{attachment_id}")
def download_attachment(request: Request, attachment_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    attachment = db.get(models.Attachment, attachment_id)
    if not attachment:
        raise HTTPException(status_code=404, detail="Attachment not found")
    msg = db.get(models.Message, attachment.message_id)
    channel, project, membership = _get_project_for_channel(msg.channel_id, current_user, db, "viewer")
    # Being in the fund isn't enough: the file's channel must be visible to this user
    require_view(channel, current_user, membership, parent_thread=channel.thread, grants=load_user_grants(db, current_user.id))

    file_path = os.path.join(UPLOAD_DIR, attachment.storage_path)
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="File not found on disk")
    return FileResponse(file_path, filename=attachment.filename, media_type=attachment.content_type)
