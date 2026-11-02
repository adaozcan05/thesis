import { useState } from "react";
import { api } from "../api";
import ReactMarkdown from "react-markdown";
import { SkeletonText } from "./ui/Skeleton";
import EmptyState from "./ui/EmptyState";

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
          onClick={() => askSuggestion("What happened recently in this fund? Summarise new research, stage changes and key updates across our pitches.")}
          disabled={loading}
        >
          What happened lately?
        </button>
        <button
          className="ai-suggestion-btn"
          onClick={() => askSuggestion("What investment decisions has the fund made, and why?")}
          disabled={loading}
        >
          Key decisions
        </button>
        <button
          className="ai-suggestion-btn"
          onClick={() => askSuggestion("Which open research questions are blocking our pitches?")}
          disabled={loading}
        >
          Open questions
        </button>
        <button
          className="ai-suggestion-btn"
          onClick={() => askSuggestion("Do any of our pitches contradict each other, or rely on conflicting assumptions?")}
          disabled={loading}
        >
          Find contradictions
        </button>
      </div>

      <div className="ai-popup-content">
        {loading && (
          <div className="ai-loading">
            <SkeletonText lines={4} />
          </div>
        )}
        {!loading && answer && (
          <div className="ai-answer">
            <ReactMarkdown>{answer}</ReactMarkdown>
            {citations.length > 0 && (
              <div className="ai-citations">
                <span className="citations-label">Sources:</span>
                {citations.map((id, i) => (
                  <button
                    key={id}
                    className="citation-link"
                    onClick={() => onCitationClick?.(id)}
                    title={`Go to message #${id}`}
                  >
                    [{i + 1}] #{id}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {!loading && !answer && (
          <EmptyState
            icon={"\u{2728}"}
            title="Ask about your fund"
            description="Pick a suggestion above or type your own question to get AI insights."
          />
        )}
      </div>

      <form onSubmit={handleAsk} className="ai-popup-input">
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask anything about this fund's research..."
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
