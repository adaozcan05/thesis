import { useState, useEffect, useCallback } from "react";
import { api } from "../api";
import useProjectStore from "../stores/projectStore";
import { STAGES, stageMeta } from "../pitch";
import Icon from "./Icon";
import { Change } from "./MarketPanel";
import { formatPrice } from "../format";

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
  if (!markdown) return null;
  const line = markdown.split("\n").map((l) => l.replace(/^[-*#>\s]+/, "").trim()).find(Boolean);
  return line || null;
}

// The API returns UTC timestamps without a timezone suffix
function parseUtc(dateStr) {
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(dateStr) ? dateStr : `${dateStr}Z`);
}

function timeAgo(dateStr) {
  if (!dateStr) return "";
  const mins = Math.round((Date.now() - parseUtc(dateStr)) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

export function StageChip({ stage }) {
  const meta = stageMeta(stage);
  return (
    <span className="pt-stage-chip" style={{ "--chip": meta.color }}>
      <span className="pt-stage-dot" />
      {meta.label}
    </span>
  );
}

export function DirectionBadge({ direction }) {
  const isShort = direction === "short";
  return (
    <span className={`pt-dir ${isShort ? "pt-dir-short" : "pt-dir-long"}`}>
      <Icon name={isShort ? "trending_down" : "trending_up"} />
      {isShort ? "Short" : "Long"}
    </span>
  );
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
      const pitch = await api.createThread(projectId, title.trim(), {
        ticker: ticker.trim() || undefined,
        direction,
      });
      onCreated(pitch);
    } catch (err) {
      setError(err.message || "Could not create the pitch");
      setSaving(false);
    }
  };

  return (
    <form className="pt-new" onSubmit={submit}>
      <div className="pt-new-fields">
        <label className="pt-field pt-field-ticker">
          <span>Ticker</span>
          <input value={ticker} onChange={(e) => setTicker(e.target.value.toUpperCase())}
            placeholder="ASML" maxLength={12} autoFocus />
        </label>
        <label className="pt-field pt-field-grow">
          <span>Company</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)}
            placeholder="ASML Holding" maxLength={200} required />
        </label>
        <div className="pt-field">
          <span>Direction</span>
          <div className="pt-toggle">
            {["long", "short"].map((d) => (
              <button type="button" key={d}
                className={direction === d ? "active" : ""}
                onClick={() => setDirection(d)}>
                {d === "long" ? "Long" : "Short"}
              </button>
            ))}
          </div>
        </div>
      </div>
      {error && <p className="pt-error">{error}</p>}
      <div className="pt-new-actions">
        <button type="button" className="pt-btn" onClick={onCancel}>Cancel</button>
        <button type="submit" className="pt-btn pt-btn-primary" disabled={!title.trim() || saving}>
          {saving ? "Creating…" : "Create pitch"}
        </button>
      </div>
    </form>
  );
}

