import { useState, useEffect, useCallback, useRef } from "react";
import { api } from "../api";
import ThreadDetailPanel from "./ThreadDetailPanel";
import AttentionBar from "./AttentionBar";

function timeAgo(dateStr) {
  if (!dateStr) return "";
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return "1d ago";
  return `${days}d ago`;
}

const CARD_COLORS = [
  "#3b82f6", "#8b5cf6", "#ec4899", "#f59e0b", "#10b981",
  "#06b6d4", "#6366f1", "#f43f5e", "#84cc16", "#14b8a6",
];

function getCardAccent(title, status) {
  if (status === "blocked") return "#ef4444";
  if (status === "done") return "#22c55e";
  let hash = 0;
  for (let i = 0; i < (title || "").length; i++) hash = ((hash << 5) - hash + title.charCodeAt(i)) | 0;
  return CARD_COLORS[Math.abs(hash) % CARD_COLORS.length];
}

function getStatusLabel(status) {
  if (status === "blocked") return "Blocked";
  if (status === "done") return "Done";
  return null;
}

const STATUS_OPTIONS = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "blocked", label: "Blocked" },
  { value: "done", label: "Done" },
];

const SORT_OPTIONS = [
  { value: "updated", label: "Last updated" },
  { value: "created", label: "Created" },
  { value: "title", label: "Title" },
];

export default function ThreadListView({ projectId, projectRole, currentUserId }) {
  const [threads, setThreads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortBy, setSortBy] = useState("updated");
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const gridRef = useRef(null);

  const canEdit = projectRole === "owner" || projectRole === "admin" || projectRole === "editor";
  const canAdmin = projectRole === "owner" || projectRole === "admin";

  const loadBoard = useCallback(async () => {
    try {
      const data = await api.getBoard(projectId);
      setThreads(data.threads || []);
    } catch (err) {
      console.error("Failed to load threads:", err);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => { loadBoard(); }, [loadBoard]);
  const reloadBoard = useCallback(() => { loadBoard(); }, [loadBoard]);

  const filtered = threads.filter((t) => {
    if (statusFilter !== "all" && t.status !== statusFilter) return false;
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    if (sortBy === "updated") return new Date(b.last_activity || b.updated_at || b.created_at) - new Date(a.last_activity || a.updated_at || a.created_at);
    if (sortBy === "created") return new Date(b.created_at) - new Date(a.created_at);
    if (sortBy === "title") return (a.title || "").localeCompare(b.title || "");
    return 0;
  });

  const selectedThread = threads.find((t) => t.id === selectedId);

  useEffect(() => {
    const h = (e) => { if (e.key === "Escape" && selectedId) setSelectedId(null); };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [selectedId]);

  const handleCreateThread = async () => {
    if (!newTitle.trim()) return;
    try {
      await api.createThread(projectId, newTitle.trim());
      setNewTitle("");
      setCreating(false);
      reloadBoard();
    } catch (err) { console.error(err); }
  };

  if (loading) {
    return <div className="tl-loading">Loading...</div>;
  }

  const renderCard = (thread) => {
    const tasksDone = thread.tasks?.filter((t) => t.done).length || 0;
    const tasksTotal = thread.tasks?.length || 0;
    const chatCount = thread.chats?.length || 0;
    const accent = getCardAccent(thread.title, thread.status);
    const statusLabel = getStatusLabel(thread.status);

    return (
      <div
        key={thread.id}
        className={`tl-card ${selectedId === thread.id ? "tl-card-selected" : ""}`}
        onClick={() => setSelectedId(thread.id)}
      >
        <div className="tl-card-accent" style={{ background: accent }} />
        <div className="tl-card-body">
          <div className="tl-card-title">{thread.title}</div>
          {thread.next_step && (
            <div className="tl-card-subtitle">{thread.next_step}</div>
          )}
          <div className="tl-card-meta">
            {statusLabel && (
              <span className="tl-card-status" style={{ color: accent }}>{statusLabel}</span>
            )}
            {thread.owner_email && (
              <span className="tl-card-owner">{thread.owner_email.split("@")[0]}</span>
            )}
          </div>
          <div className="tl-card-footer">
            <span className="tl-card-dot" style={{ background: accent }} />
            <span className="tl-card-time">
              {timeAgo(thread.last_activity || thread.updated_at || thread.created_at)}
            </span>
            {tasksTotal > 0 && (
              <span className="tl-card-badge">{tasksDone}/{tasksTotal}</span>
            )}
            {chatCount > 0 && (
              <span className="tl-card-badge">{chatCount} chats</span>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="tl">
      <AttentionBar projectId={projectId} />

      <div className="tl-toolbar">
        <div className="tl-toolbar-left">
          <select className="tl-filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <select className="tl-sort" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
            {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <div className="tl-toolbar-right">
          <span className="tl-toolbar-count">{sorted.length} thread{sorted.length !== 1 ? "s" : ""}</span>
        </div>
      </div>

      {creating && (
        <div className="tl-create-row">
          <input className="tl-create-input" value={newTitle} onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Thread title..." autoFocus
            onKeyDown={(e) => { if (e.key === "Enter") handleCreateThread(); if (e.key === "Escape") { setCreating(false); setNewTitle(""); } }} />
          <button className="tl-create-confirm" onClick={handleCreateThread}>Create</button>
          <button className="tl-create-cancel" onClick={() => { setCreating(false); setNewTitle(""); }}>&times;</button>
        </div>
      )}

      <div className="tl-scroll" ref={gridRef}>
        <div className="tl-grid">
          {canEdit && (
            <div className="tl-card tl-card-new" onClick={() => setCreating(true)}>
              <div className="tl-card-accent" style={{ background: "var(--border)" }} />
              <div className="tl-card-body tl-card-new-body">
                <span className="tl-card-new-icon">+</span>
                <span className="tl-card-new-label">New thread</span>
              </div>
            </div>
          )}
          {sorted.map(renderCard)}
        </div>

        {sorted.length === 0 && !canEdit && (
          <div className="tl-empty">No threads yet.</div>
        )}
      </div>

      {selectedThread && (
        <ThreadDetailPanel
          thread={selectedThread}
          canEdit={canEdit}
          canAdmin={canAdmin}
          onClose={() => setSelectedId(null)}
          onReload={reloadBoard}
        />
      )}
    </div>
  );
}
