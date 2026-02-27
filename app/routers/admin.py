from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import func
from sqlalchemy.orm import Session
from typing import List

from ..auth import get_db, require_global_admin
from .. import models, schemas

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/users", response_model=List[schemas.AdminUserOut])
def admin_list_users(request: Request, q: str = "", current_user: models.User = Depends(require_global_admin), db: Session = Depends(get_db)):
    query = db.query(models.User)
    if q and len(q.strip()) >= 2:
        query = query.filter(models.User.email.ilike(f"%{q.strip()}%"))
    return query.order_by(models.User.id).limit(100).all()


@router.patch("/users/{user_id}", response_model=schemas.AdminUserOut)
def admin_update_user(request: Request, user_id: int, payload: schemas.AdminUserUpdate, current_user: models.User = Depends(require_global_admin), db: Session = Depends(get_db)):
    user = db.get(models.User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if payload.is_global_admin is not None:
        user.is_global_admin = payload.is_global_admin
    db.commit()
    db.refresh(user)
    return user


@router.get("/stats", response_model=schemas.AdminStatsOut)
def admin_stats(request: Request, current_user: models.User = Depends(require_global_admin), db: Session = Depends(get_db)):
    return schemas.AdminStatsOut(
        total_users=db.query(func.count(models.User.id)).scalar(),
        total_projects=db.query(func.count(models.Project.id)).scalar(),
        total_messages=db.query(func.count(models.Message.id)).scalar(),
    )


@router.get("/projects", response_model=List[schemas.ProjectOut])
def admin_list_projects(request: Request, current_user: models.User = Depends(require_global_admin), db: Session = Depends(get_db)):
    projects = db.query(models.Project).order_by(models.Project.id).limit(100).all()
    return [schemas.ProjectOut(id=p.id, name=p.name, role="admin") for p in projects]


@router.delete("/projects/{project_id}", status_code=204)
def admin_delete_project(request: Request, project_id: int, current_user: models.User = Depends(require_global_admin), db: Session = Depends(get_db)):
    project = db.get(models.Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    db.delete(project)
    db.commit()
