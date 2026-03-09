import { useState } from "react";
import { api } from "../api";

export default function ThreadAISnapshot({ threadId }) {
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const handleGenerate = async () => {
    setLoading(true);
    try {
      const data = await api.getThreadSnapshot(threadId);
      setSnapshot(data);
      setExpanded(true);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const content = snapshot?.content || {};

  return (
    <div className="thread-snapshot">
      <button
        className="thread-snapshot-toggle"
        onClick={() => {
          if (!snapshot) handleGenerate();
          else setExpanded(v => !v);
        }}
        disabled={loading}
      >
        <span className="thread-snapshot-icon">&#x2728;</span>
        <span>{loading ? "Generating..." : "Thread Snapshot"}</span>
        {snapshot && <span className="thread-snapshot-arrow">{expanded ? "\u25B2" : "\u25BC"}</span>}
      </button>

      {expanded && snapshot && (
        <div className="thread-snapshot-body">
          {content.goal && (
            <div className="thread-snapshot-row">
              <span className="thread-snapshot-label">Goal</span>
              <span className="thread-snapshot-value">{content.goal}</span>
            </div>
          )}
          {content.current_focus && (
            <div className="thread-snapshot-row">
              <span className="thread-snapshot-label">Focus</span>
              <span className="thread-snapshot-value">{content.current_focus}</span>
            </div>
          )}
          {content.blockers?.length > 0 && (
            <div className="thread-snapshot-row">
              <span className="thread-snapshot-label">Blockers</span>
              <ul className="thread-snapshot-list">
                {content.blockers.map((b, i) => <li key={i}>{b}</li>)}
              </ul>
            </div>
          )}
          {content.open_questions?.length > 0 && (
            <div className="thread-snapshot-row">
              <span className="thread-snapshot-label">Open Questions</span>
              <ul className="thread-snapshot-list">
                {content.open_questions.map((q, i) => <li key={i}>{q}</li>)}
              </ul>
            </div>
          )}
          {content.next_steps?.length > 0 && (
            <div className="thread-snapshot-row">
              <span className="thread-snapshot-label">Next Steps</span>
              <ul className="thread-snapshot-list">
                {content.next_steps.map((s, i) => <li key={i}>{s}</li>)}
              </ul>
            </div>
          )}
          <div className="thread-snapshot-actions">
            <button className="thread-snapshot-refresh" onClick={handleGenerate} disabled={loading}>
              {loading ? "Refreshing..." : "Refresh"}
            </button>
            <span className="thread-snapshot-time">
              {new Date(snapshot.created_at).toLocaleString()}
            </span>
          </div>
          <div className="feed-trust-notice">
            AI summary only uses items you have access to.
          </div>
        </div>
      )}
    </div>
  );
}
