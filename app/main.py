from fastapi import FastAPI, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List

from .db import Base, engine, SessionLocal
from . import models, schemas

Base.metadata.create_all(bind=engine)

app = FastAPI(title="Project Brain MVP")

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

@app.post("/projects", response_model=schemas.ProjectOut)
def create_project(payload: schemas.ProjectCreate, db: Session = Depends(get_db)):
    p = models.Project(name=payload.name)
    db.add(p)
    db.commit()
    db.refresh(p)
    return p

@app.post("/projects/{project_id}/threads", response_model=schemas.ThreadOut)
def create_thread(project_id: int, payload: schemas.ThreadCreate, db: Session = Depends(get_db)):
    project = db.get(models.Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    t = models.Thread(project_id=project_id, title=payload.title)
    db.add(t)
    db.commit()
    db.refresh(t)
    return t

@app.post("/threads/{thread_id}/messages", response_model=schemas.MessageOut)
def create_message(thread_id: int, payload: schemas.MessageCreate, db: Session = Depends(get_db)):
    thread = db.get(models.Thread, thread_id)
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    m = models.Message(thread_id=thread_id, content=payload.content)
    db.add(m)
    db.commit()
    db.refresh(m)
    return m

@app.get("/threads/{thread_id}/messages", response_model=List[schemas.MessageOut])
def list_messages(thread_id: int, db: Session = Depends(get_db)):
    thread = db.get(models.Thread, thread_id)
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    return (
        db.query(models.Message)
        .filter(models.Message.thread_id == thread_id)
        .order_by(models.Message.created_at.asc())
        .all()
    )
