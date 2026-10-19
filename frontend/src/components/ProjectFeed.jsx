import { useState, useEffect, useCallback, useRef } from "react";
import { api } from "../api";
import useProjectStore from "../stores/projectStore";
import Icon from "./Icon";

function timeAgo(dateStr) {
  if (!dateStr) return "no activity";
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

const SIGNAL_TYPE_CONFIG = {
  blocked_thread: { label: "Blocked Threads", icon: "error", color: "var(--tc-error)", priority: "High Priority" },
  overdue_task: { label: "Overdue Tasks", icon: "schedule", color: "var(--tc-tertiary)", priority: "Timeline" },
  unassigned_thread: { label: "Unassigned Items", icon: "person_off", color: "var(--tc-secondary)", priority: "Resources" },
  open_question: { label: "Open Questions", icon: "help", color: "var(--tc-outline)", priority: "Review" },
  stale_thread: { label: "Stale Threads", icon: "hourglass_empty", color: "var(--tc-outline)", priority: "Attention" },
  no_next_step: { label: "No Next Step", icon: "trending_flat", color: "var(--tc-outline)", priority: "Structure" },
  no_tasks: { label: "No Tasks", icon: "playlist_remove", color: "var(--tc-outline)", priority: "Structure" },
};

function groupSignalsByType(signals) {
  const groups = {};
  for (const s of signals) {
    if (!groups[s.type]) groups[s.type] = [];
    groups[s.type].push(s);
  }
  const order = ["blocked_thread", "overdue_task", "unassigned_thread", "open_question", "stale_thread", "no_next_step", "no_tasks"];
  return order
    .filter((type) => groups[type]?.length > 0)
    .map((type) => ({ type, config: SIGNAL_TYPE_CONFIG[type], signals: groups[type] }));
}

function AssignDropdown({ threadId, members, onAssigned }) {
  const [open, setOpen] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const handleAssign = async (userId, name) => {
    setAssigning(true);
    try {
      await api.updateThread(threadId, { owner_id: userId });
      setOpen(false);
      onAssigned(name);
    } catch (err) { console.error("Assign error:", err); }
    finally { setAssigning(false); }
  };

  return (
    <div className="fd-assign-wrap" ref={ref}>
      <button className="fd-item-action" onClick={(e) => { e.stopPropagation(); setOpen(!open); }} disabled={assigning}>
        {assigning ? "..." : "Assign"}
      </button>
      {open && (
        <div className="fd-assign-menu" onClick={(e) => e.stopPropagation()}>
          {members.map((m) => (
            <button key={m.user_id} className="fd-assign-option" onClick={() => handleAssign(m.user_id, m.display_name || m.email.split("@")[0])}>
              {m.display_name || m.email.split("@")[0]}
            </button>
          ))}
          {members.length === 0 && <div className="fd-assign-empty">No members</div>}
        </div>
      )}
    </div>
  );
}

export default function ProjectFeed({ projectId, projectName, projectRole, currentUserId }) {
  const focusOnThread = useProjectStore((s) => s.focusOnThread);
  const [feed, setFeed] = useState(null);
  const [loading, setLoading] = useState(true);
  const [snapshot, setSnapshot] = useState(null);
  const [snapshotLoading, setSnapshotLoading] = useState(false);
  const [toast, setToast] = useState(null);
  const seenRef = useRef(false);
  const toastTimer = useRef(null);

  const loadFeed = useCallback(async () => {
    try {
      const data = await api.getFeed(projectId);
      setFeed(data);
    } catch (err) { console.error("Feed load error:", err); }
    finally { setLoading(false); }
  }, [projectId]);

  useEffect(() => {
    seenRef.current = false;
    setLoading(true); setFeed(null); setSnapshot(null);
    loadFeed();
    api.getLatestProjectSnapshot(projectId).then(s => { if (s) setSnapshot(s); }).catch(() => {});
  }, [projectId, loadFeed]);

  useEffect(() => {
    if (feed && !seenRef.current) {
      seenRef.current = true;
      api.markProjectSeen(projectId).catch(() => {});
    }
  }, [feed, projectId]);

  const handleRefreshSnapshot = async () => {
    setSnapshotLoading(true);
    try {
      const s = await api.getProjectSnapshot(projectId);
      setSnapshot(s);
    } catch (err) { console.error("Snapshot error:", err); }
    finally { setSnapshotLoading(false); }
  };

  const showToast = (message) => {
    clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  };

  const handleUnblock = async (signal) => {
    if (!signal.thread_id) return;
    try {
      await api.updateThread(signal.thread_id, { status: "active" });
      showToast("Thread unblocked.");
      loadFeed();
    } catch (err) { console.error("Unblock error:", err); }
  };

  if (loading) {
    return <div className="fd-loading">Loading feed...</div>;
  }

  const { stats = {}, needs_attention = [], your_work = [], recent_changes = [], team_pulse = [] } = feed || {};
  const signalGroups = groupSignalsByType(needs_attention);

  // Top 3 signal groups for stat cards
  const topSignals = signalGroups.slice(0, 3);

  return (
    <div className="fd">
      {/* Header */}
      <div className="fd-header">
        <div>
          <p className="fd-header-sub">Automated Intelligence Digest</p>
          <h2 className="fd-header-title">Intelligence Feed</h2>
        </div>
        <div className="fd-header-right">
          <button className="fd-generate-btn" onClick={handleRefreshSnapshot} disabled={snapshotLoading}>
            {snapshotLoading ? "Generating..." : "Generate Report"}
          </button>
        </div>
      </div>

      {/* Bento grid */}
      <div className="fd-bento">
        {/* Left column */}
        <div className="fd-main">
          {/* Signal stat cards */}
          {topSignals.length > 0 && (
            <div className="fd-signal-cards">
              {topSignals.map((group) => (
                <div key={group.type} className="fd-signal-card" onClick={() => focusOnThread(group.signals[0]?.thread_id)}>
                  <div className="fd-signal-card-top">
                    <Icon name={group.config.icon} filled className="fd-signal-card-icon" style={{ color: group.config.color }} />
                    <span className="fd-signal-card-priority" style={{ color: group.config.color }}>{group.config.priority}</span>
                  </div>
                  <p className="fd-signal-card-count">{String(group.signals.length).padStart(2, "0")}</p>
                  <p className="fd-signal-card-label">{group.config.label}</p>
                  <Icon name={group.type === "blocked_thread" ? "block" : group.type === "overdue_task" ? "history" : "person_search"} className="fd-signal-card-bg" />
                </div>
              ))}
            </div>
          )}

          {/* Activity feed timeline */}
          <div className="fd-activity">
            <div className="fd-activity-header">
              <h3 className="fd-activity-title">Recent Activity Insights</h3>
              <div className="fd-activity-actions">
                <button className="fd-icon-btn"><Icon name="filter_list" /></button>
                <button className="fd-icon-btn"><Icon name="more_vert" /></button>
              </div>
            </div>

            <div className="fd-timeline">
              {/* AI Snapshot insight */}
              {snapshot?.content && (
                <div className="fd-timeline-item">
                  <div className="fd-timeline-dot" style={{ background: "var(--tc-tertiary)" }} />
                  <div className="fd-timeline-line" />
                  <div className="fd-timeline-content">
                    <span className="fd-timeline-tag" style={{ color: "var(--tc-tertiary)" }}>AI Synthesis</span>
                    <h4 className="fd-timeline-title">Project Intelligence Summary</h4>
                    {snapshot.content.current_focus?.length > 0 && (
                      <p className="fd-timeline-desc">{snapshot.content.current_focus.join(". ")}</p>
                    )}
                    {snapshot.content.risks?.length > 0 && (
                      <div className="fd-timeline-tags">
                        {snapshot.content.risks.map((r, i) => (
                          <span key={i} className="fd-timeline-badge">{r}</span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Blocked signals */}
              {signalGroups.filter(g => g.type === "blocked_thread").map((group) =>
                group.signals.map((signal, i) => (
                  <div key={`blocked-${i}`} className="fd-timeline-item" onClick={() => signal.thread_id && focusOnThread(signal.thread_id)} style={{ cursor: "pointer" }}>
                    <div className="fd-timeline-dot" style={{ background: "var(--tc-error)" }} />
                    <div className="fd-timeline-line" />
                    <div className="fd-timeline-content">
                      <span className="fd-timeline-tag" style={{ color: "var(--tc-error)" }}>Blocking Alert</span>
                      <h4 className="fd-timeline-title">{signal.title}</h4>
                      {signal.description && <p className="fd-timeline-desc">{signal.description}</p>}
                      <button className="fd-item-action fd-action-unblock" onClick={(e) => { e.stopPropagation(); handleUnblock(signal); }}>
                        Unblock
                      </button>
                    </div>
                  </div>
                ))
              )}

              {/* Recent changes */}
              {recent_changes.map((c, i) => (
                <div key={`change-${i}`} className="fd-timeline-item" onClick={() => focusOnThread(c.thread_id)} style={{ cursor: "pointer" }}>
                  <div className="fd-timeline-dot" style={{ background: "var(--tc-secondary)" }} />
                  {i < recent_changes.length - 1 && <div className="fd-timeline-line" />}
                  <div className="fd-timeline-content">
                    <span className="fd-timeline-tag">Update</span>
                    <h4 className="fd-timeline-title">{c.thread_title}</h4>
                    <p className="fd-timeline-desc">{c.description}</p>
                  </div>
                </div>
              ))}

              {needs_attention.length === 0 && recent_changes.length === 0 && !snapshot && (
                <div className="fd-empty">
                  <Icon name="check_circle" className="fd-empty-icon" />
                  <p>All clear. No signals right now.</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right column */}
        <div className="fd-side">
          {/* AI Prediction / velocity card */}
          <div className="fd-velocity-card">
            <h3 className="fd-card-label">Task Completion</h3>
            <div className="fd-velocity-main">
              <p className="fd-velocity-pct">
                {stats.total_tasks > 0 ? Math.round((stats.tasks_done / stats.total_tasks) * 100) : 0}%
              </p>
              <span className="fd-velocity-badge">
                {stats.tasks_done || 0}/{stats.total_tasks || 0} done
              </span>
            </div>
            <p className="fd-velocity-desc">
              {stats.active_threads || 0} active threads, {stats.blocked_threads || 0} blocked
            </p>
            <div className="fd-velocity-bar">
              <div className="fd-velocity-fill" style={{ width: stats.total_tasks > 0 ? `${(stats.tasks_done / stats.total_tasks) * 100}%` : "0%" }} />
            </div>
          </div>

          {/* Your work / active threads */}
          {your_work.length > 0 && (
            <div className="fd-threads-card">
              <div className="fd-threads-header">
                <h3 className="fd-card-label">Your Active Threads</h3>
              </div>
              <div className="fd-threads-list">
                {your_work.map((w) => (
                  <div key={w.thread_id} className="fd-thread-row" onClick={() => focusOnThread(w.thread_id)}>
                    <div className="fd-thread-strip" />
                    <div>
                      <h5 className="fd-thread-name">{w.thread_title}</h5>
                      <p className="fd-thread-meta">
                        {w.total_tasks > 0 ? `${w.total_tasks - w.open_tasks}/${w.total_tasks} tasks` : "No tasks"}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Team pulse */}
          {team_pulse.length > 0 && (
            <div className="fd-team-card">
              <h3 className="fd-card-label">Team Activity</h3>
              <div className="fd-team-list">
                {team_pulse.map((m) => (
                  <div key={m.email} className="fd-team-row">
                    <div className="fd-team-avatar">{(m.display_name || m.email)[0]?.toUpperCase()}</div>
                    <div className="fd-team-info">
                      <span className="fd-team-name">{m.display_name || m.email.split("@")[0]}</span>
                      <span className="fd-team-time">{timeAgo(m.last_activity)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Toast */}
      {toast && <div className="fd-toast">{toast}</div>}
    </div>
  );
}
