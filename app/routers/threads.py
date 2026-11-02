import json
from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import func
from sqlalchemy.orm import Session
from typing import List

from ..auth import get_current_user, get_db
from ..dependencies import _require_role, _get_project_for_thread, limiter
from ..access import filter_visible, filter_ai_visible, require_view, require_edit, load_user_grants
from ..services.ai_service import openai_client
from ..services import market_data, sec_data
from .. import models, schemas

router = APIRouter(tags=["threads"])


def _thread_out(t, owner_email=None):
    return schemas.ThreadOut(
        id=t.id, project_id=t.project_id, title=t.title,
        owner_id=t.owner_id, status=t.status,
        owner_email=owner_email or (t.owner.email if t.owner else None),
        plan_summary=getattr(t, "plan_summary", None),
        next_step=getattr(t, "next_step", None),
        blocker_reason=getattr(t, "blocker_reason", None),
        visibility=t.visibility,
        edit_permission=t.edit_permission,
        ai_access=t.ai_access,
        **t.pitch_fields(),
    )


@router.get("/projects/{project_id}/threads", response_model=List[schemas.ThreadDetailOut])
def list_threads(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    project, membership = _require_role(project_id, current_user, db, "viewer")
    threads = db.query(models.Thread).filter(models.Thread.project_id == project_id).all()
    grants = load_user_grants(db, current_user.id)
    visible = filter_visible(threads, current_user, membership, grants=grants)
    result = []
    for t in visible:
        ch_count = db.query(func.count(models.Channel.id)).filter(models.Channel.thread_id == t.id).scalar()
        owner_email = t.owner.email if t.owner else None
        result.append(schemas.ThreadDetailOut(
            id=t.id, project_id=t.project_id, title=t.title, channel_count=ch_count,
            owner_id=t.owner_id, status=t.status, owner_email=owner_email,
            plan_summary=getattr(t, "plan_summary", None),
            next_step=getattr(t, "next_step", None),
            blocker_reason=getattr(t, "blocker_reason", None),
            visibility=t.visibility,
            edit_permission=t.edit_permission,
            ai_access=t.ai_access,
            **t.pitch_fields(),
        ))
    return result


@router.post("/projects/{project_id}/threads", response_model=schemas.ThreadOut)
@limiter.limit("20/minute")
def create_thread(request: Request, project_id: int, payload: schemas.ThreadCreate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_role(project_id, current_user, db, "editor")
    t = models.Thread(
        project_id=project_id, title=payload.title, owner_id=current_user.id,
        ticker=payload.ticker.upper() if payload.ticker else None,
        direction=payload.direction,
        stage="idea",
        visibility=payload.visibility or "all",
        edit_permission=payload.edit_permission or "editors",
    )
    db.add(t)
    db.commit()
    db.refresh(t)
    return _thread_out(t)


@router.patch("/threads/{thread_id}", response_model=schemas.ThreadOut)
def update_thread(request: Request, thread_id: int, payload: schemas.ThreadUpdate, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread, project, membership = _get_project_for_thread(thread_id, current_user, db, "editor")
    grants = load_user_grants(db, current_user.id)
    require_edit(thread, current_user, membership, grants=grants)
    if payload.title is not None:
        thread.title = payload.title
    if payload.owner_id is not None:
        is_member = db.query(models.ProjectMember).filter_by(project_id=thread.project_id, user_id=payload.owner_id).first()
        if not is_member:
            raise HTTPException(status_code=422, detail="The owner must be a member of this fund")
        thread.owner_id = payload.owner_id
    if payload.status is not None:
        if payload.status == "blocked" and not (payload.blocker_reason or getattr(thread, "blocker_reason", None)):
            raise HTTPException(status_code=422, detail="blocker_reason is required when setting status to blocked")
        thread.status = payload.status
        if payload.status != "blocked":
            thread.blocker_reason = None
    if payload.plan_summary is not None:
        thread.plan_summary = payload.plan_summary
    if payload.next_step is not None:
        thread.next_step = payload.next_step
    if payload.blocker_reason is not None:
        thread.blocker_reason = payload.blocker_reason
    if payload.visibility is not None:
        thread.visibility = payload.visibility
    if payload.edit_permission is not None:
        thread.edit_permission = payload.edit_permission
    if payload.ticker is not None:
        thread.ticker = payload.ticker.upper()
    if payload.stage is not None and thread.stage == "voting" and payload.stage != "voting":
        open_votes = db.query(models.PitchVote).filter(models.PitchVote.thread_id == thread.id)
        if payload.stage in ("approved", "rejected") and open_votes.count():
            raise HTTPException(status_code=409, detail="Close the vote to approve or reject this pitch")
        open_votes.delete()  # leaving the voting stage cancels the open vote
    for field in ("direction", "stage", "thesis", "risks", "catalysts", "valuation"):
        value = getattr(payload, field)
        if value is not None:
            setattr(thread, field, value)
    db.commit()
    db.refresh(thread)
    return _thread_out(thread)


@router.delete("/threads/{thread_id}", status_code=204)
def delete_thread(request: Request, thread_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread, project, membership = _get_project_for_thread(thread_id, current_user, db, "admin")
    db.delete(thread)
    db.commit()


def _company_data_context(ticker: str | None) -> str:
    """Market stats and SEC-reported financials for the AI. Never blocks the request if a source is down."""
    if not ticker:
        return ""
    parts = []
    try:
        q = market_data.get_quote(ticker)
        stats = [f"price {q['price']:.2f} {q['currency']}"]
        if q.get("market_cap"):
            stats.append(f"market cap {q['market_cap'] / 1e9:,.1f}bn {q['currency']}")
        for key, label in (("pe_trailing", "trailing P/E"), ("pe_forward", "forward P/E")):
            if q.get(key):
                stats.append(f"{label} {q[key]:.1f}")
        if q.get("year_low") and q.get("year_high"):
            stats.append(f"52-week range {q['year_low']:.2f}-{q['year_high']:.2f}")
        parts.append(f"Market data for {ticker} (Yahoo Finance, today): " + ", ".join(stats) + ".")
    except market_data.MarketDataError:
        pass
    try:
        report = sec_data.company_report(ticker)
        if report:
            parts.append(sec_data.financials_as_text(report))
    except market_data.MarketDataError:
        pass
    return "\n\n".join(p for p in parts if p)


def _thread_context(thread, current_user, membership, grants, db) -> str:
    """Text of everything in a thread that this user may see and the AI may read."""
    def visible(items):
        items = filter_ai_visible(items, parent_thread=thread)
        return filter_visible(items, current_user, membership, parent_thread=thread, grants=grants)

    channels = visible(db.query(models.Channel).filter(models.Channel.thread_id == thread.id).all())
    documents = visible(db.query(models.Document).filter(models.Document.thread_id == thread.id).all())
    sticky_notes = visible(db.query(models.StickyNote).filter(models.StickyNote.thread_id == thread.id).all())
    tasks = visible(db.query(models.Task).filter(models.Task.thread_id == thread.id).all())

    header = f"Pitch: {thread.title}"
    if thread.ticker:
        header += f" ({thread.ticker}, {thread.direction})"
    context_parts = [header]
    for section in ("thesis", "risks", "catalysts", "valuation"):
        if getattr(thread, section):
            context_parts.append(f"\nCurrent {section} section:\n{getattr(thread, section)}")
    for ch in channels:
        msgs = db.query(models.Message).filter(models.Message.channel_id == ch.id).order_by(models.Message.created_at.desc()).limit(20).all()
        if msgs:
            context_parts.append(f"\nChat '{ch.name}':")
            for m in reversed(msgs):
                context_parts.append(f"  [{m.role}]: {m.content[:500]}")
    for doc in documents:
        context_parts.append(f"\nDocument '{doc.title}': {doc.content[:2000]}")
    for note in sticky_notes:
        context_parts.append(f"\nSticky note: {note.content[:300]}")
    for task in tasks:
        status = "done" if task.done else "pending"
        context_parts.append(f"\nTask [{status}]: {task.title}")
    return "\n".join(context_parts)


@router.post("/threads/{thread_id}/summarize", response_model=schemas.ThreadSummaryResponse)
@limiter.limit("10/minute")
def summarize_thread(request: Request, thread_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread, project, membership = _get_project_for_thread(thread_id, current_user, db, "viewer")
    grants = load_user_grants(db, current_user.id)
    require_view(thread, current_user, membership, grants=grants)
    if not openai_client:
        raise HTTPException(status_code=503, detail="AI features are disabled")
    context = _thread_context(thread, current_user, membership, grants, db)
    resp = openai_client.chat.completions.create(
        model="gpt-4.1-mini",
        messages=[
            {"role": "system", "content": "Summarize this project thread concisely. Include key points, decisions, and status. Keep it under 200 words."},
            {"role": "user", "content": context},
        ],
        max_tokens=400,
    )
    return schemas.ThreadSummaryResponse(summary=resp.choices[0].message.content)


PITCH_DRAFT_PROMPT = (
    "You are a senior analyst at a student investment club helping a team write a stock pitch. "
    "Using ONLY the team's research notes and the company data below, draft four sections in concise markdown bullet points:\n"
    "- thesis: why the stock is mispriced and what the market is missing (2-4 bullets)\n"
    "- risks: what would make the thesis wrong, most serious first (2-4 bullets)\n"
    "- catalysts: specific events that could close the gap, with timing if known (2-4 bullets)\n"
    "- valuation: how the team values it and the implied upside/downside (1-3 bullets)\n"
    "If the notes don't cover a section, write a single bullet saying what research is missing. "
    "You may cite figures from the SEC-reported financials and market data provided, marking them "
    "\"(SEC filing)\" or \"(market data)\", and you may use well-known public facts about the company. "
    "Never invent numbers, price targets or analysis the team has not done, and never claim the team "
    "used a method the notes don't mention. "
    'Respond in JSON: {"thesis": "...", "risks": "...", "catalysts": "...", "valuation": "..."}'
)


@router.post("/threads/{thread_id}/pitch/draft", response_model=schemas.PitchDraftOut)
@limiter.limit("6/minute")
def draft_pitch(request: Request, thread_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    """AI-draft the pitch sections from the team's research. Returns the draft without saving it."""
    thread, project, membership = _get_project_for_thread(thread_id, current_user, db, "editor")
    grants = load_user_grants(db, current_user.id)
    require_edit(thread, current_user, membership, grants=grants)
    if not openai_client:
        raise HTTPException(status_code=503, detail="AI features are disabled")
    context = _thread_context(thread, current_user, membership, grants, db)
    company = _company_data_context(thread.ticker)
    if company:
        context += "\n\n--- Company data ---\n" + company
    context = f"Today is {date.today():%d %B %Y}. Every SEC figure below has already been reported (past results).\n\n" + context
    resp = openai_client.chat.completions.create(
        model="gpt-4.1-mini",
        messages=[
            {"role": "system", "content": PITCH_DRAFT_PROMPT},
            {"role": "user", "content": context},
        ],
        response_format={"type": "json_object"},
        max_tokens=1200,
    )
    try:
        data = json.loads(resp.choices[0].message.content)
    except (json.JSONDecodeError, TypeError):
        raise HTTPException(status_code=502, detail="The AI returned an unreadable draft. Try again.")
    return schemas.PitchDraftOut(**{k: str(data.get(k) or "") for k in ("thesis", "risks", "catalysts", "valuation")})


CRITIQUE_PROMPT = (
    "You are the most sceptical member of a student investment club's investment committee. "
    "Your job is to find the holes in this pitch before the club votes on it. Read the pitch memo, "
    "the team's research and the company data below, then attack the thesis:\n"
    "- Find the weakest assumptions, and where the memo contradicts the reported figures or market data.\n"
    "- Ask whether the valuation already prices in the thesis (what does the market already know?).\n"
    "- Flag risks the memo underweights, and argue the bear case.\n"
    "Ground every challenge in the material provided and say where it comes from: \"(SEC filing)\", "
    "\"(market data)\", \"(memo)\" or \"(team notes)\". SEC figures are past reported results, not "
    "forecasts. Never invent numbers. Be direct and specific; "
    "generic risks like \"the market could fall\" are not useful.\n"
    "Give 3 to 5 challenges, most serious first. Severity: high = could sink the thesis, "
    "medium = must be addressed before the vote, low = worth checking.\n"
    'Respond in JSON: {"verdict": "one sentence on the pitch\'s biggest weakness", '
    '"challenges": [{"title": "short headline", "argument": "2-4 sentences", "severity": "high|medium|low", '
    '"question": "the question the team must answer"}], '
    '"missing_research": ["specific research the team hasn\'t done yet"]}'
)


def _critique_out(thread) -> schemas.CritiqueOut | None:
    if not thread.critique:
        return None
    by = thread.critique_by
    return schemas.CritiqueOut(
        **thread.critique, created_at=thread.critique_at,
        by_name=(by.display_name or by.email.split("@")[0]) if by else None,
    )


@router.get("/threads/{thread_id}/pitch/critique", response_model=schemas.CritiqueOut | None)
def get_critique(request: Request, thread_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread, project, membership = _get_project_for_thread(thread_id, current_user, db, "viewer")
    require_view(thread, current_user, membership, grants=load_user_grants(db, current_user.id))
    return _critique_out(thread)


@router.post("/threads/{thread_id}/pitch/critique", response_model=schemas.CritiqueOut)
@limiter.limit("6/minute")
def run_critique(request: Request, thread_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Devil's advocate: the AI attacks the thesis. The result is saved on the pitch for the whole team."""
    thread, project, membership = _get_project_for_thread(thread_id, current_user, db, "editor")
    grants = load_user_grants(db, current_user.id)
    require_edit(thread, current_user, membership, grants=grants)
    if not openai_client:
        raise HTTPException(status_code=503, detail="AI features are disabled")
    if not any(getattr(thread, f) for f in ("thesis", "risks", "catalysts", "valuation")):
        raise HTTPException(status_code=409, detail="Write (or AI-draft) the pitch memo first: there's no thesis to challenge yet.")

    memo = "\n\n".join(f"{f.upper()}:\n{getattr(thread, f)}" for f in ("thesis", "risks", "catalysts", "valuation")
                       if getattr(thread, f))
    context = (f"--- Pitch memo ({thread.direction}) ---\n{memo}\n\n--- Team research ---\n"
               + _thread_context(thread, current_user, membership, grants, db))
    company = _company_data_context(thread.ticker)
    if company:
        context += "\n\n--- Company data ---\n" + company
    context = f"Today is {date.today():%d %B %Y}. Every SEC figure below has already been reported (past results).\n\n" + context

    resp = openai_client.chat.completions.create(
        model="gpt-4.1-mini",
        messages=[{"role": "system", "content": CRITIQUE_PROMPT}, {"role": "user", "content": context}],
        response_format={"type": "json_object"},
        max_tokens=1500,
    )
    try:
        data = json.loads(resp.choices[0].message.content)
        critique = schemas.CritiqueOut(
            verdict=str(data.get("verdict") or ""),
            challenges=[schemas.CritiqueChallenge(**c) for c in data.get("challenges", [])][:5],
            missing_research=[str(m) for m in data.get("missing_research", [])][:6],
        )
    except (json.JSONDecodeError, TypeError, ValueError):
        raise HTTPException(status_code=502, detail="The AI returned an unreadable critique. Try again.")

    thread.critique = critique.model_dump(include={"verdict", "challenges", "missing_research"})
    thread.critique_at = datetime.utcnow()
    thread.critique_by_id = current_user.id
    db.commit()
    db.refresh(thread)
    return _critique_out(thread)
