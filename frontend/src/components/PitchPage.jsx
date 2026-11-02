import { useState, useEffect, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import { api } from "../api";
import useProjectStore from "../stores/projectStore";
import { PIPELINE, SECTIONS, stageMeta } from "../pitch";
import Icon from "./Icon";
import ThreadWindowContent from "./ThreadWindowContent";
import MarketPanel from "./MarketPanel";
import SecPanel from "./SecPanel";
import DevilsAdvocate from "./DevilsAdvocate";
import { VotingPanel, DecisionCard } from "./Voting";
import { StageChip, DirectionBadge } from "./PitchList";

function StagePipeline({ stage, canEdit, onChange }) {
  const current = PIPELINE.indexOf(stage);
  const rejected = stage === "rejected";
  return (
    <div className="pp-pipeline">
      <ol className="pp-steps">
        {PIPELINE.map((id, i) => {
          const meta = stageMeta(id);
          const state = rejected
            ? (i <= PIPELINE.indexOf("voting") ? "done" : "off")
            : i < current ? "done" : i === current ? "current" : "todo";
          return (
            <li key={id} className={`pp-step pp-step-${state}`} style={{ "--chip": meta.color }}>
              <button disabled={!canEdit || id === stage || (stage === "voting" && id === "approved")}
                onClick={() => onChange(id)}
                title={stage === "voting" && id === "approved" ? "Close the vote to decide" : canEdit ? `Move to ${meta.label}` : meta.label}>
                <span className="pp-step-dot" />
                <span className="pp-step-label">{meta.label}</span>
              </button>
            </li>
          );
        })}
      </ol>
      {rejected && <StageChip stage="rejected" />}
    </div>
  );
}

function SectionCard({ section, value, draft, canEdit, onSave, onDiscardDraft }) {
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
    <section className={`pp-section ${draft ? "pp-section-has-draft" : ""}`}>
      <header className="pp-section-head">
        <h3>{section.label}</h3>
        {canEdit && !editing && !draft && (
          <button className="pp-icon-btn" onClick={() => setEditing(true)} title={`Edit ${section.label.toLowerCase()}`}>
            <Icon name="edit" />
          </button>
        )}
      </header>

      {draft ? (
        <div className="pp-draft">
          <span className="pp-draft-label"><Icon name="auto_awesome" /> AI draft</span>
          <div className="pp-md"><ReactMarkdown>{draft}</ReactMarkdown></div>
          <div className="pp-draft-actions">
            <button className="pt-btn" onClick={onDiscardDraft}>Discard</button>
            <button className="pt-btn" onClick={() => { setText(draft); setEditing(true); onDiscardDraft(); }}>Edit first</button>
            <button className="pt-btn pt-btn-primary" disabled={saving} onClick={() => save(draft).then(onDiscardDraft)}>
              Use draft
            </button>
          </div>
        </div>
      ) : editing ? (
        <div className="pp-edit">
          <textarea value={text} onChange={(e) => setText(e.target.value)} autoFocus
            placeholder={`${section.hint}\n\n- Use bullet points\n- Markdown works`} rows={7} />
          <div className="pp-draft-actions">
            <button className="pt-btn" onClick={() => { setEditing(false); setText(value || ""); }}>Cancel</button>
            <button className="pt-btn pt-btn-primary" disabled={saving} onClick={() => save(text)}>Save</button>
          </div>
        </div>
      ) : value ? (
        <div className="pp-md"><ReactMarkdown>{value}</ReactMarkdown></div>
      ) : (
        <p className="pp-section-empty">{section.hint}</p>
      )}
    </section>
  );
}

function DetailsEditor({ pitch, onSave, onCancel }) {
  const [ticker, setTicker] = useState(pitch.ticker || "");
  const [title, setTitle] = useState(pitch.title);
  return (
    <form className="pp-details-edit" onSubmit={(e) => { e.preventDefault(); onSave({ ticker: ticker.trim() || undefined, title: title.trim() }); }}>
      <input className="pp-details-ticker" value={ticker} onChange={(e) => setTicker(e.target.value.toUpperCase())}
        placeholder="TICKER" maxLength={12} aria-label="Ticker" />
      <input className="pp-details-title" value={title} onChange={(e) => setTitle(e.target.value)}
        maxLength={200} required aria-label="Company" autoFocus />
      <button type="button" className="pt-btn" onClick={onCancel}>Cancel</button>
      <button type="submit" className="pt-btn pt-btn-primary" disabled={!title.trim()}>Save</button>
    </form>
  );
}

