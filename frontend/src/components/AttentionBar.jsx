import { useState, useEffect } from "react";
import { api } from "../api";

export default function AttentionBar({ projectId }) {
  const [feed, setFeed] = useState(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.getFeed(projectId).then((data) => {
      if (!cancelled) setFeed(data);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [projectId]);

  if (!feed) return null;

  const signals = feed.needs_attention || [];
  if (signals.length === 0) return null;

  // Group signals by type
  const groups = {};
  for (const s of signals) {
    if (!groups[s.type]) groups[s.type] = [];
    groups[s.type].push(s);
  }

  const TYPE_CONFIG = {
    blocked_thread: { label: "blocked", color: "#ef4444" },
    overdue_task: { label: "overdue", color: "#ef4444" },
    unassigned_thread: { label: "unassigned", color: "#f59e0b" },
    open_question: { label: "open questions", color: "#6b7280" },
  };

  const pills = [];
  for (const [type, items] of Object.entries(groups)) {
    const cfg = TYPE_CONFIG[type] || { label: type, color: "#6b7280" };
    pills.push({ label: `${items.length} ${cfg.label}`, color: cfg.color, items: items.map((s) => s.title) });
  }

  return (
    <div className={`attn-bar ${expanded ? "attn-bar-expanded" : ""}`}>
      <div className="attn-bar-summary" onClick={() => setExpanded(!expanded)}>
        <span className="attn-bar-icon">!</span>
        <div className="attn-bar-pills">
          {pills.map((p, i) => (
            <span key={i} className="attn-pill" style={{ "--pill-color": p.color }}>
              {p.label}
            </span>
          ))}
        </div>
        <span className="attn-bar-toggle">{expanded ? "\u25B2" : "\u25BC"}</span>
      </div>
      {expanded && (
        <div className="attn-bar-details">
          {pills.map((p, i) => (
            <div key={i} className="attn-group">
              <span className="attn-group-label" style={{ color: p.color }}>{p.label}</span>
              <div className="attn-group-items">
                {p.items.map((item, j) => (
                  <span key={j} className="attn-group-item">{item}</span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
