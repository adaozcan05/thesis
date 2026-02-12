import { useState, useEffect } from "react";
import { api } from "../api";

export default function ThreadList({ projectId, selected, onSelect }) {
  const [threads, setThreads] = useState([]);
  const [title, setTitle] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!projectId) {
      setThreads([]);
      return;
    }
    setLoading(true);
    setError(null);
    api
      .listThreads(projectId)
      .then(setThreads)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [projectId]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      const t = await api.createThread(projectId, title.trim());
      setThreads((prev) => [...prev, { ...t, channel_count: 0 }]);
      setTitle("");
      onSelect(t.id);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async (e, id) => {
    e.stopPropagation();
    if (!confirm("Delete this thread and all its channels?")) return;
    try {
      await api.deleteThread(id);
      setThreads((prev) => prev.filter((t) => t.id !== id));
      if (selected === id) onSelect(null);
    } catch (err) {
      setError(err.message);
    }
  };

  if (!projectId)
    return (
      <div className="panel">
        <h2>Threads</h2>
        <p className="hint">Select a project to see threads</p>
      </div>
    );

  return (
    <div className="panel">
      <h2>Threads</h2>
      {error && <p className="panel-error">{error}</p>}
      {loading ? (
        <p className="hint">Loading...</p>
      ) : threads.length === 0 ? (
        <p className="hint">No threads yet — create one below</p>
      ) : (
        <ul className="item-list">
          {threads.map((t) => (
            <li
              key={t.id}
              className={t.id === selected ? "active" : ""}
              onClick={() => onSelect(t.id)}
            >
              <div className="thread-info">
                <div className="thread-title">{t.title}</div>
                <div className="thread-meta">
                  <span className="thread-count">{t.channel_count} {t.channel_count === 1 ? "channel" : "channels"}</span>
                </div>
              </div>
              <button
                className="delete-btn"
                onClick={(e) => handleDelete(e, t.id)}
                title="Delete thread"
              >
                x
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={handleCreate} className="create-form">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="New thread title"
          maxLength={200}
        />
        <button type="submit">+</button>
      </form>
    </div>
  );
}
