from sqlalchemy import Column, Integer, String, ForeignKey, DateTime, Date, Text, UniqueConstraint, Boolean, JSON, Index, Float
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

# A thread is a stock pitch: the fields below are returned with every thread
PITCH_FIELDS = ("ticker", "direction", "stage", "thesis", "risks", "catalysts", "valuation")
PITCH_STAGES = ("idea", "researching", "voting", "approved", "rejected", "in_portfolio", "closed")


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
    # --- Pitch ---
    ticker = Column(String(12), nullable=True)  # e.g. "ASML"
    direction = Column(String(10), nullable=False, default="long", server_default="long")  # long/short
    stage = Column(String(20), nullable=False, default="idea", server_default="idea")  # see PITCH_STAGES
    thesis = Column(Text, nullable=True)
    risks = Column(Text, nullable=True)
    catalysts = Column(Text, nullable=True)
    valuation = Column(Text, nullable=True)
    # Latest devil's-advocate critique: {verdict, challenges: [...], missing_research: [...]}
    critique = Column(JSON, nullable=True)
    critique_at = Column(DateTime, nullable=True)
    critique_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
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
    critique_by = relationship("User", foreign_keys=[critique_by_id])

    def pitch_fields(self) -> dict:
        return {f: getattr(self, f) for f in PITCH_FIELDS}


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
    # Who wrote a "user" message (null for AI replies and for messages from before this column existed)
    author_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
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


class WatchlistItem(Base):
    """A ticker the fund is keeping an eye on but hasn't pitched yet."""
    __tablename__ = "watchlist_items"
    __table_args__ = (UniqueConstraint("project_id", "ticker", name="uq_watchlist_project_ticker"),)
    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    ticker = Column(String(12), nullable=False)
    note = Column(String(300), nullable=True)
    added_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    added_by = relationship("User")


class PitchVote(Base):
    """One member's vote on a pitch while it is in the voting stage."""
    __tablename__ = "pitch_votes"
    __table_args__ = (UniqueConstraint("thread_id", "user_id", name="uq_pitch_vote_thread_user"),)
    id = Column(Integer, primary_key=True, index=True)
    thread_id = Column(Integer, ForeignKey("threads.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    choice = Column(String(10), nullable=False)  # buy/hold/pass
    comment = Column(String(500), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    user = relationship("User")


class PitchDecision(Base):
    """The record of a closed vote. Votes are snapshotted here, so a pitch can be re-voted later."""
    __tablename__ = "pitch_decisions"
    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    thread_id = Column(Integer, ForeignKey("threads.id", ondelete="CASCADE"), nullable=False, index=True)
    outcome = Column(String(10), nullable=False)  # approved/rejected
    buy_count = Column(Integer, nullable=False, default=0)
    hold_count = Column(Integer, nullable=False, default=0)
    pass_count = Column(Integer, nullable=False, default=0)
    ballots = Column(JSON, nullable=False, default=list)  # [{name, choice, comment}]
    note = Column(Text, nullable=True)
    # Market snapshot when the vote closed, so the call can be scored later
    ticker = Column(String(12), nullable=True)
    direction = Column(String(10), nullable=True)
    price = Column(Float, nullable=True)
    currency = Column(String(10), nullable=True)
    decided_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    thread = relationship("Thread")
    decided_by = relationship("User")


class Position(Base):
    """A paper-portfolio position opened from an approved pitch.

    Weight is the share of the fund's starting capital put into the position.
    Prices are not stored: returns are computed from market history at the
    entry and exit dates, so they stay correct after stock splits.
    """
    __tablename__ = "positions"
    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    thread_id = Column(Integer, ForeignKey("threads.id", ondelete="SET NULL"), nullable=True, index=True)
    ticker = Column(String(12), nullable=False)
    direction = Column(String(10), nullable=False, default="long")  # long/short
    weight = Column(Float, nullable=False)  # % of fund capital, 0-100
    entry_date = Column(Date, nullable=False)
    exit_date = Column(Date, nullable=True)
    opened_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    thread = relationship("Thread")
