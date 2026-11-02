from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session
from typing import List

from ..auth import get_current_user, get_db
from ..dependencies import _require_role, limiter
from .. import models, schemas

router = APIRouter(prefix="/projects", tags=["projects"])


@router.get("", response_model=List[schemas.ProjectOut])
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


@router.post("", response_model=schemas.ProjectOut)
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


@router.patch("/{project_id}", response_model=schemas.ProjectOut)
def rename_project(request: Request, project_id: int, payload: schemas.ProjectRename, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    project, membership = _require_role(project_id, current_user, db, "admin")
    project.name = payload.name
    db.commit()
    db.refresh(project)
    return schemas.ProjectOut(id=project.id, name=project.name, role=membership.role)


@router.delete("/{project_id}", status_code=204)
def delete_project(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_role(project_id, current_user, db, "owner")
    project = db.get(models.Project, project_id)
    db.delete(project)
    db.commit()
