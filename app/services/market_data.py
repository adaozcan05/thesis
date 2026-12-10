"""
Market data: quotes, key stats and price history.

Uses yfinance (Yahoo Finance's public endpoints, no API key). It is unofficial
and occasionally slow or rate-limited, so every result is cached in memory and
failures surface as MarketDataError rather than crashing a request. To switch
to a paid provider later, reimplement the three public functions below.
"""
import logging
import math
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import yfinance as yf

logger = logging.getLogger(__name__)

QUOTE_TTL = 5 * 60          # seconds
HISTORY_TTL = 60 * 60
RANGES = {
    # range -> (yfinance period, bar interval)
    "1m": ("1mo", "1d"),
    "6m": ("6mo", "1d"),
    "1y": ("1y", "1d"),
    "5y": ("5y", "1wk"),
}


class MarketDataError(Exception):
    """The ticker is unknown or the data provider failed."""


_cache: dict[tuple, tuple[float, object]] = {}
_cache_lock = threading.Lock()


def _cached(key: tuple, ttl: int, fetch):
    now = time.time()
    with _cache_lock:
        hit = _cache.get(key)
        if hit and now - hit[0] < ttl:
            return hit[1]
    value = fetch()
    with _cache_lock:
        _cache[key] = (now, value)
    return value


def _unit_scale(currency: str | None) -> tuple[str | None, float]:
    """London prices come in pence ("GBp"); report them in pounds."""
    if currency == "GBp":
        return "GBP", 0.01
    return currency, 1.0


def _num(value):
    """Yahoo returns None, NaN or 'Infinity' for missing values."""
    try:
        f = float(value)
    except (TypeError, ValueError):
        return None
    return f if math.isfinite(f) else None


def _fetch_quote(ticker: str) -> dict:
    t = yf.Ticker(ticker)
    try:
        fast = t.fast_info
        price = _num(fast.last_price)
        prev_close = _num(fast.previous_close)
        currency = fast.currency
    except Exception as exc:  # yfinance raises KeyError etc. for unknown symbols
        raise MarketDataError(f"No market data for {ticker}") from exc
    if price is None:
        raise MarketDataError(f"No market data for {ticker}")

    try:
        info = t.info or {}
    except Exception:
        logger.info("Key stats unavailable for %s", ticker, exc_info=True)
        info = {}

    currency, scale = _unit_scale(currency)
    change_pct = (price / prev_close - 1) * 100 if prev_close else None
    dividend_yield = _num(info.get("dividendYield"))  # already a percentage

    return {
        "ticker": ticker,
        "name": info.get("longName") or info.get("shortName"),
        "exchange": info.get("fullExchangeName") or info.get("exchange"),
        "currency": currency,
        "price": price * scale,
        "previous_close": prev_close * scale if prev_close else None,
        "change_pct": change_pct,
        "market_cap": _num(info.get("marketCap")),  # already in the major unit
        "pe_trailing": _num(info.get("trailingPE")),
        "pe_forward": _num(info.get("forwardPE")),
        "dividend_yield": dividend_yield,
        "beta": _num(info.get("beta")),
        "year_high": (_num(fast.year_high) or 0) * scale or None,
        "year_low": (_num(fast.year_low) or 0) * scale or None,
        "sector": info.get("sector"),
        "industry": info.get("industry"),
        "as_of": time.time(),
    }


def get_quote(ticker: str) -> dict:
    return _cached(("quote", ticker), QUOTE_TTL, lambda: _fetch_quote(ticker))


def get_quotes(tickers: list[str]) -> dict[str, dict | None]:
    """Quotes for several tickers in parallel; unknown tickers map to None."""
    def one(tk):
        try:
            return tk, get_quote(tk)
        except MarketDataError:
            return tk, None
    with ThreadPoolExecutor(max_workers=6) as pool:
        return dict(pool.map(one, tickers))


def get_history(ticker: str, range_: str) -> list[dict]:
    period, interval = RANGES[range_]

    def fetch():
        try:
            df = yf.Ticker(ticker).history(period=period, interval=interval, auto_adjust=True)
        except Exception as exc:
            raise MarketDataError(f"No price history for {ticker}") from exc
        if df.empty:
            raise MarketDataError(f"No price history for {ticker}")
        try:
            currency = yf.Ticker(ticker).fast_info.currency
        except Exception:
            logger.debug("Currency unavailable for %s", ticker, exc_info=True)
            currency = None
        _, scale = _unit_scale(currency)
        return [
            {"date": idx.strftime("%Y-%m-%d"), "close": round(float(close) * scale, 4)}
            for idx, close in df["Close"].items()
            if not math.isnan(close)
        ]

    return _cached(("history", ticker, range_), HISTORY_TTL, fetch)


def get_daily_closes(ticker: str, start) -> list[tuple]:
    """Daily (date, close) from `start` to today.

    Uses the split-adjusted but *not* dividend-adjusted close, so stock returns
    are price returns, comparable with the S&P 500 price index (^GSPC).
    One long window is fetched and cached per ticker, so requests with
    different start dates share the cache.
    """
    def fetch():
        try:
            t = yf.Ticker(ticker)
            df = t.history(period="6y", interval="1d", auto_adjust=False)
        except Exception as exc:
            raise MarketDataError(f"No price history for {ticker}") from exc
        if df.empty:
            raise MarketDataError(f"No price history for {ticker}")
        try:
            currency = t.fast_info.currency
        except Exception:
            logger.debug("Currency unavailable for %s", ticker, exc_info=True)
            currency = None
        _, scale = _unit_scale(currency)
        return [(idx.date(), float(close) * scale) for idx, close in df["Close"].items() if not math.isnan(close)]

    rows = _cached(("daily", ticker), HISTORY_TTL, fetch)
    return [r for r in rows if r[0] >= start]
