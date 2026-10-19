from pydantic import BaseModel, ConfigDict, Field, EmailStr
from datetime import datetime, date
from typing import Literal


# --- Auth Schemas ---

class RegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    display_name: str | None = Field(None, max_length=200)

class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"

class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    email: str
    display_name: str | None = None
    avatar_url: str | None = None
    is_global_admin: bool = False
    has_password: bool = False
    oauth_providers: list[str] = []
    created_at: datetime


# --- Request Schemas (strict: reject unknown fields, enforce length limits) ---

class ProjectCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(..., min_length=1, max_length=200)

class ThreadCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(..., min_length=1, max_length=200)
    visibility: Literal["all", "editors", "admins", "private"] | None = None
    edit_permission: Literal["editors", "admins", "owner_only"] | None = None

class ChannelCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(..., min_length=1, max_length=200)
    type: Literal["ai_chat", "note"]

class MessageCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    content: str = Field(..., min_length=1, max_length=10_000)

class MessageEdit(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    content: str = Field(..., min_length=1, max_length=10_000)

class AskRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    question: str = Field(..., min_length=1, max_length=2_000)

class ChangePasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=8, max_length=128)

class SetPasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    new_password: str = Field(..., min_length=8, max_length=128)

class ForgotPasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    email: EmailStr

class ResetPasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    token: str = Field(..., min_length=1)
    new_password: str = Field(..., min_length=8, max_length=128)

