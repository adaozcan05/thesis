import { useCallback, useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import { api } from "../api";
import useProjectStore from "../stores/projectStore";
import { PIPELINE, SECTIONS, stageMeta, canEditFund, canAdminFund } from "../pitch";
import Icon from "./Icon";
import ResearchPanel from "./ResearchPanel";
import MarketPanel from "./MarketPanel";
import SecPanel from "./SecPanel";
import DevilsAdvocate from "./DevilsAdvocate";
import { VotingPanel, DecisionCard } from "./Voting";
import { DirectionBadge } from "./PitchList";

function StagePipeline({ stage, canEdit, onChange }) {
  const current = PIPELINE.indexOf(stage);
  const rejected = stage === "rejected";
  return (
    <ol className="pipeline" aria-label="Stage">
      {PIPELINE.map((id, i) => {
        const state = rejected
          ? (i <= PIPELINE.indexOf("voting") ? "done" : "off")
          : i < current ? "done" : i === current ? "current" : "todo";
        // A vote decides approval, so "Approved" can't be picked while voting is open
        const locked = stage === "voting" && id === "approved";
        return (
          <li key={id} className={`pipeline-step is-${state}`}>
            <button disabled={!canEdit || id === stage || locked} aria-current={id === stage ? "step" : undefined}
              onClick={() => onChange(id)}
              title={locked ? "Close the vote to decide" : canEdit && id !== stage ? `Move to ${stageMeta(id).label}` : undefined}>
              {stageMeta(id).label}
            </button>
          </li>
        );
      })}
      {rejected && <li className="pipeline-step is-rejected"><span>Rejected</span></li>}
    </ol>
  );
}

function MemoSection({ section, value, draft, canEdit, onSave, onDiscardDraft }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value || "");
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (!editing) setText(value || ""); }, [value, editing]);

  const save = async (next) => {
    setSaving(true);
    try {
      await onSave(next);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="memo-section">
      <header className="memo-section-head">
        <h3>{section.label}</h3>
        {canEdit && !editing && !draft && (
          <button className="icon-btn" onClick={() => setEditing(true)} aria-label={`Edit ${section.label.toLowerCase()}`} title="Edit">
            <Icon name="edit" />
          </button>
        )}
      </header>

      {draft ? (
        <div className="memo-draft">
          <p className="memo-draft-label">AI draft · not saved yet</p>
          <div className="prose"><ReactMarkdown>{draft}</ReactMarkdown></div>
          <div className="button-row">
            <button className="btn btn-sm" onClick={onDiscardDraft}>Discard</button>
            <button className="btn btn-sm" onClick={() => { setText(draft); setEditing(true); onDiscardDraft(); }}>Edit first</button>
            <button className="btn btn-sm btn-primary" disabled={saving} onClick={() => save(draft).then(onDiscardDraft)}>Use draft</button>
          </div>
        </div>
      ) : editing ? (
        <div className="memo-edit">
          <textarea value={text} onChange={(e) => setText(e.target.value)} autoFocus rows={7}
            placeholder={`${section.hint}\n\n- Bullet points work\n- So does Markdown`} aria-label={section.label} />
          <div className="button-row">
            <button className="btn btn-sm" onClick={() => { setEditing(false); setText(value || ""); }}>Cancel</button>
            <button className="btn btn-sm btn-primary" disabled={saving} onClick={() => save(text)}>Save</button>
          </div>
        </div>
      ) : value ? (
        <div className="prose"><ReactMarkdown>{value}</ReactMarkdown></div>
      ) : (
        <p className="muted">{section.hint}</p>
      )}
    </section>
  );
}

function DetailsEditor({ pitch, onSave, onCancel }) {
  const [ticker, setTicker] = useState(pitch.ticker || "");
  const [title, setTitle] = useState(pitch.title);
  return (
    <form className="pitch-details-edit" onSubmit={(e) => { e.preventDefault(); onSave({ ticker: ticker.trim() || undefined, title: title.trim() }); }}>
      <input className="ticker-input" value={ticker} onChange={(e) => setTicker(e.target.value.toUpperCase())}
        placeholder="TICKER" maxLength={12} aria-label="Ticker" />
      <input className="title-input" value={title} onChange={(e) => setTitle(e.target.value)}
        maxLength={200} required aria-label="Company" autoFocus />
      <button type="button" className="btn" onClick={onCancel}>Cancel</button>
      <button type="submit" className="btn btn-primary" disabled={!title.trim()}>Save</button>
    </form>
  );
}