export default function PitchList({ projectId, projectName, projectRole }) {
  const [pitches, setPitches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("active");
  const [sortBy, setSortBy] = useState("updated");
  const [creating, setCreating] = useState(false);
  const [quotes, setQuotes] = useState({});

  const openThread = useProjectStore((s) => s.openThread);
  const canEdit = projectRole === "owner" || projectRole === "admin" || projectRole === "editor";

  const load = useCallback(async () => {
    try {
      const data = await api.getBoard(projectId);
      const threads = data.threads || [];
      setPitches(threads);
      // Prices load after the cards so a slow data provider never blocks the list
      const tickers = [...new Set(threads.map((t) => t.ticker).filter(Boolean))];
      if (tickers.length) api.getQuotes(tickers).then(setQuotes).catch(() => {});
    } catch (err) {
      console.error("Failed to load pitches:", err);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => { load(); }, [load]);

  if (loading) return <div className="pt-loading">Loading pitches…</div>;

  const counts = Object.fromEntries(FILTERS.map((f) => [
    f.id, pitches.filter((p) => !f.stages || f.stages.includes(p.stage)).length,
  ]));
  const activeFilter = FILTERS.find((f) => f.id === filter);
  const shown = pitches
    .filter((p) => !activeFilter.stages || activeFilter.stages.includes(p.stage))
    .sort((a, b) => {
      if (sortBy === "stage") return STAGE_ORDER[a.stage] - STAGE_ORDER[b.stage];
      if (sortBy === "ticker") return (a.ticker || a.title).localeCompare(b.ticker || b.title);
      return parseUtc(b.last_activity || b.updated_at) - parseUtc(a.last_activity || a.updated_at);
    });

  return (
    <div className="pt">
      <div className="pt-header">
        <div>
          <h1 className="pt-title">Pitches</h1>
          <p className="pt-subtitle">
            Every stock idea {projectName} is working on, from first idea to portfolio.
          </p>
        </div>
        {canEdit && !creating && (
          <button className="pt-btn pt-btn-primary" onClick={() => setCreating(true)}>
            <Icon name="add" /> New pitch
          </button>
        )}
      </div>

      {creating && (
        <NewPitchForm
          projectId={projectId}
          onCancel={() => setCreating(false)}
          onCreated={(pitch) => { setCreating(false); openThread(pitch.id); }}
        />
      )}

      <div className="pt-toolbar">
        <div className="pt-tabs" role="tablist">
          {FILTERS.map((f) => (
            <button key={f.id} role="tab" aria-selected={filter === f.id}
              className={`pt-tab ${filter === f.id ? "active" : ""}`}
              onClick={() => setFilter(f.id)}>
              {f.label} <span className="pt-tab-count">{counts[f.id]}</span>
            </button>
          ))}
        </div>
        <label className="pt-sort">
          <Icon name="sort" />
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
            {SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
      </div>

      {shown.length === 0 ? (
        <div className="pt-empty">
          <Icon name="query_stats" className="pt-empty-icon" />
          <p className="pt-empty-title">
            {pitches.length === 0 ? "No pitches yet" : "Nothing in this view"}
          </p>
          <p className="pt-empty-text">
            {pitches.length === 0
              ? "Start with a ticker you think the market is mispricing. Your team adds research, the AI drafts the thesis, and you vote."
              : "Try another tab to see the rest of the club's pitches."}
          </p>
          {canEdit && pitches.length === 0 && !creating && (
            <button className="pt-btn pt-btn-primary" onClick={() => setCreating(true)}>
              <Icon name="add" /> New pitch
            </button>
          )}
        </div>
      ) : (
        <div className="pt-grid">
          {shown.map((p) => {
            const preview = firstLine(p.thesis);
            const research = (p.documents?.length || 0) + (p.sticky_notes?.length || 0) + (p.chats?.length || 0);
            const owner = p.owner_email?.split("@")[0];
            return (
              <button key={p.id} className="pt-card" onClick={() => openThread(p.id)}>
                <div className="pt-card-top">
                  <span className="pt-ticker">{p.ticker || "—"}</span>
                  <DirectionBadge direction={p.direction} />
                </div>
                <h3 className="pt-card-title">{p.title}</h3>
                <div className="pt-card-price">
                  {quotes[p.ticker] && (
                    <>
                      {formatPrice(quotes[p.ticker].price, quotes[p.ticker].currency)}
                      <Change pct={quotes[p.ticker].change_pct} />
                    </>
                  )}
                </div>
                <p className={`pt-card-thesis ${preview ? "" : "pt-card-thesis-empty"}`}>
                  {preview || "No thesis yet"}
                </p>
                <div className="pt-card-foot">
                  <StageChip stage={p.stage} />
                  <span className="pt-card-meta">
                    {research > 0 && <><Icon name="folder_open" /> {research}</>}
                    {owner && <span className="pt-avatar" title={p.owner_email}>{owner[0].toUpperCase()}</span>}
                    <span>{timeAgo(p.last_activity || p.updated_at)}</span>
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
