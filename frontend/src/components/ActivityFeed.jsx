import { useState, useEffect } from "react";
import { api } from "../api";

export default function ActivityFeed({ projectId, onItemClick }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    api
      .getActivity(projectId)
      .then(setItems)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [projectId]);

  const timeAgo = (dateStr) => {
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  };

  return (
    <div className="activity-panel">
      <div className="activity-header">
        <h2>Recent Activity</h2>
      </div>
      {error && <p className="panel-error">{error}</p>}
      {loading ? (
        <div className="loading-dots">
          <span></span><span></span><span></span>
        </div>
      ) : items.length === 0 ? (
        <p className="hint">No activity yet</p>
      ) : (
        <ul className="activity-list">
          {items.map((item) => (
            <li
              key={item.id}
              className="activity-item"
              onClick={() => onItemClick?.(item.channel_id, item.id)}
            >
              <div className="activity-item-header">
                <span className="activity-role">{item.role === "assistant" ? "AI" : "User"}</span>
                <span className="activity-location">{item.thread_title} &gt; {item.channel_name}</span>
                <span className="activity-time">{timeAgo(item.created_at)}</span>
              </div>
              <p className="activity-content">{item.content}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
