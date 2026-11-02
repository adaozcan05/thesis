import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import { api } from "../api";
import { formatDate } from "../format";
import Icon from "./Icon";

const SEVERITY = {
  high: { label: "High", icon: "error" },
  medium: { label: "Medium", icon: "warning" },
  low: { label: "Low", icon: "info" },
};

/** The AI plays the sceptical committee member and attacks the thesis. Saved on the pitch for the team. */
export default function DevilsAdvocate({ pitchId, hasMemo, canEdit, onTaskAdded }) {
  const [critique, setCritique] = useState(undefined); // undefined = loading, null = none yet
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(null);
  const [added, setAdded] = useState({}); // question -> true once turned into a task

  useEffect(() => {
    let cancelled = false;
    api.getCritique(pitchId).then((c) => { if (!cancelled) setCritique(c); }).catch(() => { if (!cancelled) setCritique(null); });
    return () => { cancelled = true; };
  }, [pitchId]);

  const run = async () => {
    setRunning(true);
    setError(null);
    try {
      setCritique(await api.runCritique(pitchId));
      setAdded({});
    } catch (err) {
      setError(err.message);
    } finally {
      setRunning(false);
    }
  };

  // `key` identifies the button (the question or research item); `text` is the task title
  const addTask = async (key, text) => {
    await api.createTask(pitchId, text.length > 190 ? `${text.slice(0, 187)}…` : text);
    setAdded((a) => ({ ...a, [key]: true }));
    onTaskAdded?.();
  };

  return (
    <section className="da" aria-labelledby="da-title">
      <div className="da-head">
        <div>
          <h2 id="da-title"><Icon name="psychology_alt" /> Devil&apos;s advocate</h2>
          <p>The AI plays the most sceptical committee member: it attacks the thesis using the memo, your research and the company&apos;s reported figures.</p>
        </div>
        {canEdit && (
          <button className="pt-btn pt-btn-ai" onClick={run} disabled={running || !hasMemo}
            title={hasMemo ? undefined : "Write or draft the memo first"}>
            <Icon name="swords" /> {running ? "Thinking…" : critique ? "Challenge again" : "Challenge this thesis"}
          </button>
        )}
      </div>
      {error && <p className="pt-error">{error}</p>}

      {critique && (
        <>
          <p className="da-verdict"><strong>Biggest weakness:</strong> {critique.verdict}</p>
          <ol className="da-list">
            {critique.challenges.map((c, i) => {
              const sev = SEVERITY[c.severity] || SEVERITY.medium;
              return (
                <li key={i} className={`da-item da-${c.severity}`}>
                  <div className="da-item-head">
                    <span className={`da-sev da-sev-${c.severity}`}><Icon name={sev.icon} />{sev.label}</span>
                    <h3>{c.title}</h3>
                  </div>
                  <div className="pp-md da-argument"><ReactMarkdown>{c.argument}</ReactMarkdown></div>
                  <div className="da-question">
                    <span><Icon name="help" /> {c.question}</span>
                    {canEdit && (
                      <button className="pt-btn" disabled={added[c.question]} onClick={() => addTask(c.question, `Answer: ${c.question}`)}>
                        {added[c.question] ? <><Icon name="check" /> Task added</> : "Add as task"}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          {critique.missing_research?.length > 0 && (
            <div className="da-missing">
              <h3>Research still missing</h3>
              <ul>
                {critique.missing_research.map((m) => (
                  <li key={m}>
                    <span>{m}</span>
                    {canEdit && (
                      <button className="dc-toggle" disabled={added[m]} onClick={() => addTask(m, m)}>
                        {added[m] ? "Added" : "+ Task"}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="dv-foot">
            Challenged {critique.created_at ? formatDate(critique.created_at) : ""}{critique.by_name ? ` by ${critique.by_name}` : ""}.
            AI-generated: check its claims against the sources it cites.
          </p>
        </>
      )}
      {critique === null && !running && (
        <p className="sec-note">{hasMemo ? "No critique yet. Run one before the vote." : "Write or AI-draft the memo first, then let the devil's advocate attack it."}</p>
      )}
    </section>
  );
}
