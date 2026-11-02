from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import func
from sqlalchemy.orm import Session
from typing import List

from ..auth import get_current_user, get_db
from ..dependencies import _require_role
from .. import models, schemas

router = APIRouter(tags=["members"])


@router.get("/projects/{project_id}/members", response_model=List[schemas.MemberOut])
def list_members(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_role(project_id, current_user, db, "viewer")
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
            display_name=user.display_name,
            role=m.role, joined_at=m.joined_at,
        ))
    return result


@router.post("/projects/{project_id}/members", response_model=schemas.MemberOut)
def invite_member(request: Request, project_id: int, payload: schemas.MemberInviteRequest, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_role(project_id, current_user, db, "admin")
    target_user = db.query(models.User).filter(models.User.email == payload.email).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="No user found with that email")
    if target_user.id == current_user.id:
        raise HTTPException(status_code=400, detail="You are already a member")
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
    member = models.ProjectMember(project_id=project_id, user_id=target_user.id, role="editor")
    db.add(member)
    db.commit()
    db.refresh(member)
    return schemas.MemberOut(
        id=member.id, user_id=target_user.id, email=target_user.email,
        role=member.role, joined_at=member.joined_at,
    )


@router.patch("/projects/{project_id}/members/{member_id}/role")
def change_member_role(request: Request, project_id: int, member_id: int, payload: schemas.RoleUpdateRequest, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    project, my_membership = _require_role(project_id, current_user, db, "admin")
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
        raise HTTPException(status_code=400, detail="Cannot change the owner's role")
    if my_membership.role != "owner" and (payload.role == "admin" or member.role == "admin"):
        raise HTTPException(status_code=403, detail="Only the owner can promote or demote admins")
    member.role = payload.role
    db.commit()
    return {"detail": "Role updated"}


@router.delete("/projects/{project_id}/members/{member_id}", status_code=204)
def remove_member(request: Request, project_id: int, member_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    project, my_membership = _require_role(project_id, current_user, db, "admin")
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
    if member.role == "admin" and my_membership.role != "owner":
        raise HTTPException(status_code=403, detail="Only the owner can remove an admin")
    db.delete(member)
    db.commit()


@router.post("/projects/{project_id}/leave")
def leave_project(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    project, membership = _require_role(project_id, current_user, db, "viewer")
    if membership.role == "owner":
        raise HTTPException(status_code=400, detail="Owner cannot leave. Transfer ownership first.")
    db.delete(membership)
    db.commit()
    return {"detail": "Left project"}


@router.post("/projects/{project_id}/transfer")
def transfer_ownership(request: Request, project_id: int, payload: schemas.TransferOwnershipRequest, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    project, my_membership = _require_role(project_id, current_user, db, "owner")
    target_membership = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == payload.user_id,
        )
        .first()
    )
    if not target_membership:
        raise HTTPException(status_code=404, detail="Target user is not a member")
    if target_membership.user_id == current_user.id:
        raise HTTPException(status_code=400, detail="Already the owner")
    my_membership.role = "admin"
    target_membership.role = "owner"
    project.owner_id = payload.user_id
    db.commit()
    return {"detail": "Ownership transferred"}


@router.get("/users/search", response_model=List[schemas.UserSearchOut])
def search_users(request: Request, q: str, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    """People you share a fund with whose email matches, plus anyone whose email you type exactly.
    Partial matches across all users would let anyone harvest every registered email."""
    q = (q or "").strip()
    if len(q) < 2:
        return []
    my_funds = db.query(models.ProjectMember.project_id).filter(models.ProjectMember.user_id == current_user.id)
    colleagues = (
        db.query(models.User)
        .join(models.ProjectMember, models.ProjectMember.user_id == models.User.id)
        .filter(models.ProjectMember.project_id.in_(my_funds), models.User.email.ilike(f"%{q}%"))
        .distinct().limit(10).all()
    )
    exact = db.query(models.User).filter(func.lower(models.User.email) == q.lower()).first()
    users = colleagues + ([exact] if exact and exact not in colleagues else [])
    return [schemas.UserSearchOut(id=u.id, email=u.email, display_name=u.display_name) for u in users]
