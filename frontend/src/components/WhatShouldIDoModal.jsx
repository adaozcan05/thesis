import { useState } from "react";
import { api } from "../api";

const PRIORITY_LABELS = {
  P0: { label: "P0", className: "wsid-priority-p0" },
  P1: { label: "P1", className: "wsid-priority-p1" },
  P2: { label: "P2", className: "wsid-priority-p2" },
};

export default function WhatShouldIDoModal({ projectId, onClose }) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);

  const handleGenerate = async () => {
    setLoading(true);
    try {
      const data = await api.whatShouldIDo(projectId);
      setResult(data);
    } catch (err) {
      console.error(err);
      setResult({ content: { actions: [{ priority: "P0", action: "Failed to generate. Try again.", reason: "" }] } });
    } finally {
      setLoading(false);
    }
  };

  const actions = result?.content?.actions || [];

  return (
    <div className="wsid-overlay" onClick={onClose}>
      <div className="wsid-modal" onClick={(e) => e.stopPropagation()}>
        <div className="wsid-header">
          <h2 className="wsid-title">Focus</h2>
          <button className="wsid-close" onClick={onClose}>&times;</button>
        </div>

        <div className="wsid-body">
          {!result && !loading && (
            <div className="wsid-prompt">
              <p className="wsid-prompt-text">
                Get a personalized, prioritized action list based on your threads, tasks, and project activity.
              </p>
              <button className="wsid-generate-btn" onClick={handleGenerate}>
                Generate My Actions
              </button>
            </div>
          )}

          {loading && (
            <div className="wsid-loading">
              <div className="wsid-spinner" />
              <span>Analyzing your project...</span>
            </div>
          )}

          {actions.length > 0 && (
            <div className="wsid-actions">
              {actions.map((a, i) => {
                const prio = PRIORITY_LABELS[a.priority] || PRIORITY_LABELS.P2;
                return (
                  <div key={i} className="wsid-action">
                    <div className={`wsid-action-priority ${prio.className}`}>
                      {prio.label}
                    </div>
                    <div className="wsid-action-body">
                      <div className="wsid-action-text">{a.action}</div>
                      {a.reason && <div className="wsid-action-reason">{a.reason}</div>}
                      {a.thread && <div className="wsid-action-thread">{a.thread}</div>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {result && (
            <button className="wsid-refresh-btn" onClick={handleGenerate} disabled={loading}>
              Refresh
            </button>
          )}

          <div className="feed-trust-notice">
            AI summary only uses items you have access to.
          </div>
        </div>
      </div>
    </div>
  );
}
