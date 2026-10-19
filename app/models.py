from sqlalchemy import Column, Integer, String, ForeignKey, DateTime, Date, Text, UniqueConstraint, Boolean, JSON, Index
from sqlalchemy import true as sa_true
from sqlalchemy.orm import relationship
from datetime import datetime
from .db import Base

class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=True)  # nullable for OAuth-only users
    display_name = Column(String(200), nullable=True)
    avatar_url = Column(String(500), nullable=True)
    is_global_admin = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    projects = relationship("Project", back_populates="owner", cascade="all, delete-orphan")
    memberships = relationship("ProjectMember", back_populates="user", cascade="all, delete-orphan")
    oauth_accounts = relationship("OAuthAccount", back_populates="user", cascade="all, delete-orphan")

class Project(Base):
    __tablename__ = "projects"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False)
    owner_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=True)

    canvas_data = Column(JSON, nullable=True)

    owner = relationship("User", back_populates="projects")
    threads = relationship("Thread", back_populates="project", cascade="all, delete-orphan")
    members = relationship("ProjectMember", back_populates="project", cascade="all, delete-orphan")

class Thread(Base):
    __tablename__ = "threads"
    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(200), nullable=False)
    owner_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    status = Column(String(20), nullable=False, default="active")  # "active", "blocked", "done"
    plan_summary = Column(Text, nullable=True)
    next_step = Column(Text, nullable=True)
    blocker_reason = Column(Text, nullable=True)
    visibility = Column(String(20), nullable=False, default="all", server_default="all")  # all/editors/admins/private
    edit_permission = Column(String(20), nullable=False, default="editors", server_default="editors")  # editors/admins/owner_only
    ai_access = Column(Boolean, nullable=False, default=True, server_default=sa_true())
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    project = relationship("Project", back_populates="threads")
    channels = relationship("Channel", back_populates="thread", cascade="all, delete-orphan")
    sticky_notes = relationship("StickyNote", back_populates="thread", cascade="all, delete-orphan")
    tasks = relationship("Task", back_populates="thread", cascade="all, delete-orphan")
    documents = relationship("Document", back_populates="thread", cascade="all, delete-orphan")
    owner = relationship("User", foreign_keys=[owner_id])

class Channel(Base):
    __tablename__ = "channels"
    id = Column(Integer, primary_key=True, index=True)
    thread_id = Column(Integer, ForeignKey("threads.id", ondelete="CASCADE"), nullable=False)
    name = Column(String(200), nullable=False)
    type = Column(String(20), nullable=False)  # "ai_chat" or "note"
    created_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    is_private = Column(Boolean, nullable=False, default=False)  # deprecated, use visibility
    visibility = Column(String(20), nullable=False, default="all", server_default="all")
    edit_permission = Column(String(20), nullable=False, default="editors", server_default="editors")
    ai_access = Column(Boolean, nullable=False, default=True, server_default=sa_true())
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    thread = relationship("Thread", back_populates="channels")
    messages = relationship("Message", back_populates="channel", cascade="all, delete-orphan")
    created_by = relationship("User", foreign_keys=[created_by_id])

class Message(Base):
    __tablename__ = "messages"
    id = Column(Integer, primary_key=True, index=True)
    channel_id = Column(Integer, ForeignKey("channels.id", ondelete="CASCADE"), nullable=False)
    role = Column(String(20), nullable=False, default="user")  # "user" or "assistant"
    content = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    channel = relationship("Channel", back_populates="messages")
    attachments = relationship("Attachment", back_populates="message", cascade="all, delete-orphan")