class ThreadRename(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(..., min_length=1, max_length=200)

class ThreadUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str | None = Field(None, min_length=1, max_length=200)
    owner_id: int | None = None
    status: Literal["active", "blocked", "done"] | None = None
    plan_summary: str | None = Field(None, max_length=500)
    next_step: str | None = Field(None, max_length=500)
    blocker_reason: str | None = Field(None, max_length=500)
    visibility: Literal["all", "editors", "admins", "private"] | None = None
    edit_permission: Literal["editors", "admins", "owner_only"] | None = None

class ChannelRename(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(..., min_length=1, max_length=200)

class ProjectRename(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(..., min_length=1, max_length=200)

class MemberInviteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    email: EmailStr

class RoleUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    role: Literal["viewer", "editor", "admin"]

class TransferOwnershipRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    user_id: int

class PrivacyToggleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    is_private: bool

class VisibilityUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    visibility: Literal["all", "editors", "admins", "private"]
    edit_permission: Literal["editors", "admins", "owner_only"] | None = None

class ItemAccessGrant(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    user_id: int
    permission: Literal["view", "edit"] = "view"

class ItemAccessRevoke(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    user_id: int

class ItemAccessOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    user_id: int
    email: str | None = None
    display_name: str | None = None
    permission: str
    created_at: datetime

class AiAccessUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    ai_access: bool


# --- Invite Schemas ---

class InviteCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    email: EmailStr
    role: Literal["viewer", "editor", "admin"] = "editor"

class InviteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    project_id: int
    email: str
    role: str
    token: str
    status: str
    invited_by: int | None
    created_at: datetime
    expires_at: datetime

class InvitePublicOut(BaseModel):
    project_name: str
    role: str
    invited_by_email: str | None
    expires_at: datetime
    status: str


# --- Admin Schemas ---

class AdminUserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    email: str
    display_name: str | None = None
    is_global_admin: bool
    created_at: datetime

class AdminUserUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    is_global_admin: bool | None = None

class AdminStatsOut(BaseModel):
    total_users: int = 0
    total_projects: int = 0
    total_messages: int = 0


# --- Response Schemas ---

class ProjectOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    role: str = "owner"

class ThreadOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    project_id: int
    title: str
    owner_id: int | None = None
    status: str = "active"
    owner_email: str | None = None
    plan_summary: str | None = None
    next_step: str | None = None
    blocker_reason: str | None = None
    visibility: str = "all"
    edit_permission: str = "editors"
    ai_access: bool = True

class ThreadDetailOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    project_id: int
    title: str
    channel_count: int = 0
    owner_id: int | None = None
    status: str = "active"
    owner_email: str | None = None
    plan_summary: str | None = None
    next_step: str | None = None
    blocker_reason: str | None = None
    visibility: str = "all"
    edit_permission: str = "editors"
    ai_access: bool = True

class ChannelOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    thread_id: int
    name: str
    type: str
    is_private: bool = False
    created_by_id: int | None = None
    visibility: str = "all"
    edit_permission: str = "editors"
    ai_access: bool = True
    created_at: datetime

class ChannelDetailOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    thread_id: int
    name: str
    type: str
    is_private: bool = False
    created_by_id: int | None = None
    visibility: str = "all"
    edit_permission: str = "editors"
    ai_access: bool = True
    message_count: int = 0
    last_message: str | None = None

class AttachmentBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    filename: str
    content_type: str
    size: int

class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    channel_id: int
    role: str
    content: str
    created_at: datetime
    attachments: list[AttachmentBrief] = []

class InsightOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    project_id: int
    type: str
    content: str
    source_message_id: int | None
    created_at: datetime

class InsightsResponse(BaseModel):
    decisions: list[InsightOut] = []
    open_questions: list[InsightOut] = []
    key_facts: list[InsightOut] = []
    contradictions: list[InsightOut] = []

class SearchResultOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    channel_id: int
    role: str
    content: str
    created_at: datetime

class AskResponse(BaseModel):
    answer: str
    citations: list[int]

class ActivityItem(BaseModel):
    id: int
    channel_id: int
    channel_name: str
    thread_title: str
    role: str
    content: str
    created_at: datetime

class AttachmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    message_id: int
    filename: str
    content_type: str
    size: int
    created_at: datetime

class MemberOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    user_id: int
    email: str
    display_name: str | None = None
    role: str
    joined_at: datetime

class EventAssigneeOut(BaseModel):
    user_id: int
    email: str
    display_name: str | None = None
    role: str


# --- Board Card Schemas ---

class StickyNoteCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    content: str = Field("", max_length=1000)
    color: str = Field("yellow", max_length=20)

class StickyNoteUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    content: str | None = Field(None, max_length=1000)
    color: str | None = Field(None, max_length=20)

class StickyNoteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    thread_id: int
    content: str
    color: str
    position: int
    is_private: bool = False
    created_by_id: int | None = None
    visibility: str = "all"
    edit_permission: str = "editors"
    ai_access: bool = True
    created_at: datetime

class TaskCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(..., min_length=1, max_length=500)
    due_date: date | None = None
    assignee_id: int | None = None

class TaskUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str | None = Field(None, max_length=500)
    done: bool | None = None
    due_date: date | None = None
    assignee_id: int | None = None

class TaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    thread_id: int
    title: str
    assignee_id: int | None
    assignee_email: str | None = None
    done: bool
    due_date: date | None
    position: int
    is_private: bool = False
    created_by_id: int | None = None
    visibility: str = "all"
    edit_permission: str = "editors"
    ai_access: bool = True
    created_at: datetime

class DocumentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(..., min_length=1, max_length=200)

class DocumentUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str | None = Field(None, max_length=200)
    content: str | None = Field(None, max_length=100_000)

class DocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    thread_id: int
    title: str
    content: str
    position: int
    is_private: bool = False
    created_by_id: int | None = None
    visibility: str = "all"
    edit_permission: str = "editors"
    ai_access: bool = True
    created_at: datetime
    updated_at: datetime

class BoardThreadOut(BaseModel):
    id: int
    title: str
    owner_id: int | None = None
    status: str = "active"
    owner_email: str | None = None
    plan_summary: str | None = None
    next_step: str | None = None
    blocker_reason: str | None = None
    visibility: str = "all"
    edit_permission: str = "editors"
    ai_access: bool = True
    created_at: datetime | None = None
    updated_at: datetime | None = None
    last_activity: datetime | None = None
    chats: list[ChannelDetailOut] = []
    documents: list[DocumentOut] = []
    sticky_notes: list[StickyNoteOut] = []
    tasks: list[TaskOut] = []

class BoardOut(BaseModel):
    threads: list[BoardThreadOut] = []


class DashboardStats(BaseModel):
    total_projects: int = 0
    total_threads: int = 0
    total_messages: int = 0
    total_tasks: int = 0
    tasks_done: int = 0


class ThreadSummaryResponse(BaseModel):
    summary: str


class CanvasUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    canvas_data: dict | None = None


class UserSearchOut(BaseModel):
    id: int
    email: str
    display_name: str | None = None


# --- Briefing Schemas ---

class BriefingSection(BaseModel):
    title: str
    items: list[str] = []

class BriefingResponse(BaseModel):
    generated_at: datetime
    sections: list[BriefingSection] = []
    raw_markdown: str = ""

class DailySummaryResponse(BaseModel):
    generated_at: datetime
    summary_markdown: str = ""


# --- Feed Schemas ---

class FeedSignal(BaseModel):
    type: str  # "blocked_thread", "overdue_task", "unassigned_thread", "open_question"
    title: str
    description: str = ""
    reason: str = ""  # "Why you're seeing this" microcopy
    thread_id: int | None = None
    task_id: int | None = None
    insight_id: int | None = None
    owner_email: str | None = None
    due_date: date | None = None
    timestamp: datetime | None = None

class FeedYourWork(BaseModel):
    thread_id: int
    thread_title: str
    status: str = "active"
    plan_summary: str | None = None
    next_step: str | None = None
    blocker_reason: str | None = None
    open_tasks: int = 0
    total_tasks: int = 0

class FeedRecentChange(BaseModel):
    thread_id: int
    thread_title: str
    new_messages: int = 0
    tasks_completed: int = 0
    description: str = ""

class TeamPulseMember(BaseModel):
    user_id: int
    email: str
    display_name: str | None = None
    active_thread: str | None = None
    status: str = "active"
    last_activity: datetime | None = None

class FeedStats(BaseModel):
    active_threads: int = 0
    blocked_threads: int = 0
    done_threads: int = 0
    open_questions: int = 0
    total_tasks: int = 0
    tasks_done: int = 0

class FeedResponse(BaseModel):
    stats: FeedStats = FeedStats()
    needs_attention: list[FeedSignal] = []
    your_work: list[FeedYourWork] = []
    recent_changes: list[FeedRecentChange] = []
    team_pulse: list[TeamPulseMember] = []

class AISnapshotResponse(BaseModel):
    id: int
    type: str
    content: dict
    created_at: datetime

class WhatShouldIDoRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

class ThreadSnapshotResponse(BaseModel):
    id: int
    content: dict
    created_at: datetime


# --- Calendar Schemas ---

class CalendarEventCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(..., min_length=1, max_length=300)
    description: str | None = Field(None, max_length=2000)
    event_type: Literal["milestone", "meeting", "deadline", "custom"] = "milestone"
    event_date: date
    start_time: str | None = Field(None, pattern=r"^\d{2}:\d{2}$")
    end_time: str | None = Field(None, pattern=r"^\d{2}:\d{2}$")
    color: str | None = Field(None, max_length=20)
    assignee_ids: list[int] = []

class CalendarEventUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str | None = Field(None, min_length=1, max_length=300)
    description: str | None = Field(None, max_length=2000)
    event_type: Literal["milestone", "meeting", "deadline", "custom"] | None = None
    event_date: date | None = None
    start_time: str | None = Field(None, pattern=r"^\d{2}:\d{2}$")
    end_time: str | None = Field(None, pattern=r"^\d{2}:\d{2}$")
    color: str | None = Field(None, max_length=20)
    assignee_ids: list[int] | None = None

class CalendarEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    project_id: int
    title: str
    description: str | None = None
    event_type: str
    event_date: date
    start_time: str | None = None
    end_time: str | None = None
    color: str | None = None
    created_by_id: int | None = None
    created_at: datetime
    assignees: list[EventAssigneeOut] = []

class PersonalEventCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(..., min_length=1, max_length=300)
    description: str | None = Field(None, max_length=2000)
    event_date: date
    start_time: str | None = Field(None, pattern=r"^\d{2}:\d{2}$")
    end_time: str | None = Field(None, pattern=r"^\d{2}:\d{2}$")
    color: str | None = Field(None, max_length=20)

class PersonalEventUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str | None = Field(None, min_length=1, max_length=300)
    description: str | None = Field(None, max_length=2000)
    event_date: date | None = None
    start_time: str | None = Field(None, pattern=r"^\d{2}:\d{2}$")
    end_time: str | None = Field(None, pattern=r"^\d{2}:\d{2}$")
    color: str | None = Field(None, max_length=20)

class PersonalEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    user_id: int
    title: str
    description: str | None = None
    event_date: date
    start_time: str | None = None
    end_time: str | None = None
    color: str | None = None
    created_at: datetime

class CalendarItem(BaseModel):
    source: Literal["task", "project_event", "personal_event"]
    id: int
    title: str
    event_date: date
    event_type: str | None = None
    start_time: str | None = None
    end_time: str | None = None
    color: str | None = None
    done: bool | None = None
    thread_id: int | None = None
    thread_title: str | None = None
    assignee_email: str | None = None
    description: str | None = None
    assignees: list[EventAssigneeOut] = []

class CalendarMonthResponse(BaseModel):
    tasks: list[CalendarItem] = []
    project_events: list[CalendarItem] = []
    personal_events: list[CalendarItem] = []


# --- GitHub Integration Schemas ---

class GitHubConnectRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    repo_owner: str = Field(..., min_length=1, max_length=100)
    repo_name: str = Field(..., min_length=1, max_length=100)
    access_token: str = Field(..., min_length=1, max_length=500)

class GitHubConnectionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    project_id: int
    repo_owner: str
    repo_name: str
    last_synced_at: datetime | None = None
    created_at: datetime

class GitHubCommitOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    sha: str
    message: str
    author_name: str | None = None
    author_email: str | None = None
    committed_at: datetime
    url: str | None = None

class GitHubSyncResult(BaseModel):
    new_commits: int = 0
    total_commits: int = 0
    last_synced_at: datetime
