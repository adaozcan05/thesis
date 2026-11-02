import uuid
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session
from typing import List

from ..auth import get_current_user, get_db
from ..dependencies import _require_role, limiter
from .. import models, schemas

router = APIRouter(tags=["invites"])


@router.post("/projects/{project_id}/invites", response_model=schemas.InviteOut)
def create_invite(request: Request, project_id: int, payload: schemas.InviteCreateRequest, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_role(project_id, current_user, db, "admin")
    target = db.query(models.User).filter(models.User.email == payload.email).first()
    if target:
        existing_member = (
            db.query(models.ProjectMember)
            .filter(models.ProjectMember.project_id == project_id, models.ProjectMember.user_id == target.id)
            .first()
        )
        if existing_member:
            raise HTTPException(status_code=409, detail="User is already a member")
    existing_invite = (
        db.query(models.ProjectInvite)
        .filter(
            models.ProjectInvite.project_id == project_id,
            models.ProjectInvite.email == payload.email,
            models.ProjectInvite.status == "pending",
        )
        .first()
    )
    if existing_invite:
        raise HTTPException(status_code=409, detail="Invite already pending for this email")
    invite = models.ProjectInvite(
        project_id=project_id,
        email=payload.email,
        role=payload.role,
        token=uuid.uuid4().hex,
        invited_by=current_user.id,
        expires_at=datetime.utcnow() + timedelta(days=7),
    )
    db.add(invite)
    db.commit()
    db.refresh(invite)
    return invite


@router.get("/projects/{project_id}/invites", response_model=List[schemas.InviteOut])
def list_invites(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_role(project_id, current_user, db, "admin")
    invites = (
        db.query(models.ProjectInvite)
        .filter(models.ProjectInvite.project_id == project_id, models.ProjectInvite.status == "pending")
        .order_by(models.ProjectInvite.created_at.desc())
        .all()
    )
    return invites


@router.delete("/projects/{project_id}/invites/{invite_id}", status_code=204)
def revoke_invite(request: Request, project_id: int, invite_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_role(project_id, current_user, db, "admin")
    invite = (
        db.query(models.ProjectInvite)
        .filter(models.ProjectInvite.id == invite_id, models.ProjectInvite.project_id == project_id)
        .first()
    )
    if not invite:
        raise HTTPException(status_code=404, detail="Invite not found")
    db.delete(invite)
    db.commit()


@router.get("/invites/{token}", response_model=schemas.InvitePublicOut)
def get_invite_info(request: Request, token: str, db: Session = Depends(get_db)):
    """Public endpoint — returns invite info without requiring auth."""
    invite = db.query(models.ProjectInvite).filter(models.ProjectInvite.token == token).first()
    if not invite:
        raise HTTPException(status_code=404, detail="Invite not found")
    if invite.status != "pending":
        raise HTTPException(status_code=400, detail=f"Invite is {invite.status}")
    if invite.expires_at < datetime.utcnow():
        invite.status = "expired"
        db.commit()
        raise HTTPException(status_code=400, detail="Invite has expired")
    project = db.get(models.Project, invite.project_id)
    inviter = db.get(models.User, invite.invited_by) if invite.invited_by else None
    return schemas.InvitePublicOut(
        project_name=project.name if project else "Unknown",
        role=invite.role,
        invited_by_email=inviter.email if inviter else None,
        expires_at=invite.expires_at,
        status=invite.status,
    )


@router.post("/invites/{token}/accept")
@limiter.limit("10/minute")
def accept_invite(request: Request, token: str, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    invite = db.query(models.ProjectInvite).filter(models.ProjectInvite.token == token).first()
    if not invite:
        raise HTTPException(status_code=404, detail="Invite not found")
    if invite.status != "pending":
        raise HTTPException(status_code=400, detail=f"Invite is {invite.status}")
    if invite.expires_at < datetime.utcnow():
        invite.status = "expired"
        db.commit()
        raise HTTPException(status_code=400, detail="Invite has expired")
    if invite.email.strip().lower() != current_user.email.strip().lower():
        # A forwarded or leaked invite link must not let someone else join
        raise HTTPException(status_code=403, detail=f"This invite was sent to {invite.email}. Log in with that address to accept it.")
    existing = (
        db.query(models.ProjectMember)
        .filter(models.ProjectMember.project_id == invite.project_id, models.ProjectMember.user_id == current_user.id)
        .first()
    )
    if existing:
        invite.status = "accepted"
        db.commit()
        return {"detail": "Already a member", "project_id": invite.project_id}
    member = models.ProjectMember(project_id=invite.project_id, user_id=current_user.id, role=invite.role)
    db.add(member)
    invite.status = "accepted"
    db.commit()
    return {"detail": "Invite accepted", "project_id": invite.project_id}


@router.post("/invites/{token}/decline")
def decline_invite(request: Request, token: str, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    invite = db.query(models.ProjectInvite).filter(models.ProjectInvite.token == token).first()
    if not invite:
        raise HTTPException(status_code=404, detail="Invite not found")
    if invite.status != "pending":
        raise HTTPException(status_code=400, detail=f"Invite is {invite.status}")
    invite.status = "declined"
    db.commit()
    return {"detail": "Invite declined"}
