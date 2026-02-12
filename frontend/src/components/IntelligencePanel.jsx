import { useState, useEffect } from "react";
import { api } from "../api";

function InsightList({ items, label, onCitationClick }) {
  if (items.length === 0) {
    return <p className="placeholder">None extracted yet</p>;
  }
  return (
    <ul className="insight-list">
      {items.map((item) => (
        <li key={item.id} className="insight-item">
          <span className="insight-content">{item.content}</span>
          {item.source_message_id && (
            <button
              className="citation-link"
              onClick={() => onCitationClick(item.source_message_id)}
            >
              #{item.source_message_id}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

export default function IntelligencePanel({ projectId, onCitationClick }) {
  const [insights, setInsights] = useState(null);
  const [question, setQuestion] = useState("");
  const [askResult, setAskResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!projectId) {
      setInsights(null);
      return;
    }
    api.getInsights(projectId).then(setInsights).catch(console.error);
  }, [projectId]);

  const handleRefresh = async () => {
    setExtracting(true);
    try {
      const result = await api.extractInsights(projectId);
      setInsights(result);
    } catch (err) {
      console.error(err);
    } finally {
      setExtracting(false);
    }
  };

  const handleAsk = async (e) => {
    e.preventDefault();
    if (!question.trim()) return;
    setLoading(true);
    setError(null);
    setAskResult(null);
    try {
      const res = await api.askProject(projectId, question.trim());
      setAskResult(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (!projectId) {
    return (
      <div className="intel-panel">
        <h2>Project Intelligence</h2>
        <p className="hint">Select a project to unlock AI features</p>
      </div>
    );
  }

  const contradictions = insights?.contradictions || [];
  const decisions = insights?.decisions || [];
  const openQuestions = insights?.open_questions || [];
  const keyFacts = insights?.key_facts || [];

  return (
    <div className="intel-panel">
      <div className="intel-header">
        <h2>Project Intelligence</h2>
        <button
          className="refresh-btn"
          onClick={handleRefresh}
          disabled={extracting}
          title="Re-scan messages for insights"
        >
          {extracting ? "..." : "Refresh"}
        </button>
      </div>

      {contradictions.length > 0 && (
        <div className="intel-section contradiction-section">
          <h3>Contradictions <span className="insight-count contradiction-count">{contradictions.length}</span></h3>
          <ul className="insight-list">
            {contradictions.map((item) => (
              <li key={item.id} className="insight-item contradiction-item">
                <span className="contradiction-icon">!</span>
                <span className="insight-content">{item.content}</span>
                {item.source_message_id && (
                  <button
                    className="citation-link"
                    onClick={() => onCitationClick(item.source_message_id)}
                  >
                    #{item.source_message_id}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="intel-section">
        <h3>Decisions <span className="insight-count">{decisions.length}</span></h3>
        <InsightList items={decisions} label="decision" onCitationClick={onCitationClick} />
      </div>

      <div className="intel-section">
        <h3>Open Questions <span className="insight-count">{openQuestions.length}</span></h3>
        <InsightList items={openQuestions} label="question" onCitationClick={onCitationClick} />
      </div>

      <div className="intel-section">
        <h3>Key Facts <span className="insight-count">{keyFacts.length}</span></h3>
        <InsightList items={keyFacts} label="fact" onCitationClick={onCitationClick} />
      </div>

      <div className="intel-section ask-section">
        <h3>Ask the Project</h3>
        <form onSubmit={handleAsk} className="ask-form">
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="What do you want to know?"
            maxLength={2000}
          />
          <button type="submit" disabled={loading}>
            {loading ? "..." : "Ask"}
          </button>
        </form>
        {error && <p className="error">{error}</p>}
        {askResult && (
          <div className="ask-result">
            <p className="answer">{askResult.answer}</p>
            {askResult.citations.length > 0 && (
              <p className="citations">
                Sources:{" "}
                {askResult.citations.map((id, i) => (
                  <span key={id}>
                    {i > 0 && ", "}
                    <button
                      className="citation-link"
                      onClick={() => onCitationClick(id)}
                    >
                      #{id}
                    </button>
                  </span>
                ))}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
