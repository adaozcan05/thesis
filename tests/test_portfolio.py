from datetime import date

from app.services.portfolio import PositionInput, compute

D = date
BENCH = [(D(2026, 1, 1), 100.0), (D(2026, 1, 2), 110.0), (D(2026, 1, 5), 121.0)]


def test_long_position_vs_benchmark():
    pos = [PositionInput(1, "AAA", "long", 50, D(2026, 1, 1))]
    closes = {"AAA": [(D(2026, 1, 1), 10.0), (D(2026, 1, 2), 15.0), (D(2026, 1, 5), 20.0)]}
    results, series, summary = compute(pos, closes, BENCH, D(2026, 1, 5))
    r = results[1]
    assert r.entry_price == 10 and r.last_price == 20
    assert round(r.return_pct, 6) == 100.0          # 10 -> 20
    assert round(r.benchmark_return_pct, 6) == 21.0  # 100 -> 121
    assert round(r.excess_pct, 6) == 79.0
    # Half the fund doubled: fund up 50%; half the fund in the index: up 10.5%
    assert round(series[-1][1], 6) == 150.0
    assert round(series[-1][2], 6) == 110.5
    assert summary["cash_weight"] == 50


def test_short_position_gains_when_price_falls():
    pos = [PositionInput(1, "AAA", "short", 100, D(2026, 1, 1))]
    closes = {"AAA": [(D(2026, 1, 1), 10.0), (D(2026, 1, 5), 8.0)]}
    results, _, _ = compute(pos, closes, BENCH, D(2026, 1, 5))
    assert round(results[1].return_pct, 6) == 20.0


def test_closed_position_freezes_at_exit():
    pos = [PositionInput(1, "AAA", "long", 100, D(2026, 1, 1), exit_date=D(2026, 1, 2))]
    closes = {"AAA": [(D(2026, 1, 1), 10.0), (D(2026, 1, 2), 12.0), (D(2026, 1, 5), 5.0)]}
    results, series, summary = compute(pos, closes, BENCH, D(2026, 1, 5))
    assert round(results[1].return_pct, 6) == 20.0          # exit at 12, the later crash doesn't count
    assert round(results[1].benchmark_return_pct, 6) == 10.0
    assert round(series[-1][1], 6) == 120.0
    assert summary["invested_weight"] == 0


def test_weekend_entry_uses_next_trading_day_and_holidays_carry_forward():
    pos = [PositionInput(1, "AAA", "long", 100, D(2026, 1, 3))]  # a Saturday
    # AAA has no quote on 5 Jan (local holiday); bench does
    closes = {"AAA": [(D(2026, 1, 2), 10.0), (D(2026, 1, 6), 11.0)]}
    bench = BENCH + [(D(2026, 1, 6), 121.0)]
    results, series, _ = compute(pos, closes, bench, D(2026, 1, 6))
    assert results[1].entry_price == 11.0  # first close on/after the entry date
    assert [p[0] for p in series] == [D(2026, 1, 5), D(2026, 1, 6)]
    # On 5 Jan the stock hasn't traded since the entry date, so no gain or loss yet
    assert series[0][1] == 100.0
    assert round(series[1][1], 6) == 100.0  # entered at 11, still 11


def test_empty_portfolio():
    results, series, summary = compute([], {}, BENCH, D(2026, 1, 5))
    assert results == {} and series == []
    assert summary["fund_return_pct"] is None and summary["cash_weight"] == 100
