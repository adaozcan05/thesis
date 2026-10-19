"""
Pitch voting and the fund's decision log.

While a pitch is in the "voting" stage, members (editor and above) cast Buy,
Hold or Pass. Individual choices stay hidden until the vote closes so nobody
anchors on the first vote. An admin closes the vote: it passes when more
than half of the votes cast are Buy. Closing snapshots the ballots and the
share price into a PitchDecision, deletes the live votes (so the pitch can be
re-voted later) and moves the pitch to approved or rejected.
"""
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..access import require_view, load_user_grants, filter_visible
from ..auth import get_current_user, get_db
from ..dependencies import _get_project_for_thread, _require_role, ROLE_LEVELS, limiter
from ..services import market_data
from .. import models, schemas

router = APIRouter(tags=["votes"])

VOTER_ROLES = ("editor", "admin", "owner")


def _display_name(user: models.User | None) -> str:
    if not user:
        return "Former member"
    return user.display_name or user.email.split("@")[0]


def _visible_thread(thread_id, user, db, min_role="viewer"):
    thread, project, membership = _get_project_for_thread(thread_id, user, db, min_role)
    require_view(thread, user, membership, grants=load_user_grants(db, user.id))
    return thread, project, membership


def _decision_out(d: models.PitchDecision) -> schemas.DecisionOut:
    return schemas.DecisionOut(
        id=d.id, thread_id=d.thread_id, pitch_title=d.thread.title if d.thread else "",
        outcome=d.outcome, buy_count=d.buy_count, hold_count=d.hold_count, pass_count=d.pass_count,
        ballots=d.ballots or [], note=d.note, ticker=d.ticker, direction=d.direction,
        price=d.price, currency=d.currency, decided_by_name=_display_name(d.decided_by) if d.decided_by_id else None,
        created_at=d.created_at,
    )


@router.get("/threads/{thread_id}/votes", response_model=schemas.VoteStatusOut)
def vote_status(request: Request, thread_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread, project, membership = _visible_thread(thread_id, current_user, db)
    votes = db.query(models.PitchVote).filter(models.PitchVote.thread_id == thread_id).order_by(models.PitchVote.created_at).all()
    mine = next((v for v in votes if v.user_id == current_user.id), None)
    eligible = (db.query(models.ProjectMember)
                .filter(models.ProjectMember.project_id == project.id, models.ProjectMember.role.in_(VOTER_ROLES))
                .count())
    is_open = thread.stage == "voting"
    level = ROLE_LEVELS.get(membership.role, 0)
    return schemas.VoteStatusOut(
        open=is_open,
        my_vote=schemas.MyVoteOut(choice=mine.choice, comment=mine.comment) if mine else None,
        voters=[schemas.VoterOut(user_id=v.user_id, name=_display_name(v.user)) for v in votes],
        eligible_count=eligible,
        can_vote=is_open and level >= ROLE_LEVELS["editor"],
        can_close=is_open and level >= ROLE_LEVELS["admin"] and len(votes) > 0,
    )


@router.put("/threads/{thread_id}/vote", response_model=schemas.MyVoteOut)
@limiter.limit("30/minute")
def cast_vote(request: Request, thread_id: int, payload: schemas.VoteCast, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread, project, membership = _visible_thread(thread_id, current_user, db, "editor")
    if thread.stage != "voting":
        raise HTTPException(status_code=409, detail="Voting isn't open for this pitch")
    vote = db.query(models.PitchVote).filter_by(thread_id=thread_id, user_id=current_user.id).first()
    if vote:
        vote.choice = payload.choice
        vote.comment = payload.comment or None
    else:
        vote = models.PitchVote(thread_id=thread_id, user_id=current_user.id, choice=payload.choice, comment=payload.comment or None)
        db.add(vote)
    db.commit()
    return schemas.MyVoteOut(choice=vote.choice, comment=vote.comment)


@router.delete("/threads/{thread_id}/vote", status_code=204)
def withdraw_vote(request: Request, thread_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread, project, membership = _visible_thread(thread_id, current_user, db, "editor")
    if thread.stage != "voting":
        raise HTTPException(status_code=409, detail="Voting isn't open for this pitch")
    db.query(models.PitchVote).filter_by(thread_id=thread_id, user_id=current_user.id).delete()
    db.commit()


@router.post("/threads/{thread_id}/vote/close", response_model=schemas.DecisionOut)
@limiter.limit("10/minute")
def close_vote(request: Request, thread_id: int, payload: schemas.VoteClose, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread, project, membership = _visible_thread(thread_id, current_user, db, "admin")
    if thread.stage != "voting":
        raise HTTPException(status_code=409, detail="Voting isn't open for this pitch")
    votes = db.query(models.PitchVote).filter(models.PitchVote.thread_id == thread_id).order_by(models.PitchVote.created_at).all()
    if not votes:
        raise HTTPException(status_code=409, detail="Nobody has voted yet")

    counts = {c: sum(1 for v in votes if v.choice == c) for c in ("buy", "hold", "pass")}
    outcome = "approved" if counts["buy"] * 2 > len(votes) else "rejected"

    price = currency = None
    if thread.ticker:
        try:
            q = market_data.get_quote(thread.ticker)
            price, currency = q["price"], q["currency"]
        except market_data.MarketDataError:
            pass  # the decision still stands without a price snapshot

    decision = models.PitchDecision(
        project_id=project.id, thread_id=thread.id, outcome=outcome,
        buy_count=counts["buy"], hold_count=counts["hold"], pass_count=counts["pass"],
        ballots=[{"name": _display_name(v.user), "choice": v.choice, "comment": v.comment} for v in votes],
        note=payload.note or None, ticker=thread.ticker, direction=thread.direction,
        price=price, currency=currency, decided_by_id=current_user.id,
    )
    db.add(decision)
    for v in votes:
        db.delete(v)
    thread.stage = outcome
    db.commit()
    db.refresh(decision)
    return _decision_out(decision)


@router.get("/threads/{thread_id}/decisions", response_model=List[schemas.DecisionOut])
def pitch_decisions(request: Request, thread_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _visible_thread(thread_id, current_user, db)
    rows = (db.query(models.PitchDecision).filter(models.PitchDecision.thread_id == thread_id)
            .order_by(models.PitchDecision.created_at.desc()).all())
    return [_decision_out(d) for d in rows]


@router.get("/projects/{project_id}/decisions", response_model=List[schemas.DecisionOut])
def fund_decisions(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    """The fund's decision log, newest first, limited to pitches this user can see."""
    project, membership = _require_role(project_id, current_user, db, "viewer")
    rows = (db.query(models.PitchDecision).filter(models.PitchDecision.project_id == project_id)
            .order_by(models.PitchDecision.created_at.desc()).all())
    grants = load_user_grants(db, current_user.id)
    visible_ids = {t.id for t in filter_visible([d.thread for d in rows if d.thread], current_user, membership, grants=grants)}
    return [_decision_out(d) for d in rows if d.thread_id in visible_ids]
