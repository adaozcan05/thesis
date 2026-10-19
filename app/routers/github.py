from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..auth import get_current_user, get_db
from ..dependencies import _require_role
from .. import models, schemas
from ..services.github_service import validate_connection, sync_commits

router = APIRouter(tags=["github"])


@router.get("/projects/{project_id}/github", response_model=schemas.GitHubConnectionOut | None)
def get_github_connection(
    request: Request,
    project_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_role(project_id, current_user, db, "viewer")
    return (
        db.query(models.GitHubConnection)
        .filter(models.GitHubConnection.project_id == project_id)
        .first()
    )


@router.post("/projects/{project_id}/github", response_model=schemas.GitHubConnectionOut, status_code=201)
def connect_github(
    request: Request,
    project_id: int,
    payload: schemas.GitHubConnectRequest,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_role(project_id, current_user, db, "admin")

    existing = (
        db.query(models.GitHubConnection)
        .filter(models.GitHubConnection.project_id == project_id)
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail="A GitHub repo is already connected. Disconnect first.")

    if not validate_connection(payload.repo_owner, payload.repo_name, payload.access_token):
        raise HTTPException(status_code=400, detail="Cannot access that repository. Check repo name and token permissions.")

    conn = models.GitHubConnection(
        project_id=project_id,
        repo_owner=payload.repo_owner,
        repo_name=payload.repo_name,
        access_token=payload.access_token,
    )
    db.add(conn)
    db.commit()
    db.refresh(conn)

    # Trigger initial sync
    sync_commits(project_id, db, force=True)
    db.refresh(conn)

    return conn


@router.delete("/projects/{project_id}/github", status_code=204)
def disconnect_github(
    request: Request,
    project_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_role(project_id, current_user, db, "admin")
    conn = (
        db.query(models.GitHubConnection)
        .filter(models.GitHubConnection.project_id == project_id)
        .first()
    )
    if not conn:
        raise HTTPException(status_code=404, detail="No GitHub connection found")

    db.query(models.GitHubCommit).filter(
        models.GitHubCommit.project_id == project_id
    ).delete()
    db.delete(conn)
    db.commit()


@router.post("/projects/{project_id}/github/sync", response_model=schemas.GitHubSyncResult)
def manual_sync(
    request: Request,
    project_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_role(project_id, current_user, db, "editor")
    result = sync_commits(project_id, db, force=True)
    if result["last_synced_at"] is None:
        raise HTTPException(status_code=404, detail="No GitHub connection found")
    return result


@router.get("/projects/{project_id}/github/commits", response_model=list[schemas.GitHubCommitOut])
def list_commits(
    request: Request,
    project_id: int,
    limit: int = 20,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_role(project_id, current_user, db, "viewer")
    limit = min(limit, 100)
    return (
        db.query(models.GitHubCommit)
        .filter(models.GitHubCommit.project_id == project_id)
        .order_by(models.GitHubCommit.committed_at.desc())
        .limit(limit)
        .all()
    )
