import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import useProjectStore from "../stores/projectStore";
import { formatPrice, formatPct, formatDay, formatLongDate } from "../format";
import Icon from "./Icon";
import LineChart from "./LineChart";
import { Change } from "./MarketPanel";
import { DirectionBadge } from "./PitchList";

const todayIso = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD in local time

function Tile({ label, value, hint, tone }) {
  return (
    <div className="dv-tile">
      <span className="dv-tile-label">{label}</span>
      <span className={`dv-tile-value ${tone ? `pf-tone-${tone}` : ""}`}>{value}</span>
      {hint && <span className="dv-tile-hint">{hint}</span>}
    </div>
  );
}

function tone(v) {
  return v == null ? null : v > 0 ? "up" : v < 0 ? "down" : null;
}

function OpenPositionForm({ projectId, candidates, cashWeight, onOpened }) {
  const [threadId, setThreadId] = useState("");
  const [weight, setWeight] = useState("5");
  const [entryDate, setEntryDate] = useState(todayIso());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  if (!candidates.length) {
    return (
      <p className="pf-hint">
        <Icon name="info" /> Approved pitches can be added here. Run a committee vote on a pitch to approve it.
      </p>
    );
  }

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.openPosition(projectId, Number(threadId), Number(weight), entryDate);
      setThreadId("");
      onOpened();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="pt-new pf-form" onSubmit={submit}>
      <div className="pt-new-fields">
        <label className="pt-field pt-field-grow">
          <span>Approved pitch</span>
          <select value={threadId} onChange={(e) => setThreadId(e.target.value)} required>
            <option value="" disabled>Choose a pitch…</option>
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>{c.ticker} · {c.title} ({c.direction})</option>
            ))}
          </select>
        </label>
        <label className="pt-field pf-field-weight">
          <span>Weight (% of fund)</span>
          <input type="number" min="0.5" max={cashWeight} step="0.5" value={weight}
            onChange={(e) => setWeight(e.target.value)} required />
        </label>
        <label className="pt-field">
          <span>Entry date</span>
          <input type="date" value={entryDate} max={todayIso()} onChange={(e) => setEntryDate(e.target.value)} required />
        </label>
        <button type="submit" className="pt-btn pt-btn-primary pf-submit" disabled={!threadId || saving}>
          <Icon name="add" /> {saving ? "Adding…" : "Add position"}
        </button>
      </div>
      <p className="wl-hint">
        {cashWeight.toFixed(1)}% of the fund is uninvested. Backdate the entry to record a call the club made earlier;
        the entry price is that day's close.
      </p>
      {error && <p className="pt-error">{error}</p>}
    </form>
  );
}