class Insight(Base):
    __tablename__ = "insights"
    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    type = Column(String(20), nullable=False)  # "decision", "open_question", "key_fact"
    content = Column(Text, nullable=False)
    source_message_id = Column(Integer, ForeignKey("messages.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    project = relationship("Project")
    source_message = relationship("Message")

class Attachment(Base):
    __tablename__ = "attachments"
    id = Column(Integer, primary_key=True, index=True)
    message_id = Column(Integer, ForeignKey("messages.id", ondelete="CASCADE"), nullable=False)
    filename = Column(String(255), nullable=False)
    content_type = Column(String(100), nullable=False)
    size = Column(Integer, nullable=False)
    storage_path = Column(String(500), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    message = relationship("Message", back_populates="attachments")


class OAuthAccount(Base):
    __tablename__ = "oauth_accounts"
    __table_args__ = (UniqueConstraint("provider", "provider_user_id"),)
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    provider = Column(String(20), nullable=False)  # "google" or "github"
    provider_user_id = Column(String(255), nullable=False)
    provider_email = Column(String(255), nullable=True)
    access_token = Column(Text, nullable=True)
    refresh_token = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    user = relationship("User", back_populates="oauth_accounts")


class ProjectInvite(Base):
    __tablename__ = "project_invites"
    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    email = Column(String(255), nullable=False, index=True)
    role = Column(String(20), nullable=False, default="editor")
    token = Column(String(255), nullable=False, unique=True, index=True)
    invited_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    status = Column(String(20), nullable=False, default="pending")  # pending/accepted/declined/expired
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    expires_at = Column(DateTime, nullable=False)

    project = relationship("Project")
    inviter = relationship("User", foreign_keys=[invited_by])


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    token = Column(String(255), nullable=False, unique=True, index=True)
    used = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    expires_at = Column(DateTime, nullable=False)

    user = relationship("User")


class ProjectMember(Base):
    __tablename__ = "project_members"
    __table_args__ = (UniqueConstraint("project_id", "user_id"),)
    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    role = Column(String(20), nullable=False, default="member")
    joined_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    project = relationship("Project", back_populates="members")
    user = relationship("User", back_populates="memberships")


class StickyNote(Base):
    __tablename__ = "sticky_notes"
    id = Column(Integer, primary_key=True, index=True)
    thread_id = Column(Integer, ForeignKey("threads.id", ondelete="CASCADE"), nullable=False)
    content = Column(Text, nullable=False, default="")
    color = Column(String(20), nullable=False, default="yellow")
    position = Column(Integer, nullable=False, default=0)
    created_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    is_private = Column(Boolean, nullable=False, default=False)  # deprecated
    visibility = Column(String(20), nullable=False, default="all", server_default="all")
    edit_permission = Column(String(20), nullable=False, default="editors", server_default="editors")
    ai_access = Column(Boolean, nullable=False, default=True, server_default=sa_true())
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    thread = relationship("Thread", back_populates="sticky_notes")
    created_by = relationship("User", foreign_keys=[created_by_id])


class Task(Base):
    __tablename__ = "tasks"
    id = Column(Integer, primary_key=True, index=True)
    thread_id = Column(Integer, ForeignKey("threads.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(500), nullable=False)
    assignee_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    done = Column(Boolean, nullable=False, default=False)
    due_date = Column(Date, nullable=True)
    position = Column(Integer, nullable=False, default=0)
    created_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    is_private = Column(Boolean, nullable=False, default=False)  # deprecated
    visibility = Column(String(20), nullable=False, default="all", server_default="all")
    edit_permission = Column(String(20), nullable=False, default="editors", server_default="editors")
    ai_access = Column(Boolean, nullable=False, default=True, server_default=sa_true())
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    thread = relationship("Thread", back_populates="tasks")
    assignee = relationship("User", foreign_keys=[assignee_id])
    created_by = relationship("User", foreign_keys=[created_by_id])


class UserProjectLastSeen(Base):
    __tablename__ = "user_project_last_seen"
    __table_args__ = (UniqueConstraint("user_id", "project_id"),)
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    last_seen_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    user = relationship("User")
    project = relationship("Project")


class AISnapshot(Base):
    __tablename__ = "ai_snapshots"
    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    type = Column(String(30), nullable=False)  # "project_snapshot", "what_should_i_do", "thread_snapshot"
    thread_id = Column(Integer, ForeignKey("threads.id", ondelete="CASCADE"), nullable=True)
    content_json = Column(JSON, nullable=False)
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    project = relationship("Project")
    created_by = relationship("User")


class Document(Base):
    __tablename__ = "documents"
    id = Column(Integer, primary_key=True, index=True)
    thread_id = Column(Integer, ForeignKey("threads.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(200), nullable=False)
    content = Column(Text, nullable=False, default="")
    position = Column(Integer, nullable=False, default=0)
    created_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    is_private = Column(Boolean, nullable=False, default=False)  # deprecated
    visibility = Column(String(20), nullable=False, default="all", server_default="all")
    edit_permission = Column(String(20), nullable=False, default="editors", server_default="editors")
    ai_access = Column(Boolean, nullable=False, default=True, server_default=sa_true())
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    thread = relationship("Thread", back_populates="documents")
    created_by = relationship("User", foreign_keys=[created_by_id])


class ItemAccess(Base):
    __tablename__ = "item_access"
    __table_args__ = (
        UniqueConstraint("item_type", "item_id", "user_id", name="uq_item_access_item_user"),
        Index("ix_item_access_user", "user_id"),
    )
    id = Column(Integer, primary_key=True, index=True)
    item_type = Column(String(20), nullable=False)  # thread/channel/document/sticky_note/task
    item_id = Column(Integer, nullable=False)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    permission = Column(String(10), nullable=False, default="view")  # view/edit
    granted_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    user = relationship("User", foreign_keys=[user_id])
    granter = relationship("User", foreign_keys=[granted_by])


class CalendarEvent(Base):
    __tablename__ = "calendar_events"
    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(300), nullable=False)
    description = Column(Text, nullable=True)
    event_type = Column(String(30), nullable=False, default="milestone")  # milestone/meeting/deadline/custom
    event_date = Column(Date, nullable=False)
    start_time = Column(String(5), nullable=True)   # "HH:MM" or null for all-day
    end_time = Column(String(5), nullable=True)
    color = Column(String(20), nullable=True)
    created_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    project = relationship("Project")
    created_by = relationship("User", foreign_keys=[created_by_id])
    assignees = relationship("CalendarEventAssignee", back_populates="event", cascade="all, delete-orphan")


class CalendarEventAssignee(Base):
    __tablename__ = "calendar_event_assignees"
    __table_args__ = (UniqueConstraint("event_id", "user_id"),)
    id = Column(Integer, primary_key=True, index=True)
    event_id = Column(Integer, ForeignKey("calendar_events.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)

    event = relationship("CalendarEvent", back_populates="assignees")
    user = relationship("User")


class PersonalEvent(Base):
    __tablename__ = "personal_events"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(300), nullable=False)
    description = Column(Text, nullable=True)
    event_date = Column(Date, nullable=False)
    start_time = Column(String(5), nullable=True)
    end_time = Column(String(5), nullable=True)
    color = Column(String(20), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    user = relationship("User")


class GitHubConnection(Base):
    __tablename__ = "github_connections"
    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, unique=True)
    repo_owner = Column(String(100), nullable=False)
    repo_name = Column(String(100), nullable=False)
    access_token = Column(Text, nullable=False)
    last_synced_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    project = relationship("Project")


class GitHubCommit(Base):
    __tablename__ = "github_commits"
    __table_args__ = (UniqueConstraint("project_id", "sha", name="uq_github_commits_project_sha"),)
    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    sha = Column(String(40), nullable=False)
    message = Column(Text, nullable=False)
    author_name = Column(String(200), nullable=True)
    author_email = Column(String(255), nullable=True)
    committed_at = Column(DateTime, nullable=False)
    url = Column(String(500), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    project = relationship("Project")
