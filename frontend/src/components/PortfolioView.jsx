import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import useProjectStore from "../stores/projectStore";
import { canAdminFund } from "../pitch";
import { formatPrice, formatPct, formatDay, formatLongDate, toneOf } from "../format";
import Icon from "./Icon";
import Kpi from "./Kpi";
import LineChart from "./LineChart";
import PageHeader from "./PageHeader";
import { Change } from "./MarketPanel";
import { DirectionBadge } from "./PitchList";
import { useConfirm } from "./Confirm";

const todayIso = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD in local time

const formatPts = (v, digits = 2) => (v == null ? "—" : formatPct(v, { signed: true, digits }).replace("%", " pts"));

function OpenPositionForm({ projectId, candidates, cashWeight, onOpened }) {
  const [threadId, setThreadId] = useState("");
  const [weight, setWeight] = useState("5");
  const [entryDate, setEntryDate] = useState(todayIso());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  if (!candidates.length) {
    return <p className="hint">Approved pitches can be added here. Run a committee vote on a pitch to approve it.</p>;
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
    <form className="inline-form" onSubmit={submit}>
      <label className="field field-grow">
        <span>Approved pitch</span>
        <select value={threadId} onChange={(e) => setThreadId(e.target.value)} required>
          <option value="" disabled>Choose a pitch…</option>
          {candidates.map((c) => <option key={c.id} value={c.id}>{c.ticker} · {c.title} ({c.direction})</option>)}
        </select>
      </label>
      <label className="field field-weight">
        <span>Weight, % of fund</span>
        <input type="number" min="0.5" max={cashWeight} step="0.5" value={weight} onChange={(e) => setWeight(e.target.value)} required />
      </label>
      <label className="field">
        <span>Entry date</span>
        <input type="date" value={entryDate} max={todayIso()} onChange={(e) => setEntryDate(e.target.value)} required />
      </label>
      <div className="inline-form-actions">
        <button type="submit" className="btn btn-primary" disabled={!threadId || saving}>
          {saving ? "Adding…" : "Add position"}
        </button>
      </div>
      <p className="hint">
        {cashWeight.toFixed(1)}% of the fund is uninvested. Backdate the entry to record a call the club made earlier;
        the entry price is that day&apos;s close.
      </p>
      {error && <p className="form-error">{error}</p>}
    </form>
  );
}

