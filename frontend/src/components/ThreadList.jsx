import { useState, useEffect } from "react";
import { api } from "../api";
import { useToast } from "./Toast";

export default function ThreadList({ projectId, selected, onSelect }) {
  const { confirm } = useToast();
  const [threads, setThreads] = useState([]);
  const [title, setTitle] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState("");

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
    if (!(await confirm("Delete this thread and all its channels?"))) return;
    try {
      await api.deleteThread(id);
      setThreads((prev) => prev.filter((t) => t.id !== id));
      if (selected === id) onSelect(null);
    } catch (err) {
      setError(err.message);
    }
  };

  const startRename = (e, t) => {
    e.stopPropagation();
    setEditingId(t.id);
    setEditTitle(t.title);
  };

  const handleRename = async (id) => {
    if (!editTitle.trim() || editTitle.trim() === threads.find((t) => t.id === id)?.title) {
      setEditingId(null);
      return;
    }
    try {
      await api.renameThread(id, editTitle.trim());
      setThreads((prev) => prev.map((t) => t.id === id ? { ...t, title: editTitle.trim() } : t));
    } catch (err) {
      setError(err.message);
    }
    setEditingId(null);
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
                {editingId === t.id ? (
                  <input
                    className="rename-input"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    onBlur={() => handleRename(t.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleRename(t.id);
                      if (e.key === "Escape") setEditingId(null);
                    }}
                    onClick={(e) => e.stopPropagation()}
                    maxLength={200}
                    autoFocus
                  />
                ) : (
                  <div className="thread-title" onDoubleClick={(e) => startRename(e, t)}>
                    {t.title}
                  </div>
                )}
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
