import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import { api } from "../api";
import { formatDate } from "../format";
import Icon from "./Icon";

const SEVERITY = { high: "High", medium: "Medium", low: "Low" };

/** The AI plays the most sceptical committee member and attacks the thesis. Saved on the pitch for the team. */
export default function DevilsAdvocate({ pitchId, hasMemo, canEdit, onTaskAdded }) {
  const [critique, setCritique] = useState(undefined); // undefined while loading, null when there is none yet
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(null);
  const [added, setAdded] = useState({}); // question or research item -> true once it's a task

  useEffect(() => {
    let cancelled = false;
    api.getCritique(pitchId)
      .then((c) => { if (!cancelled) setCritique(c); })
      .catch(() => { if (!cancelled) setCritique(null); });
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

  const addTask = async (key, title) => {
    await api.createTask(pitchId, title.length > 190 ? `${title.slice(0, 187)}…` : title);
    setAdded((a) => ({ ...a, [key]: true }));
    onTaskAdded?.();
  };

  return (
    <section className="section critique" aria-labelledby="critique-title">
      <div className="section-head">
        <h2 className="section-title" id="critique-title">Devil&apos;s advocate</h2>
        {canEdit && (
          <button className="btn btn-sm btn-accent" onClick={run} disabled={running || !hasMemo}
            title={hasMemo ? undefined : "Write or draft the memo first"}>
            <Icon name="gavel" /> {running ? "Thinking…" : critique ? "Challenge again" : "Challenge this thesis"}
          </button>
        )}
      </div>
      <p className="section-note">
        The AI plays the most sceptical member of the committee, attacking the thesis with the memo, your research and the company&apos;s reported figures.
      </p>
      {error && <p className="form-error">{error}</p>}

      {critique === null && !running && (
        <p className="muted">{hasMemo ? "No critique yet. Run one before the vote." : "Write or AI-draft the memo first, then let the devil's advocate attack it."}</p>
      )}

      {critique && (
        <>
          <blockquote className="critique-verdict">
            <span className="kicker">Biggest weakness</span>
            {critique.verdict}
          </blockquote>
          <ol className="critique-list">
            {critique.challenges.map((c, i) => (
              <li key={i} className="critique-item">
                <header>
                  <span className={`severity severity-${c.severity}`}>{SEVERITY[c.severity] || SEVERITY.medium}</span>
                  <h3>{c.title}</h3>
                </header>
                <div className="prose"><ReactMarkdown>{c.argument}</ReactMarkdown></div>
                <div className="critique-question">
                  <p><strong>Question for the team:</strong> {c.question}</p>
                  {canEdit && (
                    <button className="btn btn-sm" disabled={added[c.question]} onClick={() => addTask(c.question, `Answer: ${c.question}`)}>
                      {added[c.question] ? "Task added" : "Add as task"}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ol>
          {critique.missing_research?.length > 0 && (
            <div className="critique-missing">
              <h3 className="subhead">Research still missing</h3>
              <ul>
                {critique.missing_research.map((m) => (
                  <li key={m}>
                    <span>{m}</span>
                    {canEdit && (
                      <button className="link" disabled={added[m]} onClick={() => addTask(m, m)}>
                        {added[m] ? "Added" : "Add as task"}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="source">
            Challenged {critique.created_at ? formatDate(critique.created_at) : ""}{critique.by_name ? ` by ${critique.by_name}` : ""}.
            AI-generated: check its claims against the sources it cites.
          </p>
        </>
      )}
    </section>
  );
}