function PositionsTable({ positions, closed = false, canAdmin, busyId, onOpenPitch, onClose, onRemove }) {
  const actions = canAdmin && !closed;
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Position</th>
            <th scope="col" className="num">Weight</th>
            <th scope="col">{closed ? "Held" : "Since"}</th>
            <th scope="col" className="num">Entry</th>
            <th scope="col" className="num">{closed ? "Exit" : "Last"}</th>
            <th scope="col" className="num">Return</th>
            <th scope="col" className="num">S&amp;P 500</th>
            <th scope="col" className="num">Excess</th>
            {actions && <th scope="col"><span className="sr-only">Actions</span></th>}
          </tr>
        </thead>
        <tbody>
          {positions.map((p) => (
            <tr key={p.id}>
              <th scope="row">
                <button className="pitch-name" onClick={() => onOpenPitch(p.thread_id)} disabled={!p.thread_id}>
                  <span className="ticker">{p.ticker}</span>
                  <span>{p.pitch_title || "Deleted pitch"} <DirectionBadge direction={p.direction} /></span>
                </button>
              </th>
              <td className="num strong">{p.weight}%</td>
              <td className="nowrap">{formatDay(p.entry_date)}{closed && <> – {formatDay(p.exit_date)}</>}</td>
              <td className="num">{formatPrice(p.entry_price, p.currency)}</td>
              <td className="num">{formatPrice(p.last_price, p.currency)}</td>
              <td className="num"><Change pct={p.return_pct} /></td>
              <td className="num muted">{formatPct(p.benchmark_return_pct, { signed: true })}</td>
              <td className={`num strong tone-${toneOf(p.excess_pct) || "flat"}`}>{formatPts(p.excess_pct, 1)}</td>
              {actions && (
                <td className="row-actions">
                  <button className="btn btn-sm" disabled={busyId === p.id} onClick={() => onClose(p)}>Close</button>
                  <button className="icon-btn" disabled={busyId === p.id} onClick={() => onRemove(p)}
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
  const openPitch = useProjectStore((s) => s.openPitch);
  const confirm = useConfirm();
  const canAdmin = canAdminFund(projectRole);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [busyId, setBusyId] = useState(null);
  const [closing, setClosing] = useState(null); // the position being closed
  const [exitDate, setExitDate] = useState(todayIso());

  const load = useCallback(async () => {
    try {
      const [portfolio, pitches] = await Promise.all([api.getPortfolio(projectId), api.listPitches(projectId)]);
      setData(portfolio);
      setError(null);
      const held = new Set(portfolio.positions.filter((p) => p.status === "open").map((p) => p.thread_id));
      setCandidates(pitches.filter((t) => ["approved", "in_portfolio"].includes(t.stage) && t.ticker && !held.has(t.id)));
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
    if (!(await confirm(`Remove the ${p.ticker} position? Only do this for a position entered by mistake; to exit, close it instead.`))) return;
    setBusyId(p.id);
    try {
      await api.deletePosition(p.id);
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const header = (
    <PageHeader kicker={projectName} title="Portfolio">
      The fund&apos;s paper portfolio, measured against putting the same money into the S&amp;P 500 on the same dates.
    </PageHeader>
  );

  if (!data) return <div className="page">{header}<p className={error ? "form-error" : "loading"}>{error || "Loading portfolio…"}</p></div>;

  const s = data.summary;
  const open = data.positions.filter((p) => p.status === "open");
  const closed = data.positions.filter((p) => p.status === "closed");

  return (
    <div className="page">
      {header}

      {data.positions.length > 0 && (
        <dl className="kpis">
          <Kpi label="Fund return" tone={toneOf(s.fund_return_pct)} value={formatPct(s.fund_return_pct, { signed: true })}
            note={s.inception_date && `since ${formatDay(s.inception_date)}`} />
          <Kpi label={`${data.benchmark}, same allocations`} value={formatPct(s.benchmark_return_pct, { signed: true })} />
          <Kpi label="Excess return" tone={toneOf(s.excess_pct)} value={formatPts(s.excess_pct)}
            note={s.excess_pct != null && (s.excess_pct >= 0 ? "The fund is ahead of the index" : "The index is ahead of the fund")} />
          <Kpi label="Invested" value={`${s.invested_weight.toFixed(1)}%`} note={`${s.cash_weight.toFixed(1)}% in cash, earning nothing`} />
        </dl>
      )}

      {chart && (
        <section className="section" aria-labelledby="growth-title">
          <div className="section-head">
            <h2 className="section-title" id="growth-title">Growth of 100</h2>
            <div className="legend">
              {chart.series.map((sr) => (
                <span key={sr.id}>
                  <i className="chart-key" style={{ background: sr.color }} />
                  {sr.label} <strong className="num">{sr.values.at(-1).toFixed(1)}</strong>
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

      {data.data_warnings?.map((w) => <p key={w} className="form-error">{w}</p>)}

      <section className="section" aria-labelledby="open-title">
        <h2 className="section-title" id="open-title">Open positions</h2>
        {canAdmin && <OpenPositionForm projectId={projectId} candidates={candidates} cashWeight={s.cash_weight} onOpened={load} />}

        {closing && (
          <div className="inline-form">
            <p className="field-grow">Close <strong>{closing.ticker}</strong>? The exit price is the close on the exit date.</p>
            <label className="field">
              <span>Exit date</span>
              <input type="date" value={exitDate} min={closing.entry_date} max={todayIso()} onChange={(e) => setExitDate(e.target.value)} />
            </label>
            <div className="inline-form-actions">
              <button className="btn" onClick={() => setClosing(null)}>Cancel</button>
              <button className="btn btn-primary" disabled={busyId === closing.id} onClick={confirmClose}>Close position</button>
            </div>
          </div>
        )}
        {error && <p className="form-error">{error}</p>}

        {open.length ? (
          <PositionsTable positions={open} canAdmin={canAdmin} busyId={busyId} onOpenPitch={openPitch}
            onClose={(p) => { setClosing(p); setExitDate(todayIso()); }} onRemove={remove} />
        ) : (
          <div className="empty">
            <p className="empty-title">No open positions</p>
            <p>Approved pitches become positions. Pick one above and choose how much of the fund to put in.</p>
          </div>
        )}
      </section>

      {closed.length > 0 && (
        <section className="section" aria-labelledby="closed-title">
          <h2 className="section-title" id="closed-title">Closed positions</h2>
          <PositionsTable positions={closed} closed onOpenPitch={openPitch} />
        </section>
      )}

      <p className="source">
        How this is measured: each position puts its weight of the fund&apos;s starting capital into the stock at the entry
        date&apos;s close. The S&amp;P 500 line puts the same amounts into the index on the same dates, so the gap shows whether
        the club&apos;s picks beat simply buying the index. Price returns in each stock&apos;s own currency; dividends, FX and
        trading costs are not included. Shorts gain when the price falls.
      </p>
    </div>
  );
}
