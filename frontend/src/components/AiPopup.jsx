import { useState } from "react";
import { api } from "../api";
import ReactMarkdown from "react-markdown";

export default function AiPopup({ projectId, onClose, onCitationClick }) {
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);
  const [question, setQuestion] = useState("");
  const [citations, setCitations] = useState([]);

  const askSuggestion = async (prompt) => {
    setLoading(true);
    setAnswer("");
    setCitations([]);
    try {
      const res = await api.askProject(projectId, prompt);
      setAnswer(res.answer);
      setCitations(res.citations || []);
    } catch (err) {
      setAnswer("Error: " + err.message);
    }
    setLoading(false);
  };

  const handleAsk = async (e) => {
    e.preventDefault();
    if (!question.trim() || loading) return;
    const q = question.trim();
    setQuestion("");
    await askSuggestion(q);
  };

  return (
    <div className="ai-popup">
      <div className="ai-popup-header">
        <h3>AI Assistant</h3>
        <button className="ai-popup-close" onClick={onClose}>&times;</button>
      </div>

      <div className="ai-suggestions">
        <button
          className="ai-suggestion-btn"
          onClick={() => askSuggestion("What happened recently in this project? Give a brief summary of recent activity and key updates.")}
          disabled={loading}
        >
          What happened lately?
        </button>
        <button
          className="ai-suggestion-btn"
          onClick={() => askSuggestion("What are the key decisions that have been made in this project?")}
          disabled={loading}
        >
          Key decisions
        </button>
        <button
          className="ai-suggestion-btn"
          onClick={() => askSuggestion("What are the open questions or unresolved issues in this project?")}
          disabled={loading}
        >
          Open questions
        </button>
        <button
          className="ai-suggestion-btn"
          onClick={() => askSuggestion("Are there any contradictions or conflicts in the project discussions?")}
          disabled={loading}
        >
          Find contradictions
        </button>
      </div>

      <div className="ai-popup-content">
        {loading && (
          <div className="ai-loading">
            <div className="loading-dots"><span></span><span></span><span></span></div>
            <p>Thinking...</p>
          </div>
        )}
        {!loading && answer && (
          <div className="ai-answer">
            <ReactMarkdown>{answer}</ReactMarkdown>
            {citations.length > 0 && (
              <div className="ai-citations">
                <span className="citations-label">Sources:</span>
                {citations.map((id) => (
                  <button
                    key={id}
                    className="citation-link"
                    onClick={() => onCitationClick?.(id)}
                  >
                    #{id}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {!loading && !answer && (
          <div className="ai-empty">
            <p>Ask a question or pick a suggestion above to get AI insights about your project.</p>
          </div>
        )}
      </div>

      <form onSubmit={handleAsk} className="ai-popup-input">
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask anything about this project..."
          maxLength={2000}
          disabled={loading}
        />
        <button type="submit" disabled={loading || !question.trim()}>
          &uarr;
        </button>
      </form>
    </div>
  );
}
