"""
Paper-portfolio performance against a benchmark.

Model: the fund starts with capital indexed to 100. Each position puts
`weight`% of that capital into a stock on its entry date and, if closed,
takes it out on its exit date. Uninvested capital is cash earning nothing.

    fund(t)      = 100 × (1 + Σ weightᵢ/100 × rᵢ(t))
    benchmark(t) = 100 × (1 + Σ weightᵢ/100 × bᵢ(t))

rᵢ(t) is the position's price return from entry to min(t, exit), negated
for shorts; bᵢ(t) is the benchmark's return over the same dates. So the
benchmark line answers "what if every allocation had gone into the index
instead?". Returns are in each stock's own currency (FX is ignored).

This module is pure (no I/O) so it can be unit-tested.
"""
from bisect import bisect_left, bisect_right
from dataclasses import dataclass
from datetime import date


@dataclass
class PositionInput:
    id: int
    ticker: str
    direction: str
    weight: float
    entry_date: date
    exit_date: date | None = None


@dataclass
class PositionResult:
    entry_price: float | None = None
    last_price: float | None = None
    return_pct: float | None = None
    benchmark_return_pct: float | None = None
    excess_pct: float | None = None


class Series:
    """Sorted daily closes with as-of lookups (markets have different holidays)."""

    def __init__(self, closes: list[tuple[date, float]]):
        closes = sorted(closes)
        self.dates = [d for d, _ in closes]
        self.values = [v for _, v in closes]

    def on_or_after(self, d: date) -> tuple[date, float] | None:
        """Entry: the first close on or after the entry date."""
        i = bisect_left(self.dates, d)
        return (self.dates[i], self.values[i]) if i < len(self.values) else None

    def as_of(self, d: date) -> tuple[date, float] | None:
        """Latest close on or before d."""
        i = bisect_right(self.dates, d) - 1
        return (self.dates[i], self.values[i]) if i >= 0 else None


def _ret(series: Series, entry: date, end: date) -> tuple[float | None, float | None, float | None]:
    """(entry price, price at end, return). Return is None if there's no data or end is before entry."""
    start = series.on_or_after(entry)
    last = series.as_of(end)
    if start is None or end < entry:
        return (start[1] if start else None), None, None
    if last is None or last[0] < start[0]:
        # The entry trade hasn't printed yet (weekend or local holiday): no move so far
        return start[1], start[1], 0.0
    return start[1], last[1], last[1] / start[1] - 1


def compute(positions: list[PositionInput], closes: dict[str, list[tuple[date, float]]],
            benchmark_closes: list[tuple[date, float]], today: date):
    """Returns (results by position id, series [(date, fund, benchmark)], summary dict)."""
    bench = Series(benchmark_closes)
    stock = {t: Series(c) for t, c in closes.items()}
    results: dict[int, PositionResult] = {}

    for p in positions:
        end = min(p.exit_date or today, today)
        s = stock.get(p.ticker)
        res = PositionResult()
        if s:
            res.entry_price, res.last_price, r = _ret(s, p.entry_date, end)
            if r is not None:
                res.return_pct = (-r if p.direction == "short" else r) * 100
        _, _, b = _ret(bench, p.entry_date, end)
        if b is not None:
            res.benchmark_return_pct = b * 100
        if res.return_pct is not None and res.benchmark_return_pct is not None:
            res.excess_pct = res.return_pct - res.benchmark_return_pct
        results[p.id] = res

    series = []
    if positions and bench.dates:
        inception = min(p.entry_date for p in positions)
        for d in (d for d in bench.dates if d >= inception):
            fund = bm = 0.0
            for p in positions:
                if d < p.entry_date or p.ticker not in stock:
                    continue
                end = min(d, p.exit_date) if p.exit_date else d
                _, _, r = _ret(stock[p.ticker], p.entry_date, end)
                _, _, b = _ret(bench, p.entry_date, end)
                if r is None or b is None:
                    continue
                w = p.weight / 100
                fund += w * (-r if p.direction == "short" else r)
                bm += w * b
            series.append((d, 100 * (1 + fund), 100 * (1 + bm)))

    open_weight = sum(p.weight for p in positions if not p.exit_date or p.exit_date > today)
    summary = {
        "inception_date": min((p.entry_date for p in positions), default=None),
        "invested_weight": open_weight,
        "cash_weight": max(0.0, 100 - open_weight),
        "fund_return_pct": series[-1][1] - 100 if series else None,
        "benchmark_return_pct": series[-1][2] - 100 if series else None,
    }
    if series:
        summary["excess_pct"] = summary["fund_return_pct"] - summary["benchmark_return_pct"]
    return results, series, summary
