from pydantic import BaseModel
from datetime import datetime

class ProjectCreate(BaseModel):
    name: str

class ProjectOut(BaseModel):
    id: int
    name: str
    class Config:
        from_attributes = True

class ThreadCreate(BaseModel):
    title: str

class ThreadOut(BaseModel):
    id: int
    project_id: int
    title: str
    class Config:
        from_attributes = True

class MessageCreate(BaseModel):
    content: str

class MessageOut(BaseModel):
    id: int
    thread_id: int
    content: str
    created_at: datetime
    class Config:
        from_attributes = True
