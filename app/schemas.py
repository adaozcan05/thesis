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

Ticker = Field(None, min_length=1, max_length=12, pattern=r"^[A-Za-z0-9.\-]+$")
PitchSection = Field(None, max_length=10_000)
PitchStage = Literal["idea", "researching", "voting", "approved", "rejected", "in_portfolio", "closed"]


class ThreadCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(..., min_length=1, max_length=200)
    ticker: str | None = Ticker
    direction: Literal["long", "short"] = "long"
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
    ticker: str | None = Ticker
    direction: Literal["long", "short"] | None = None
    stage: PitchStage | None = None
    thesis: str | None = PitchSection
    risks: str | None = PitchSection
    catalysts: str | None = PitchSection
    valuation: str | None = PitchSection

class CritiqueChallenge(BaseModel):
    title: str
    argument: str
    severity: Literal["high", "medium", "low"]
    question: str  # what the team must answer before the vote


class CritiqueOut(BaseModel):
    verdict: str
    challenges: list[CritiqueChallenge] = []
    missing_research: list[str] = []
    created_at: datetime | None = None
    by_name: str | None = None


class PitchDraftOut(BaseModel):
    thesis: str
    risks: str
    catalysts: str
    valuation: str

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
    ticker: str | None = None
    direction: str = "long"
    stage: str = "idea"
    thesis: str | None = None
    risks: str | None = None
    catalysts: str | None = None
    valuation: str | None = None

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
    ticker: str | None = None
    direction: str = "long"
    stage: str = "idea"
    thesis: str | None = None
    risks: str | None = None
    catalysts: str | None = None
    valuation: str | None = None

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
    ticker: str | None = None
    direction: str = "long"
    stage: str = "idea"
    thesis: str | None = None
    risks: str | None = None
    catalysts: str | None = None
    valuation: str | None = None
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


# --- Market data & watchlist ---

TICKER_PATTERN = r"^[A-Za-z0-9.\-^=]{1,12}$"


class QuoteOut(BaseModel):
    ticker: str
    name: str | None = None
    exchange: str | None = None
    currency: str | None = None
    price: float
    previous_close: float | None = None
    change_pct: float | None = None
    market_cap: float | None = None
    pe_trailing: float | None = None
    pe_forward: float | None = None
    dividend_yield: float | None = None
    beta: float | None = None
    year_high: float | None = None
    year_low: float | None = None
    sector: str | None = None
    industry: str | None = None
    as_of: float


class PricePoint(BaseModel):
    date: str
    close: float


class PriceHistoryOut(BaseModel):
    ticker: str
    range: str
    points: list[PricePoint]


class WatchlistCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    ticker: str = Field(..., min_length=1, max_length=12, pattern=TICKER_PATTERN)
    note: str | None = Field(None, max_length=300)


class WatchlistItemOut(BaseModel):
    id: int
    ticker: str
    note: str | None = None
    added_by_email: str | None = None
    created_at: datetime


# --- Voting & decisions ---

VoteChoice = Literal["buy", "hold", "pass"]


class VoteCast(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    choice: VoteChoice
    comment: str | None = Field(None, max_length=500)


class VoteClose(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    note: str | None = Field(None, max_length=2000)


class MyVoteOut(BaseModel):
    choice: str
    comment: str | None = None


class VoterOut(BaseModel):
    user_id: int
    name: str


class VoteStatusOut(BaseModel):
    open: bool
    my_vote: MyVoteOut | None = None
    voters: list[VoterOut] = []      # who has voted; choices stay hidden until the vote closes
    eligible_count: int = 0          # members who can vote (editor and above)
    can_vote: bool = False
    can_close: bool = False


class BallotOut(BaseModel):
    name: str
    choice: str
    comment: str | None = None


class DecisionOut(BaseModel):
    id: int
    thread_id: int
    pitch_title: str
    outcome: str
    buy_count: int
    hold_count: int
    pass_count: int
    ballots: list[BallotOut] = []
    note: str | None = None
    ticker: str | None = None
    direction: str | None = None
    price: float | None = None
    currency: str | None = None
    decided_by_name: str | None = None
    created_at: datetime


# --- Portfolio ---

class PositionOpen(BaseModel):
    model_config = ConfigDict(extra="forbid")
    thread_id: int
    weight: float = Field(..., gt=0, le=100)
    entry_date: date | None = None  # defaults to today; can be backdated to record a past call


class PositionClose(BaseModel):
    model_config = ConfigDict(extra="forbid")
    exit_date: date | None = None


class PositionOut(BaseModel):
    id: int
    thread_id: int | None = None
    pitch_title: str | None = None
    ticker: str
    direction: str
    weight: float
    entry_date: date
    exit_date: date | None = None
    status: str  # open/closed
    currency: str | None = None
    entry_price: float | None = None
    last_price: float | None = None   # current price, or the exit price for closed positions
    return_pct: float | None = None   # direction-adjusted
    benchmark_return_pct: float | None = None
    excess_pct: float | None = None   # return minus the S&P 500 over the same dates


class PerformancePoint(BaseModel):
    date: date
    fund: float       # indexed to 100 at inception
    benchmark: float


class PortfolioSummary(BaseModel):
    inception_date: date | None = None
    fund_return_pct: float | None = None
    benchmark_return_pct: float | None = None
    excess_pct: float | None = None
    invested_weight: float = 0
    cash_weight: float = 100


class PortfolioOut(BaseModel):
    benchmark: str
    summary: PortfolioSummary
    positions: list[PositionOut] = []
    series: list[PerformancePoint] = []
    data_warnings: list[str] = []


# --- SEC filings & reported financials ---

class SecFiling(BaseModel):
    form: str
    filed: str
    period: str | None = None
    description: str
    url: str


class SecFinancialRow(BaseModel):
    key: str
    label: str
    unit: str             # currency code, "pct", or e.g. "USD/shares"
    values: dict[str, float]  # fiscal-year end date -> value


class SecFinancials(BaseModel):
    currency: str | None = None
    periods: list[str] = []
    rows: list[SecFinancialRow] = []


class SecReportOut(BaseModel):
    ticker: str
    sec_filer: bool
    cik: int | None = None
    name: str | None = None
    filings: list[SecFiling] = []
    financials: SecFinancials = SecFinancials()