function PositionsTable({ positions, canAdmin, onOpenPitch, onClose, onRemove, busyId, closed }) {
  return (
    <div className="wl-table-wrap">
      <table className="wl-table">
        <thead>
          <tr>
            <th scope="col">Position</th>
            <th scope="col" className="wl-num">Weight</th>
            <th scope="col">{closed ? "Held" : "Since"}</th>
            <th scope="col" className="wl-num">Entry</th>
            <th scope="col" className="wl-num">{closed ? "Exit" : "Now"}</th>
            <th scope="col" className="wl-num">Return</th>
            <th scope="col" className="wl-num">S&amp;P 500</th>
            <th scope="col" className="wl-num">vs S&amp;P</th>
            {canAdmin && !closed && <th scope="col"><span className="sr-only">Actions</span></th>}
          </tr>
        </thead>
        <tbody>
          {positions.map((p) => (
            <tr key={p.id}>
              <th scope="row">
                <button className="dv-pitch" onClick={() => p.thread_id && onOpenPitch(p.thread_id)} disabled={!p.thread_id}>
                  <span className="pt-ticker">{p.ticker} <DirectionBadge direction={p.direction} /></span>
                  <span className="wl-name">{p.pitch_title || "Deleted pitch"}</span>
                </button>
              </th>
              <td className="wl-num wl-strong">{p.weight}%</td>
              <td className="pf-dates">
                {formatDay(p.entry_date)}
                {closed && <> → {formatDay(p.exit_date)}</>}
              </td>
              <td className="wl-num">{formatPrice(p.entry_price, p.currency)}</td>
              <td className="wl-num">{formatPrice(p.last_price, p.currency)}</td>
              <td className="wl-num"><Change pct={p.return_pct} /></td>
              <td className="wl-num pf-bench">{formatPct(p.benchmark_return_pct, { signed: true })}</td>
              <td className="wl-num">
                {p.excess_pct == null ? "—" : (
                  <span className={`pf-excess pf-tone-${tone(p.excess_pct) || "flat"}`}>
                    {formatPct(p.excess_pct, { signed: true, digits: 1 }).replace("%", " pts")}
                  </span>
                )}
              </td>
              {canAdmin && !closed && (
                <td className="wl-actions">
                  <button className="pt-btn" disabled={busyId === p.id} onClick={() => onClose(p)}>Close</button>
                  <button className="pp-icon-btn" disabled={busyId === p.id} onClick={() => onRemove(p)}
                    title="Remove (entered by mistake)" aria-label={`Remove the ${p.ticker} position`}>
                    <Icon name="delete" />
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function PortfolioView({ projectId, projectName, projectRole }) {
  const openThread = useProjectStore((s) => s.openThread);
  const canAdmin = projectRole === "owner" || projectRole === "admin";
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [busyId, setBusyId] = useState(null);
  const [closing, setClosing] = useState(null); // position being closed
  const [exitDate, setExitDate] = useState(todayIso());

  const load = useCallback(async () => {
    try {
      const [portfolio, board] = await Promise.all([api.getPortfolio(projectId), api.getBoard(projectId)]);
      setData(portfolio);
      setError(null);
      const held = new Set(portfolio.positions.filter((p) => p.status === "open").map((p) => p.thread_id));
      setCandidates((board.threads || []).filter((t) => ["approved", "in_portfolio"].includes(t.stage) && t.ticker && !held.has(t.id)));
    } catch (err) {
      setError(err.message);
    }
  }, [projectId]);

  useEffect(() => { load(); }, [load]);

  const chart = useMemo(() => {
    if (!data?.series?.length) return null;
    return {
      dates: data.series.map((p) => p.date),
      series: [
        { id: "fund", label: projectName, color: "var(--series-fund)", values: data.series.map((p) => p.fund) },
        { id: "bench", label: data.benchmark, color: "var(--series-bench)", values: data.series.map((p) => p.benchmark) },
      ],
    };
  }, [data, projectName]);

  const confirmClose = async () => {
    setBusyId(closing.id);
    try {
      await api.closePosition(closing.id, exitDate);
      setClosing(null);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (p) => {
    if (!confirm(`Remove the ${p.ticker} position? Use this only for a position entered by mistake; to exit, close it instead.`)) return;
    setBusyId(p.id);
    try {
      await api.deletePosition(p.id);
      await load();
    } finally {
      setBusyId(null);
    }
  };

  if (error && !data) return <div className="pt"><p className="pt-error">{error}</p></div>;
  if (!data) return <div className="pt"><div className="pt-loading">Loading portfolio…</div></div>;

  const s = data.summary;
  const open = data.positions.filter((p) => p.status === "open");
  const closed = data.positions.filter((p) => p.status === "closed");

  return (
    <div className="pt">
      <div className="pt-header">
        <div>
          <h1 className="pt-title">Portfolio</h1>
          <p className="pt-subtitle">
            {projectName}&apos;s paper portfolio, measured against putting the same money into the S&amp;P 500.
          </p>
        </div>
      </div>

      {data.positions.length > 0 && (
        <>
          <div className="dv-tiles">
            <Tile label="Fund return" value={formatPct(s.fund_return_pct, { signed: true })} tone={tone(s.fund_return_pct)}
              hint={s.inception_date ? `since ${formatDay(s.inception_date)}` : null} />
            <Tile label={`${data.benchmark}, same allocations`} value={formatPct(s.benchmark_return_pct, { signed: true })} />
            <Tile label="vs S&P 500" tone={tone(s.excess_pct)}
              value={s.excess_pct == null ? "—" : formatPct(s.excess_pct, { signed: true }).replace("%", " pts")}
              hint={s.excess_pct == null ? null : s.excess_pct >= 0 ? "Our picks are ahead of the index" : "The index is ahead of our picks"} />
            <Tile label="Invested" value={`${s.invested_weight.toFixed(1)}%`} hint={`${s.cash_weight.toFixed(1)}% in cash, earning nothing`} />
          </div>

          {chart && (
            <section className="mk pf-chart" aria-labelledby="pf-chart-title">
              <div className="pf-chart-head">
                <h2 id="pf-chart-title">Growth of 100</h2>
                <div className="pf-legend">
                  {chart.series.map((sr) => (
                    <span key={sr.id}>
                      <i className="pc-tip-key" style={{ background: sr.color }} />
                      {sr.label} <strong>{sr.values[sr.values.length - 1].toFixed(1)}</strong>
                    </span>
                  ))}
                </div>
              </div>
              <LineChart
                key={data.series.length}
                dates={chart.dates}
                series={chart.series}
                baseline={100}
                formatValue={(v) => v.toFixed(2)}
                formatTick={(v) => String(Math.round(v * 10) / 10)}
                summary={`Fund versus ${data.benchmark}, both starting at 100 on ${formatLongDate(chart.dates[0])}. ` +
                  `Now ${chart.series[0].values.at(-1).toFixed(1)} versus ${chart.series[1].values.at(-1).toFixed(1)}.`}
              />
            </section>
          )}
        </>
      )}

      {data.data_warnings?.map((w) => <p key={w} className="pt-error">{w}</p>)}

      <section className="pf-section">
        <h2>Open positions</h2>
        {canAdmin && <OpenPositionForm projectId={projectId} candidates={candidates} cashWeight={s.cash_weight} onOpened={load} />}

        {closing && (
          <div className="pt-new pf-close">
            <p>Close <strong>{closing.ticker}</strong>? The exit price is the close on the exit date.</p>
            <div className="pt-new-fields">
              <label className="pt-field">
                <span>Exit date</span>
                <input type="date" value={exitDate} min={closing.entry_date} max={todayIso()} onChange={(e) => setExitDate(e.target.value)} />
              </label>
              <button className="pt-btn" onClick={() => setClosing(null)}>Cancel</button>
              <button className="pt-btn pt-btn-primary" disabled={busyId === closing.id} onClick={confirmClose}>Close position</button>
            </div>
          </div>
        )}
        {error && data && <p className="pt-error">{error}</p>}

        {open.length ? (
          <PositionsTable positions={open} canAdmin={canAdmin} busyId={busyId} onOpenPitch={openThread}
            onClose={(p) => { setClosing(p); setExitDate(todayIso()); }} onRemove={remove} />
        ) : (
          <div className="pt-empty">
            <Icon name="account_balance" className="pt-empty-icon" />
            <p className="pt-empty-title">No open positions</p>
            <p className="pt-empty-text">Approved pitches become positions. Pick one above and choose how much of the fund to put in.</p>
          </div>
        )}
      </section>

      {closed.length > 0 && (
        <section className="pf-section">
          <h2>Closed positions</h2>
          <PositionsTable positions={closed} closed canAdmin={canAdmin} onOpenPitch={openThread} />
        </section>
      )}

      <p className="dv-foot">
        How this is measured: each position puts its weight of the fund&apos;s starting capital into the stock at the
        entry date&apos;s close. The S&amp;P 500 line puts the same amounts into the index on the same dates, so the
        gap shows whether the club&apos;s picks beat simply buying the index. Price returns in each stock&apos;s own
        currency; dividends, FX and trading costs are not included. Shorts gain when the price falls.
      </p>
    </div>
  );
}
