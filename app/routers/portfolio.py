"""The fund's paper portfolio and its performance against the S&P 500."""
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..access import filter_visible, load_user_grants
from ..auth import get_current_user, get_db
from ..dependencies import _require_role, limiter
from ..services import market_data
from ..services.portfolio import PositionInput, compute
from .. import models, schemas

router = APIRouter(tags=["portfolio"])

BENCHMARK = "^GSPC"  # S&P 500 price index
BENCHMARK_NAME = "S&P 500"
MAX_BACKDATE = timedelta(days=5 * 365)


def _check_date(d: date, label: str) -> date:
    today = date.today()
    if d > today:
        raise HTTPException(status_code=422, detail=f"The {label} date can't be in the future")
    if d < today - MAX_BACKDATE:
        raise HTTPException(status_code=422, detail=f"The {label} date can be at most 5 years ago")
    return d


@router.get("/projects/{project_id}/portfolio", response_model=schemas.PortfolioOut)
@limiter.limit("30/minute")
def get_portfolio(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    project, membership = _require_role(project_id, current_user, db, "viewer")
    rows = (db.query(models.Position).filter(models.Position.project_id == project_id)
            .order_by(models.Position.entry_date).all())
    if not rows:
        return schemas.PortfolioOut(benchmark=BENCHMARK_NAME, summary=schemas.PortfolioSummary())

    # The portfolio is fund-wide, but a pitch the user can't see shows without its title
    grants = load_user_grants(db, current_user.id)
    visible = {t.id for t in filter_visible([r.thread for r in rows if r.thread], current_user, membership, grants=grants)}

    start = min(r.entry_date for r in rows) - timedelta(days=7)  # a little earlier, to price weekend entries
    tickers = sorted({r.ticker for r in rows})
    warnings: list[str] = []

    def fetch(t):
        try:
            return t, market_data.get_daily_closes(t, start)
        except market_data.MarketDataError:
            return t, None

    with ThreadPoolExecutor(max_workers=6) as pool:
        fetched = dict(pool.map(fetch, tickers + [BENCHMARK]))
    bench = fetched.pop(BENCHMARK)
    if bench is None:
        raise HTTPException(status_code=503, detail="S&P 500 data is unavailable right now. Try again shortly.")
    closes = {t: c for t, c in fetched.items() if c}
    warnings += [f"No price data for {t}; it's left out of the performance figures." for t, c in fetched.items() if not c]

    quotes = market_data.get_quotes(tickers)
    inputs = [PositionInput(r.id, r.ticker, r.direction, r.weight, r.entry_date, r.exit_date) for r in rows]
    results, series, summary = compute(inputs, closes, bench, date.today())

    positions = []
    for r in rows:
        res = results[r.id]
        q = quotes.get(r.ticker)
        is_open = r.exit_date is None
        positions.append(schemas.PositionOut(
            id=r.id, thread_id=r.thread_id,
            pitch_title=(r.thread.title if r.thread_id in visible else "Private pitch") if r.thread else None,
            ticker=r.ticker, direction=r.direction, weight=r.weight,
            entry_date=r.entry_date, exit_date=r.exit_date, status="open" if is_open else "closed",
            currency=q["currency"] if q else None,
            entry_price=res.entry_price,
            last_price=(q["price"] if is_open and q else res.last_price),
            return_pct=res.return_pct, benchmark_return_pct=res.benchmark_return_pct, excess_pct=res.excess_pct,
        ))

    return schemas.PortfolioOut(
        benchmark=BENCHMARK_NAME,
        summary=schemas.PortfolioSummary(**summary),
        positions=positions,
        series=[schemas.PerformancePoint(date=d, fund=round(f, 4), benchmark=round(b, 4)) for d, f, b in series],
        data_warnings=warnings,
    )


@router.post("/projects/{project_id}/positions", response_model=schemas.PositionOut, status_code=201)
@limiter.limit("20/minute")
def open_position(request: Request, project_id: int, payload: schemas.PositionOpen,
                  current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_role(project_id, current_user, db, "admin")
    thread = db.get(models.Thread, payload.thread_id)
    if not thread or thread.project_id != project_id:
        raise HTTPException(status_code=404, detail="Pitch not found")
    if thread.stage not in ("approved", "in_portfolio"):
        raise HTTPException(status_code=409, detail="Only approved pitches can go into the portfolio")
    if not thread.ticker:
        raise HTTPException(status_code=422, detail="This pitch has no ticker")
    if db.query(models.Position).filter_by(thread_id=thread.id, exit_date=None).first():
        raise HTTPException(status_code=409, detail="This pitch already has an open position")

    open_weight = sum(p.weight for p in db.query(models.Position).filter_by(project_id=project_id, exit_date=None))
    if open_weight + payload.weight > 100 + 1e-9:
        raise HTTPException(status_code=422, detail=f"Only {100 - open_weight:.1f}% of the fund is uninvested")

    entry = _check_date(payload.entry_date or date.today(), "entry")
    try:
        market_data.get_daily_closes(thread.ticker, entry - timedelta(days=7))
    except market_data.MarketDataError:
        raise HTTPException(status_code=422, detail=f"No price history for {thread.ticker}")

    pos = models.Position(
        project_id=project_id, thread_id=thread.id, ticker=thread.ticker, direction=thread.direction,
        weight=payload.weight, entry_date=entry, opened_by_id=current_user.id,
    )
    db.add(pos)
    thread.stage = "in_portfolio"
    db.commit()
    db.refresh(pos)
    return schemas.PositionOut(
        id=pos.id, thread_id=thread.id, pitch_title=thread.title, ticker=pos.ticker, direction=pos.direction,
        weight=pos.weight, entry_date=pos.entry_date, status="open",
    )


@router.post("/positions/{position_id}/close", response_model=schemas.PositionOut)
@limiter.limit("20/minute")
def close_position(request: Request, position_id: int, payload: schemas.PositionClose,
                   current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    pos = db.get(models.Position, position_id)
    if not pos:
        raise HTTPException(status_code=404, detail="Position not found")
    _require_role(pos.project_id, current_user, db, "admin")
    if pos.exit_date:
        raise HTTPException(status_code=409, detail="Position is already closed")
    exit_date = _check_date(payload.exit_date or date.today(), "exit")
    if exit_date < pos.entry_date:
        raise HTTPException(status_code=422, detail="The exit date is before the entry date")
    pos.exit_date = exit_date
    if pos.thread and pos.thread.stage == "in_portfolio":
        pos.thread.stage = "closed"
    db.commit()
    return schemas.PositionOut(
        id=pos.id, thread_id=pos.thread_id, pitch_title=pos.thread.title if pos.thread else None,
        ticker=pos.ticker, direction=pos.direction, weight=pos.weight,
        entry_date=pos.entry_date, exit_date=pos.exit_date, status="closed",
    )


@router.delete("/positions/{position_id}", status_code=204)
def delete_position(request: Request, position_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Remove a position entered by mistake. Closing is the normal way to exit."""
    pos = db.get(models.Position, position_id)
    if not pos:
        raise HTTPException(status_code=404, detail="Position not found")
    _require_role(pos.project_id, current_user, db, "admin")
    if pos.thread and pos.thread.stage == "in_portfolio" and pos.exit_date is None:
        pos.thread.stage = "approved"
    db.delete(pos)
    db.commit()
