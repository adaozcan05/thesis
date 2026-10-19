import { useState, useEffect, useCallback } from "react";
import { api } from "../api";
import useProjectStore from "../stores/projectStore";
import Icon from "./Icon";
import PermissionControl from "./PermissionControl";
import AiAccessToggle from "./AiAccessToggle";
import ProjectSettingsModal from "./ProjectSettingsModal";

const STATUS_OPTIONS = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "blocked", label: "Blocked" },
  { value: "done", label: "Done" },
];

const SORT_OPTIONS = [
  { value: "updated", label: "Recently Updated" },
  { value: "created", label: "Created" },
  { value: "title", label: "Title" },
];

function getAccentColor(status) {
  if (status === "blocked") return "var(--tc-error)";
  if (status === "done") return "var(--tc-outline)";
  return "var(--tc-tertiary)";
}

function getStatusLabel(status) {
  if (status === "blocked") return "Alert";
  if (status === "done") return "Archived";
  return "Active";
}

export default function ThreadListView({ projectId, projectRole, currentUserId }) {
  const [threads, setThreads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortBy, setSortBy] = useState("updated");
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [showSort, setShowSort] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const openThread = useProjectStore((s) => s.openThread);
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

  const handleCreateThread = async () => {
    if (!newTitle.trim()) return;
    try {
      await api.createThread(projectId, newTitle.trim());
      setNewTitle("");
      setCreating(false);
      reloadBoard();
    } catch (err) { console.error(err); }
  };

  const handleOpenThread = (thread) => {
    openThread(thread.id);
  };

  const currentSortLabel = SORT_OPTIONS.find(o => o.value === sortBy)?.label || "Sort";

  if (loading) {
    return <div className="tl-loading">Loading...</div>;
  }

  const activeCount = threads.filter(t => t.status === "active" || !t.status).length;
  const blockedCount = threads.filter(t => t.status === "blocked").length;
  const doneCount = threads.filter(t => t.status === "done").length;

  const renderCard = (thread) => {
    const tasksDone = thread.tasks?.filter((t) => t.done).length || 0;
    const tasksTotal = thread.tasks?.length || 0;
    const accent = getAccentColor(thread.status);
    const isDone = thread.status === "done";
    const isBlocked = thread.status === "blocked";
    const statusLabel = getStatusLabel(thread.status);
    const owner = thread.owner_email?.split("@")[0];

    return (
      <div
        key={thread.id}
        className={`tc ${isDone ? "tc-done" : ""}`}
        onClick={() => handleOpenThread(thread)}
      >
        {/* Left accent strip */}
        <div className="tc-strip" style={{ background: accent }} />

        {/* Status badge */}
        <div className="tc-top">
          <div className="tc-status">
            <div className="tc-status-dot" style={{
              background: accent,
              boxShadow: !isDone ? `0 0 8px color-mix(in srgb, ${accent} 60%, transparent)` : "none",
            }} />
            <span className="tc-status-label" style={{ color: accent }}>{statusLabel}</span>
          </div>
          <div className="tc-hover-actions">
            {thread.ai_access === false && (
              <AiAccessToggle itemId={thread.id} itemType="thread" aiAccess={false} onChanged={() => reloadBoard()} compact />
            )}
            {thread.visibility && thread.visibility !== "all" && (
              <PermissionControl
                itemId={thread.id}
                itemType="thread"
                visibility={thread.visibility}
                editPermission={thread.edit_permission || "editors"}
                onChanged={() => reloadBoard()}
                compact
              />
            )}
            <button className="tc-hover-btn" onClick={(e) => { e.stopPropagation(); handleOpenThread(thread); }}>
              <Icon name="open_in_full" />
            </button>
            <button className="tc-hover-btn" onClick={(e) => e.stopPropagation()}>
              <Icon name="more_horiz" />
            </button>
          </div>
        </div>

        {/* Title + description */}
        <div className="tc-content">
          <h3 className={`tc-title ${isDone ? "tc-title-done" : ""}`}>{thread.title}</h3>
          {thread.next_step && (
            <p className="tc-desc">{thread.next_step}</p>
          )}
          {isBlocked && thread.blocker_reason && (
            <p className="tc-desc tc-desc-error">{thread.blocker_reason}</p>
          )}
        </div>

        {/* Next step callout */}
        <div className="tc-footer">
          {thread.next_step && (
            <div className="tc-nextstep" style={{ borderLeftColor: `color-mix(in srgb, ${accent} 40%, transparent)` }}>
              <p className="tc-nextstep-label">{isDone ? "Completed" : isBlocked ? "Blocked" : "Next Step"}</p>
              <p className="tc-nextstep-text">"{thread.next_step}"</p>
            </div>
          )}

          <div className="tc-meta">
            {owner && (
              <div className="tc-avatars">
                <div className="tc-avatar">{owner[0]?.toUpperCase()}</div>
              </div>
            )}
            <span className="tc-id">ID-{String(thread.id).padStart(5, "0")}</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="tl">
      {/* Page header */}
      <div className="tl-page-header">
        <h1 className="tl-page-title">Workspace Threads</h1>
        <p className="tl-page-desc">
          Unified stream of active developments. High-density overview of sprint health, ownership, and immediate next steps.
        </p>
      </div>

      {/* Filter toolbar */}
      <div className="tl-toolbar">
        <div className="tl-filters">
          {STATUS_OPTIONS.map((o) => (
            <button
              key={o.value}
              className={`tl-filter-btn ${statusFilter === o.value ? "active" : ""}`}
              onClick={() => setStatusFilter(o.value)}
            >
              {o.label}
            </button>
          ))}
        </div>

        <div className="tl-toolbar-right">
          <button className="tl-sort-btn" onClick={() => setShowSettings(true)} title="GitHub Integration">
            <Icon name="code" />
            <span>GitHub</span>
          </button>
          <div className="tl-sort-wrap">
            <button className="tl-sort-btn" onClick={() => setShowSort(!showSort)}>
              <Icon name="sort" />
              <span>{currentSortLabel}</span>
            </button>
            {showSort && (
              <div className="tl-sort-menu">
                {SORT_OPTIONS.map((o) => (
                  <button
                    key={o.value}
                    className={`tl-sort-option ${sortBy === o.value ? "active" : ""}`}
                    onClick={() => { setSortBy(o.value); setShowSort(false); }}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Create thread inline */}
      {creating && (
        <div className="tl-create">
          <input
            className="tl-create-input"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Thread title..."
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") handleCreateThread();
              if (e.key === "Escape") { setCreating(false); setNewTitle(""); }
            }}
          />
          <button className="tl-create-confirm" onClick={handleCreateThread}>Create</button>
          <button className="tl-create-cancel" onClick={() => { setCreating(false); setNewTitle(""); }}>
            <Icon name="close" />
          </button>
        </div>
      )}

      {/* Thread grid */}
      <div className="tl-grid-wrap">
        <div className="tl-grid">
          {sorted.map(renderCard)}

          {/* Ghost card — new thread */}
          {canEdit && (
            <div className="tc tc-ghost" onClick={() => setCreating(true)}>
              <Icon name="add_circle" className="tc-ghost-icon" />
              <p className="tc-ghost-text">Initialize New Thread</p>
            </div>
          )}
        </div>

        {sorted.length === 0 && !canEdit && (
          <div className="tl-empty">
            <Icon name="chat_bubble" className="tl-empty-icon" />
            <p>No threads yet.</p>
          </div>
        )}
      </div>

      {/* Stats footer — collapsible */}
      <div className="tl-stats-toggle-bar">
        <button className="tl-stats-toggle" onClick={() => setShowStats(!showStats)}>
          <Icon name={showStats ? "expand_more" : "expand_less"} />
          <span>Workspace Health</span>
        </button>
        <div className="tl-stats-online">
          <div className="tl-stats-online-dot" />
          <span>Cortex Engine Online</span>
        </div>
      </div>
      {showStats && (
        <div className="tl-stats">
          <div className="tl-stats-group">
            <p className="tl-stats-label">Workspace Health</p>
            <div className="tl-stats-bars">
              {[0.5, 0.65, 0.8, 1, 0.7, 0.9, 0.6, 0.85].map((h, i) => (
                <div key={i} className="tl-stats-bar" style={{ height: `${h * 48}px`, opacity: 0.2 + h * 0.8 }} />
              ))}
            </div>
          </div>
          <div className="tl-stats-metric">
            <p className="tl-stats-label">Active Threads</p>
            <p className="tl-stats-value">{activeCount}</p>
          </div>
          <div className="tl-stats-metric">
            <p className="tl-stats-label">Blocked</p>
            <p className="tl-stats-value tl-stats-error">{blockedCount}</p>
          </div>
          <div className="tl-stats-metric">
            <p className="tl-stats-label">Completed</p>
            <p className="tl-stats-value">{doneCount}</p>
          </div>
        </div>
      )}

      {/* FAB */}
      {canEdit && (
        <button className="tl-fab" onClick={() => setCreating(true)} title="Create Thread">
          <Icon name="add" filled />
        </button>
      )}

      {showSettings && (
        <ProjectSettingsModal
          projectId={projectId}
          projectRole={projectRole}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