export default function PitchPage({ threadId, projectId, projectName, projectRole }) {
  const goBack = useProjectStore((s) => s.goBack);
  const canEdit = canEditFund(projectRole);
  const [pitch, setPitch] = useState(null);
  const [error, setError] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [drafting, setDrafting] = useState(false);
  const [draftError, setDraftError] = useState(null);
  const [editingDetails, setEditingDetails] = useState(false);
  const [decisions, setDecisions] = useState([]);
  const [stageError, setStageError] = useState(null);

  const load = useCallback(async () => {
    try {
      const found = (await api.listPitches(projectId)).find((t) => t.id === threadId);
      if (found) { setPitch(found); setError(null); }
      else setError("This pitch doesn't exist, or you don't have access to it.");
    } catch {
      setError("Couldn't load this pitch.");
    }
  }, [projectId, threadId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    api.listPitchDecisions(threadId).then(setDecisions).catch(() => {});
  }, [threadId]);

  const update = async (fields) => {
    const updated = await api.updatePitch(threadId, fields);
    setPitch((p) => ({ ...p, ...updated }));
  };

  const draftWithAI = async () => {
    setDrafting(true);
    setDraftError(null);
    try {
      setDrafts(await api.draftPitch(threadId));
    } catch (err) {
      setDraftError(err.message);
    } finally {
      setDrafting(false);
    }
  };

  const useAllDrafts = async () => {
    await update(Object.fromEntries(Object.entries(drafts).filter(([, v]) => v)));
    setDrafts({});
  };

  if (error || !pitch) {
    return (
      <div className="page">
        <p className={error ? "form-error" : "loading"}>{error || "Loading pitch…"}</p>
        {error && <button className="btn" onClick={goBack}>Go back</button>}
      </div>
    );
  }

  const hasDrafts = Object.values(drafts).some(Boolean);

  return (
    <div className="page page-wide">
      <button className="back-link" onClick={goBack}><Icon name="arrow_back" /> {projectName}</button>

      <header className="pitch-head">
        {editingDetails ? (
          <DetailsEditor pitch={pitch} onCancel={() => setEditingDetails(false)}
            onSave={async (fields) => { await update(fields); setEditingDetails(false); }} />
        ) : (
          <div className="pitch-identity">
            {pitch.ticker && <span className="ticker ticker-lg">{pitch.ticker}</span>}
            <h1>{pitch.title}</h1>
            {canEdit ? (
              <button className="dir-toggle" title="Switch between long and short"
                onClick={() => update({ direction: pitch.direction === "short" ? "long" : "short" })}>
                <DirectionBadge direction={pitch.direction} />
              </button>
            ) : <DirectionBadge direction={pitch.direction} />}
            {canEdit && (
              <button className="icon-btn" onClick={() => setEditingDetails(true)} aria-label="Edit ticker and company" title="Edit">
                <Icon name="edit" />
              </button>
            )}
          </div>
        )}
        <StagePipeline stage={pitch.stage} canEdit={canEdit}
          onChange={(stage) => { setStageError(null); update({ stage }).catch((err) => setStageError(err.message)); }} />
        {stageError && <p className="form-error">{stageError}</p>}
      </header>

      <div className="pitch-body">
        <div className="pitch-main">
          {pitch.stage === "voting" && (
            <VotingPanel pitchId={threadId} onClosed={(decision) => {
              setPitch((p) => ({ ...p, stage: decision.outcome }));
              setDecisions((prev) => [decision, ...prev]);
            }} />
          )}

          <MarketPanel ticker={pitch.ticker} />
          <SecPanel ticker={pitch.ticker} />

          <section className="section memo" aria-labelledby="memo-title">
            <div className="section-head">
              <h2 className="section-title" id="memo-title">Investment memo</h2>
              {canEdit && (hasDrafts ? (
                <div className="button-row">
                  <button className="btn btn-sm" onClick={() => setDrafts({})}>Discard drafts</button>
                  <button className="btn btn-sm btn-primary" onClick={useAllDrafts}>Use all drafts</button>
                </div>
              ) : (
                <button className="btn btn-sm btn-accent" onClick={draftWithAI} disabled={drafting}>
                  <Icon name="edit_note" /> {drafting ? "Drafting…" : "Draft with AI"}
                </button>
              ))}
            </div>
            <p className="section-note">The case the committee votes on. Write it yourself, or let the AI draft it from the team's research.</p>
            {draftError && <p className="form-error">{draftError}</p>}
            {SECTIONS.map((s) => (
              <MemoSection key={s.id} section={s} value={pitch[s.id]} draft={drafts[s.id]} canEdit={canEdit}
                onSave={(text) => update({ [s.id]: text })}
                onDiscardDraft={() => setDrafts((d) => ({ ...d, [s.id]: undefined }))} />
            ))}
          </section>

          <DevilsAdvocate pitchId={threadId} canEdit={canEdit} onTaskAdded={load}
            hasMemo={SECTIONS.some((s) => pitch[s.id])} />

          {decisions.length > 0 && (
            <section className="section" aria-labelledby="decisions-title">
              <h2 className="section-title" id="decisions-title">Decision record</h2>
              {decisions.map((d) => <DecisionCard key={d.id} decision={d} />)}
            </section>
          )}
        </div>

        <aside className="pitch-aside" aria-label="Research">
          <ResearchPanel pitch={pitch} canEdit={canEdit} canAdmin={canAdminFund(projectRole)} onReload={load} />
        </aside>
      </div>
    </div>
  );
}
