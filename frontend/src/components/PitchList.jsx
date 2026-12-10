import { useEffect, useState } from "react";
import { api } from "../api";
import useProjectStore from "../stores/projectStore";
import { STAGES, stageMeta, canEditFund } from "../pitch";
import { formatPrice, parseUtc, timeAgo } from "../format";
import Icon from "./Icon";
import PageHeader from "./PageHeader";
import { Change } from "./MarketPanel";

const FILTERS = [
  { id: "active", label: "In progress", stages: ["idea", "researching", "voting"] },
  { id: "approved", label: "Approved", stages: ["approved", "in_portfolio"] },
  { id: "archived", label: "Archive", stages: ["rejected", "closed"] },
  { id: "all", label: "All", stages: null },
];

const SORTS = [
  { id: "updated", label: "Recently updated" },
  { id: "stage", label: "Stage" },
  { id: "ticker", label: "Ticker" },
];

const STAGE_ORDER = Object.fromEntries(STAGES.map((s, i) => [s.id, i]));

function firstLine(markdown) {
  return markdown?.split("\n").map((l) => l.replace(/^[-*#>\s]+/, "").trim()).find(Boolean) || null;
}

export function StageChip({ stage }) {
  const meta = stageMeta(stage);
  return <span className={`stage stage-${meta.id}`}>{meta.label}</span>;
}

export function DirectionBadge({ direction }) {
  const short = direction === "short";
  return <span className={`dir ${short ? "dir-short" : "dir-long"}`}>{short ? "Short" : "Long"}</span>;
}

function NewPitchForm({ projectId, onCreated, onCancel }) {
  const [ticker, setTicker] = useState("");
  const [title, setTitle] = useState("");
  const [direction, setDirection] = useState("long");
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      onCreated(await api.createPitch(projectId, { title: title.trim(), ticker: ticker.trim() || undefined, direction }));
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <form className="inline-form" onSubmit={submit}>
      <label className="field field-ticker">
        <span>Ticker</span>
        <input value={ticker} onChange={(e) => setTicker(e.target.value.toUpperCase())} placeholder="ASML" maxLength={12} autoFocus />
      </label>
      <label className="field field-grow">
        <span>Company</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="ASML Holding" maxLength={200} required />
      </label>
      <div className="field">
        <span id="new-pitch-dir">View</span>
        <div className="segmented" role="group" aria-labelledby="new-pitch-dir">
          {["long", "short"].map((d) => (
            <button type="button" key={d} aria-pressed={direction === d} onClick={() => setDirection(d)}>
              {d === "long" ? "Long" : "Short"}
            </button>
          ))}
        </div>
      </div>
      <div className="inline-form-actions">
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={!title.trim() || saving}>
          {saving ? "Creating…" : "Create pitch"}
        </button>
      </div>
      {error && <p className="form-error">{error}</p>}
    </form>
  );
}

export default function PitchList({ projectId, projectName, projectRole }) {
  const openPitch = useProjectStore((s) => s.openPitch);
  const canEdit = canEditFund(projectRole);
  const [pitches, setPitches] = useState(null);
  const [error, setError] = useState(null);
  const [quotes, setQuotes] = useState({});
  const [filter, setFilter] = useState("active");
  const [sortBy, setSortBy] = useState("updated");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.listPitches(projectId).then((rows) => {
      if (cancelled) return;
      setPitches(rows);
      // Prices load after the list so a slow data provider never blocks it
      const tickers = [...new Set(rows.map((t) => t.ticker).filter(Boolean))];
      if (tickers.length) api.getQuotes(tickers).then((q) => { if (!cancelled) setQuotes(q); }).catch(() => {});
    }).catch((err) => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [projectId]);

  const header = (
    <PageHeader kicker={projectName} title="Pitches"
      actions={canEdit && !creating && (
        <button className="btn btn-primary" onClick={() => setCreating(true)}><Icon name="add" /> New pitch</button>
      )}>
      Every stock idea the fund is working on, from first idea to portfolio.
    </PageHeader>
  );

  if (error) return <div className="page">{header}<p className="form-error">{error}</p></div>;
  if (!pitches) return <div className="page">{header}<p className="loading">Loading pitches…</p></div>;

  const active = FILTERS.find((f) => f.id === filter);
  const inFilter = (f, p) => !f.stages || f.stages.includes(p.stage);
  const shown = pitches.filter((p) => inFilter(active, p)).sort((a, b) => {
    if (sortBy === "stage") return STAGE_ORDER[a.stage] - STAGE_ORDER[b.stage];
    if (sortBy === "ticker") return (a.ticker || a.title).localeCompare(b.ticker || b.title);
    return parseUtc(b.last_activity || b.updated_at) - parseUtc(a.last_activity || a.updated_at);
  });

  return (
    <div className="page">
      {header}

      {creating && (
        <NewPitchForm projectId={projectId} onCancel={() => setCreating(false)}
          onCreated={(pitch) => { setCreating(false); openPitch(pitch.id); }} />
      )}

      <div className="toolbar">
        <div className="tabs" role="tablist" aria-label="Filter pitches">
          {FILTERS.map((f) => (
            <button key={f.id} role="tab" aria-selected={filter === f.id} className="tab" onClick={() => setFilter(f.id)}>
              {f.label} <span className="tab-count num">{pitches.filter((p) => inFilter(f, p)).length}</span>
            </button>
          ))}
        </div>
        <label className="select-inline">
          <span>Sort</span>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
            {SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
      </div>

      {shown.length === 0 ? (
        <div className="empty">
          <p className="empty-title">{pitches.length === 0 ? "No pitches yet" : "Nothing in this view"}</p>
          <p>
            {pitches.length === 0
              ? "Start with a stock you think the market is mispricing. The team adds research, the AI drafts the thesis, and the committee votes."
              : "Try another filter to see the rest of the fund's pitches."}
          </p>
          {canEdit && pitches.length === 0 && !creating && (
            <button className="btn btn-primary" onClick={() => setCreating(true)}><Icon name="add" /> New pitch</button>
          )}
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table pitch-table">
            <thead>
              <tr>
                <th scope="col">Company</th>
                <th scope="col">View</th>
                <th scope="col" className="num">Price</th>
                <th scope="col" className="num">Today</th>
                <th scope="col">Stage</th>
                <th scope="col" className="pitch-table-thesis">Thesis</th>
                <th scope="col" className="num">Updated</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => {
                const q = quotes[p.ticker];
                const thesis = firstLine(p.thesis);
                return (
                  <tr key={p.id} className="row-link" onClick={() => openPitch(p.id)}>
                    <th scope="row">
                      <button className="pitch-name" onClick={(e) => { e.stopPropagation(); openPitch(p.id); }}>
                        <span className="ticker">{p.ticker || "—"}</span>
                        <span>{p.title}</span>
                      </button>
                    </th>
                    <td><DirectionBadge direction={p.direction} /></td>
                    <td className="num">{q ? formatPrice(q.price, q.currency) : "—"}</td>
                    <td className="num">{q ? <Change pct={q.change_pct} /> : "—"}</td>
                    <td><StageChip stage={p.stage} /></td>
                    <td className={`pitch-table-thesis ${thesis ? "" : "muted"}`}>{thesis || "No thesis yet"}</td>
                    <td className="num muted">{timeAgo(p.last_activity || p.updated_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