export default function PitchPage({ threadId, projectId, projectName, projectRole }) {
  const goBack = useProjectStore((s) => s.goBack);
  const [pitch, setPitch] = useState(null);
  const [error, setError] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [drafting, setDrafting] = useState(false);
  const [draftError, setDraftError] = useState(null);
  const [editingDetails, setEditingDetails] = useState(false);
  const [decisions, setDecisions] = useState([]);
  const [stageError, setStageError] = useState(null);

  const canEdit = projectRole === "owner" || projectRole === "admin" || projectRole === "editor";
  const canAdmin = projectRole === "owner" || projectRole === "admin";

  const load = useCallback(async () => {
    try {
      const data = await api.getBoard(projectId);
      const found = (data.threads || []).find((t) => t.id === threadId);
      if (!found) setError("This pitch doesn't exist or you don't have access to it.");
      else { setPitch(found); setError(null); }
    } catch {
      setError("Couldn't load this pitch.");
    }
  }, [projectId, threadId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    api.listPitchDecisions(threadId).then(setDecisions).catch(() => {});
  }, [threadId]);

  const update = async (fields) => {
    const updated = await api.updateThread(threadId, fields);
    setPitch((p) => ({ ...p, ...updated }));
  };

  const draftWithAI = async () => {
    setDrafting(true);
    setDraftError(null);
    try {
      setDrafts(await api.draftPitch(threadId));
    } catch (err) {
      setDraftError(err.message || "The AI couldn't draft this pitch.");
    } finally {
      setDrafting(false);
    }
  };

  const useAllDrafts = async () => {
    const fields = Object.fromEntries(Object.entries(drafts).filter(([, v]) => v));
    await update(fields);
    setDrafts({});
  };

  if (error) {
    return (
      <div className="pp pp-center">
        <p>{error}</p>
        <button className="pt-btn" onClick={goBack}>Go back</button>
      </div>
    );
  }
  if (!pitch) return <div className="pp pp-center">Loading pitch…</div>;

  const hasDrafts = Object.values(drafts).some(Boolean);

  return (
    <div className="pp">
      <div className="pp-topbar">
        <button className="pp-back" onClick={goBack}>
          <Icon name="arrow_back" /> {projectName}
        </button>
      </div>

      <header className="pp-header">
        {editingDetails ? (
          <DetailsEditor pitch={pitch}
            onCancel={() => setEditingDetails(false)}
            onSave={async (fields) => { await update(fields); setEditingDetails(false); }} />
        ) : (
          <div className="pp-identity">
            {pitch.ticker && <span className="pp-ticker">{pitch.ticker}</span>}
            <h1 className="pp-company">{pitch.title}</h1>
            {canEdit ? (
              <button className="pp-dir-btn" title="Switch long/short"
                onClick={() => update({ direction: pitch.direction === "short" ? "long" : "short" })}>
                <DirectionBadge direction={pitch.direction} />
              </button>
            ) : <DirectionBadge direction={pitch.direction} />}
            {canEdit && (
              <button className="pp-icon-btn" onClick={() => setEditingDetails(true)} title="Edit ticker and company">
                <Icon name="edit" />
              </button>
            )}
          </div>
        )}
        <StagePipeline stage={pitch.stage} canEdit={canEdit}
          onChange={(stage) => { setStageError(null); update({ stage }).catch((err) => setStageError(err.message)); }} />
        {stageError && <p className="pt-error">{stageError}</p>}
      </header>

      <div className="pp-body">
        <main className="pp-memo">
          {pitch.stage === "voting" && (
            <VotingPanel pitchId={threadId} onClosed={(decision) => {
              setPitch((p) => ({ ...p, stage: decision.outcome }));
              setDecisions((prev) => [decision, ...prev]);
            }} />
          )}

          <MarketPanel ticker={pitch.ticker} />
          <SecPanel ticker={pitch.ticker} />

          <div className="pp-memo-head">
            <div>
              <h2>Pitch memo</h2>
              <p>The case the team will vote on. Draft it yourself, or let the AI draft it from your research.</p>
            </div>
            {canEdit && (
              hasDrafts ? (
                <div className="pp-memo-actions">
                  <button className="pt-btn" onClick={() => setDrafts({})}>Discard drafts</button>
                  <button className="pt-btn pt-btn-primary" onClick={useAllDrafts}>Use all drafts</button>
                </div>
              ) : (
                <button className="pt-btn pt-btn-ai" onClick={draftWithAI} disabled={drafting}>
                  <Icon name="auto_awesome" /> {drafting ? "Drafting…" : "Draft with AI"}
                </button>
              )
            )}
          </div>
          {draftError && <p className="pt-error">{draftError}</p>}

          <div className="pp-sections">
            {SECTIONS.map((s) => (
              <SectionCard key={s.id} section={s}
                value={pitch[s.id]}
                draft={drafts[s.id]}
                canEdit={canEdit}
                onSave={(text) => update({ [s.id]: text })}
                onDiscardDraft={() => setDrafts((d) => ({ ...d, [s.id]: undefined }))} />
            ))}
          </div>

          <DevilsAdvocate pitchId={threadId} canEdit={canEdit} onTaskAdded={load}
            hasMemo={SECTIONS.some((sec) => pitch[sec.id])} />

          {decisions.length > 0 && (
            <section className="pp-decisions" aria-labelledby="pp-decisions-title">
              <h2 id="pp-decisions-title">Decision history</h2>
              {decisions.map((d) => <DecisionCard key={d.id} decision={d} />)}
            </section>
          )}
        </main>

        <aside className="pp-research">
          <div className="pp-research-head">
            <h2>Research</h2>
            <p>Chats, docs, notes and tasks. The AI reads all of it.</p>
          </div>
          <div className="pp-research-panel">
            <ThreadWindowContent thread={pitch} canEdit={canEdit} canAdmin={canAdmin} onReload={load} initialTab="docs" />
          </div>
        </aside>
      </div>
    </div>
  );
}
