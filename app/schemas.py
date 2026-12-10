from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

# --- Auth ---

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


# --- Funds, members and invites ---

class ProjectCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(..., min_length=1, max_length=200)


class ProjectRename(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(..., min_length=1, max_length=200)


class ProjectOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    role: str = "owner"


class MemberInviteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    email: EmailStr


class RoleUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    role: Literal["viewer", "editor", "admin"]


class TransferOwnershipRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    user_id: int


class MemberOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    user_id: int
    email: str
    display_name: str | None = None
    role: str
    joined_at: datetime


class UserSearchOut(BaseModel):
    id: int
    email: str
    display_name: str | None = None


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


# --- Admin ---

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


# --- Item permissions ---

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


# --- Pitches ---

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


class ThreadUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str | None = Field(None, min_length=1, max_length=200)
    owner_id: int | None = None
    visibility: Literal["all", "editors", "admins", "private"] | None = None
    edit_permission: Literal["editors", "admins", "owner_only"] | None = None
    ticker: str | None = Ticker
    direction: Literal["long", "short"] | None = None
    stage: PitchStage | None = None
    thesis: str | None = PitchSection
    risks: str | None = PitchSection
    catalysts: str | None = PitchSection
    valuation: str | None = PitchSection


class ThreadOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    project_id: int
    title: str
    owner_id: int | None = None
    owner_email: str | None = None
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


# --- Channels and messages ---

class ChannelCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(..., min_length=1, max_length=200)
    type: Literal["ai_chat", "note"]


class ChannelRename(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(..., min_length=1, max_length=200)


class ChannelOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    thread_id: int
    name: str
    type: str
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
    created_by_id: int | None = None
    visibility: str = "all"
    edit_permission: str = "editors"
    ai_access: bool = True
    message_count: int = 0
    last_message: str | None = None


class MessageCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    content: str = Field(..., min_length=1, max_length=10_000)


class MessageEdit(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    content: str = Field(..., min_length=1, max_length=10_000)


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


class AttachmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    message_id: int
    filename: str
    content_type: str
    size: int
    created_at: datetime


# --- Sticky notes, tasks and documents ---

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
    created_by_id: int | None = None
    visibility: str = "all"
    edit_permission: str = "editors"
    ai_access: bool = True
    created_at: datetime
    updated_at: datetime


class PitchOut(BaseModel):
    """A pitch with the research attached to it, for the fund's pitch list."""
    id: int
    title: str
    owner_id: int | None = None
    owner_email: str | None = None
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


class PitchListOut(BaseModel):
    threads: list[PitchOut] = []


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
