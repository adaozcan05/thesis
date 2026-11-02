import re
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy.orm import Session

from ..auth import get_current_user, get_db
from ..dependencies import _require_role, limiter
from ..services import market_data, sec_data
from .. import models, schemas

router = APIRouter(tags=["market"])

_TICKER_RE = re.compile(schemas.TICKER_PATTERN)


def _clean_ticker(ticker: str) -> str:
    ticker = ticker.strip().upper()
    if not _TICKER_RE.match(ticker):
        raise HTTPException(status_code=422, detail="Invalid ticker")
    return ticker


# --- Market data (any logged-in user; results are public market data) ---

@router.get("/market/quote/{ticker}", response_model=schemas.QuoteOut)
@limiter.limit("60/minute")
def quote(request: Request, ticker: str, current_user: models.User = Depends(get_current_user)):
    try:
        return market_data.get_quote(_clean_ticker(ticker))
    except market_data.MarketDataError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.get("/market/quotes", response_model=dict[str, schemas.QuoteOut | None])
@limiter.limit("30/minute")
def quotes(request: Request, tickers: str = Query(..., max_length=400), current_user: models.User = Depends(get_current_user)):
    """Comma-separated tickers. Unknown tickers come back as null."""
    cleaned = list(dict.fromkeys(_clean_ticker(t) for t in tickers.split(",") if t.strip()))
    if len(cleaned) > 40:
        raise HTTPException(status_code=422, detail="At most 40 tickers per request")
    return market_data.get_quotes(cleaned)


@router.get("/market/history/{ticker}", response_model=schemas.PriceHistoryOut)
@limiter.limit("60/minute")
def history(request: Request, ticker: str, range: str = Query("1y", pattern="^(1m|6m|1y|5y)$"),
            current_user: models.User = Depends(get_current_user)):
    ticker = _clean_ticker(ticker)
    try:
        points = market_data.get_history(ticker, range)
    except market_data.MarketDataError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    return schemas.PriceHistoryOut(ticker=ticker, range=range, points=points)


@router.get("/market/sec/{ticker}", response_model=schemas.SecReportOut)
@limiter.limit("30/minute")
def sec_report(request: Request, ticker: str, current_user: models.User = Depends(get_current_user)):
    """Recent SEC filings and reported annual financials. Most non-US listings aren't SEC filers."""
    ticker = _clean_ticker(ticker)
    try:
        report = sec_data.company_report(ticker)
    except market_data.MarketDataError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    if not report:
        return schemas.SecReportOut(ticker=ticker, sec_filer=False)
    return schemas.SecReportOut(ticker=ticker, sec_filer=True, cik=report["cik"], name=report["name"],
                                filings=report["filings"], financials=report["financials"])


# --- Fund watchlist ---

def _item_out(item: models.WatchlistItem) -> schemas.WatchlistItemOut:
    return schemas.WatchlistItemOut(
        id=item.id, ticker=item.ticker, note=item.note, created_at=item.created_at,
        added_by_email=item.added_by.email if item.added_by else None,
    )


@router.get("/projects/{project_id}/watchlist", response_model=List[schemas.WatchlistItemOut])
def list_watchlist(request: Request, project_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_role(project_id, current_user, db, "viewer")
    items = (db.query(models.WatchlistItem)
             .filter(models.WatchlistItem.project_id == project_id)
             .order_by(models.WatchlistItem.created_at.desc()).all())
    return [_item_out(i) for i in items]


@router.post("/projects/{project_id}/watchlist", response_model=schemas.WatchlistItemOut, status_code=201)
@limiter.limit("30/minute")
def add_to_watchlist(request: Request, project_id: int, payload: schemas.WatchlistCreate,
                     current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_role(project_id, current_user, db, "editor")
    ticker = _clean_ticker(payload.ticker)
    exists = db.query(models.WatchlistItem).filter_by(project_id=project_id, ticker=ticker).first()
    if exists:
        raise HTTPException(status_code=409, detail=f"{ticker} is already on the watchlist")
    # Reject typos up front so the watchlist only holds real tickers
    try:
        market_data.get_quote(ticker)
    except market_data.MarketDataError:
        raise HTTPException(status_code=422, detail=f"Couldn't find market data for {ticker}. Check the ticker (London: RR.L, Paris: MC.PA).")
    item = models.WatchlistItem(project_id=project_id, ticker=ticker, note=payload.note or None, added_by_id=current_user.id)
    db.add(item)
    db.commit()
    db.refresh(item)
    return _item_out(item)


@router.delete("/watchlist/{item_id}", status_code=204)
def remove_from_watchlist(request: Request, item_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    item = db.get(models.WatchlistItem, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Not found")
    _require_role(item.project_id, current_user, db, "editor")
    db.delete(item)
    db.commit()
