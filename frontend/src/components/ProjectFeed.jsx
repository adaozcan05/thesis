import { useState, useEffect, useCallback, useRef } from "react";
import { api } from "../api";
import useProjectStore from "../stores/projectStore";

const DISMISS_KEY = "feed_dismissed";

function getDismissed() {
  try {
    const raw = JSON.parse(localStorage.getItem(DISMISS_KEY) || "{}");
    const now = Date.now();
    const cleaned = {};
    for (const [k, v] of Object.entries(raw)) {
      if (v.expires > now) cleaned[k] = v;
    }
    if (Object.keys(cleaned).length !== Object.keys(raw).length) {
      localStorage.setItem(DISMISS_KEY, JSON.stringify(cleaned));
    }
    return cleaned;
  } catch { return {}; }
}

function dismissSignal(key, mode = "dismiss") {
  const dismissed = getDismissed();
  const duration = mode === "snooze" ? 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
  dismissed[key] = { expires: Date.now() + duration, mode };
  localStorage.setItem(DISMISS_KEY, JSON.stringify(dismissed));
}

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

/* Signal type config */
const SIGNAL_TYPE_CONFIG = {
  blocked_thread: {
    label: "Blocked",
    icon: "!!",
    cta: "Unblock All",
    ctaAction: "unblock_all",
    className: "feed-group-blocked",
  },
  unassigned_thread: {
    label: "Unassigned",
    icon: "?",
    cta: "Assign Owners",
    ctaAction: "expand",
    className: "feed-group-unassigned",
  },
  overdue_task: {
    label: "Overdue",
    icon: "!!",
    cta: "View Tasks",
    ctaAction: "open_first",
    className: "feed-group-overdue",
  },
  open_question: {
    label: "Open Questions",
    icon: "?",
    cta: "Review",
    ctaAction: "open_first",
    className: "feed-group-questions",
  },
  stale_thread: {
    label: "Stale",
    icon: "~",
    cta: "Review",
    ctaAction: "open_first",
    className: "feed-group-drift",
  },
  no_next_step: {
    label: "No Next Step",
    icon: "~",
    cta: "Review",
    ctaAction: "open_first",
    className: "feed-group-drift",
  },
  no_tasks: {
    label: "No Tasks",
    icon: "~",
    cta: "Review",
    ctaAction: "open_first",
    className: "feed-group-drift",
  },
};

/* Group ALL signals by type */
function groupSignalsByType(signals) {
  const groups = {};
  for (const s of signals) {
    if (!groups[s.type]) groups[s.type] = [];
    groups[s.type].push(s);
  }

  // Merge drift signals into one "Incomplete Structure" group
  const driftTypes = ["stale_thread", "no_next_step", "no_tasks"];
  const driftSignals = driftTypes.flatMap((t) => groups[t] || []);
  for (const dt of driftTypes) delete groups[dt];

  const order = ["blocked_thread", "unassigned_thread", "overdue_task", "open_question"];
  const result = order
    .filter((type) => groups[type]?.length > 0)
    .map((type) => ({
      type,
      config: SIGNAL_TYPE_CONFIG[type],
      signals: groups[type],
    }));

  if (driftSignals.length > 0) {
    result.push({
      type: "incomplete_structure",
      config: {
        label: "Incomplete Structure",
        icon: "~",
        cta: "Review",
        ctaAction: "expand",
        className: "feed-group-drift",
      },
      signals: driftSignals,
    });
  }

  return result;
}

/* ── Assign Dropdown (inline member picker) ── */
function AssignDropdown({ threadId, members, onAssigned }) {
  const [open, setOpen] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const handleAssign = async (userId, name) => {
    setAssigning(true);
    try {
      await api.updateThread(threadId, { owner_id: userId });
      setOpen(false);
      onAssigned(name);
    } catch (err) {
      console.error("Assign error:", err);
    } finally {
      setAssigning(false);
    }
  };

  return (
    <div className="feed-assign-wrap" ref={ref}>
      <button
        className="feed-signal-item-action feed-signal-item-action-assign"
        onClick={(e) => { e.stopPropagation(); setOpen(!open); }}
        disabled={assigning}
      >
        {assigning ? "..." : "Assign"}
      </button>
      {open && (
        <div className="feed-assign-menu" onClick={(e) => e.stopPropagation()}>
          {members.map((m) => (
            <button
              key={m.user_id}
              className="feed-assign-option"
              onClick={() => handleAssign(m.user_id, m.display_name || m.email.split("@")[0])}
            >
              {m.display_name || m.email.split("@")[0]}
            </button>
          ))}
          {members.length === 0 && (
            <div className="feed-assign-empty">No members</div>
          )}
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
  const [dismissed, setDismissed] = useState(getDismissed);
  const [expandedGroups, setExpandedGroups] = useState({});
  const [toast, setToast] = useState(null);
  const seenRef = useRef(false);
  const toastTimer = useRef(null);

  // Section refs for scroll targeting
  const attentionRef = useRef(null);

  const loadFeed = useCallback(async () => {
    try {
      const data = await api.getFeed(projectId);
      setFeed(data);
    } catch (err) {
      console.error("Feed load error:", err);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    seenRef.current = false;
    setLoading(true);
    setFeed(null);
    setSnapshot(null);
    setDismissed(getDismissed());
    loadFeed();
    api.getLatestProjectSnapshot(projectId).then(s => {
      if (s) setSnapshot(s);
    }).catch(() => {});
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
    } catch (err) {
      console.error("Snapshot error:", err);
    } finally {
      setSnapshotLoading(false);
    }
  };

  const showToast = (message) => {
    clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  };

  const handleDismissGroup = (groupType, mode) => {
    const key = `group:${groupType}`;
    const label = SIGNAL_TYPE_CONFIG[groupType]?.label || groupType;
    dismissSignal(key, mode);
    setDismissed(getDismissed());
    const duration = mode === "snooze" ? "24 hours" : "7 days";
    showToast(`${label} muted for ${duration}.`);
  };

  // ── Action handlers ──

  const handleUnblock = async (signal) => {
    if (!signal.thread_id) return;
    try {
      await api.updateThread(signal.thread_id, { status: "active" });
      showToast("Thread unblocked.");
      loadFeed();
    } catch (err) {
      console.error("Unblock error:", err);
    }
  };

  const handleUnblockAll = async (signals) => {
    const blocked = signals.filter((s) => s.thread_id);
    try {
      await Promise.all(
        blocked.map((s) => api.updateThread(s.thread_id, { status: "active" }))
      );
      showToast(`${blocked.length} thread${blocked.length > 1 ? "s" : ""} unblocked.`);
      loadFeed();
    } catch (err) {
      console.error("Unblock all error:", err);
    }
  };

  const handleGroupCTA = (group) => {
    const action = group.config.ctaAction;

    if (action === "unblock_all") {
      handleUnblockAll(group.signals);
    } else if (action === "expand") {
      // Force expand the group
      setExpandedGroups((prev) => ({ ...prev, [group.type]: true }));
    } else if (action === "open_first") {
      const firstThread = group.signals.find((s) => s.thread_id);
      if (firstThread) {
        const tab = group.type === "overdue_task" ? "tasks" : group.type === "open_question" ? "chat" : "chat";
        focusOnThread(firstThread.thread_id, tab);
      }
    }
  };

  const toggleGroup = (type) => {
    setExpandedGroups((prev) => ({ ...prev, [type]: !prev[type] }));
  };

  const scrollToAttention = () => {
    attentionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (loading) {
    return (
      <div className="feed-page">
        <div className="feed-loading">Loading feed...</div>
      </div>
    );
  }

  const {
    stats = {},
    needs_attention = [],
    your_work = [],
    recent_changes = [],
    team_pulse = [],
  } = feed || {};

  // Filter dismissed groups
  const signalGroups = groupSignalsByType(needs_attention).filter(
    (g) => !dismissed[`group:${g.type}`]
  );

  // Render per-item action based on signal type
  const renderItemAction = (signal, groupType) => {
    if (groupType === "blocked_thread") {
      return (
        <button
          className="feed-signal-item-action feed-signal-item-action-unblock"
          onClick={(e) => { e.stopPropagation(); handleUnblock(signal); }}
        >
          Unblock
        </button>
      );
    }
    if (groupType === "unassigned_thread" && signal.thread_id) {
      return (
        <AssignDropdown
          threadId={signal.thread_id}
          members={team_pulse}
          onAssigned={(name) => {
            showToast(`Assigned to ${name}.`);
            loadFeed();
          }}
        />
      );
    }
    // All other types: "Open" link to navigate to thread
    if (signal.thread_id) {
      return (
        <button
          className="feed-signal-item-action"
          onClick={(e) => {
            e.stopPropagation();
            const tab = groupType === "overdue_task" ? "tasks" : groupType === "open_question" ? "chat" : "chat";
            focusOnThread(signal.thread_id, tab);
          }}
        >
          Focus
        </button>
      );
    }
    return null;
  };

  return (
    <div className="feed-page">

      {/* Hero Stats */}
      <div className="feed-hero">
        <div className="feed-hero-stats">
          <button className="feed-hero-stat" onClick={scrollToAttention}>
            <span className="feed-hero-stat-value">{stats.active_threads || 0}</span>
            <span className="feed-hero-stat-label">Active</span>
          </button>
          <button
            className="feed-hero-stat feed-hero-stat-danger"
            onClick={scrollToAttention}
          >
            <span className="feed-hero-stat-value">{stats.blocked_threads || 0}</span>
            <span className="feed-hero-stat-label">Blocked</span>
          </button>
          <button className="feed-hero-stat" onClick={scrollToAttention}>
            <span className="feed-hero-stat-value">{stats.open_questions || 0}</span>
            <span className="feed-hero-stat-label">Questions</span>
          </button>
          <button className="feed-hero-stat">
            <span className="feed-hero-stat-value">
              {stats.total_tasks > 0 ? `${stats.tasks_done}/${stats.total_tasks}` : "0"}
            </span>
            <span className="feed-hero-stat-label">Tasks Done</span>
          </button>
        </div>
      </div>

      <div className="feed-grid">

        {/* Main Column */}
        <div className="feed-main">

          {/* Attention: Grouped by type */}
          {signalGroups.length > 0 && (
            <section className="feed-section" ref={attentionRef}>
              <h3 className="feed-section-title">Attention</h3>
              <div className="feed-signal-groups">
                {signalGroups.map((group) => {
                  const isExpanded = expandedGroups[group.type] === true;
                  return (
                    <div key={group.type} className={`feed-signal-group ${group.config.className}`}>
                      <div
                        className="feed-signal-group-header"
                        onClick={() => toggleGroup(group.type)}
                      >
                        <div className="feed-signal-group-left">
                          <span className="feed-signal-group-icon">{group.config.icon}</span>
                          <span className="feed-signal-group-label">
                            {group.config.label} ({group.signals.length})
                          </span>
                        </div>
                        <div className="feed-signal-group-actions" onClick={(e) => e.stopPropagation()}>
                          <button
                            className="feed-signal-cta"
                            onClick={() => handleGroupCTA(group)}
                          >
                            {group.config.cta}
                          </button>
                          <button
                            className="feed-signal-dismiss-btn"
                            onClick={() => handleDismissGroup(group.type, "dismiss")}
                            title="Dismiss for 7 days"
                          >
                            Dismiss
                          </button>
                        </div>
                        <span className="feed-signal-group-arrow">
                          {isExpanded ? "\u25B4" : "\u25BE"}
                        </span>
                      </div>

                      {isExpanded && (
                        <div className="feed-signal-group-items">
                          {group.signals.map((signal, i) => (
                            <div
                              key={i}
                              className="feed-signal-group-item"
                              onClick={() => signal.thread_id && focusOnThread(signal.thread_id)}
                              style={{ cursor: signal.thread_id ? "pointer" : "default" }}
                            >
                              <div className="feed-signal-group-item-info">
                                <span className="feed-signal-group-item-title">{signal.title}</span>
                                {signal.description && (
                                  <span className="feed-signal-group-item-desc">{signal.description}</span>
                                )}
                              </div>
                              {renderItemAction(signal, group.type)}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Your Work */}
          {your_work.length > 0 && (
            <section className="feed-section">
              <h3 className="feed-section-title">Your Work</h3>
              <div className="feed-your-work">
                {your_work.map((w) => (
                  <div
                    key={w.thread_id}
                    className="feed-work-card"
                    onClick={() => focusOnThread(w.thread_id)}
                    style={{ cursor: "pointer" }}
                  >
                    <div className="feed-work-header">
                      <span className="feed-work-title">{w.thread_title}</span>
                      <span className={`feed-status-badge feed-status-${w.status}`}>{w.status}</span>
                    </div>
                    {w.next_step && (
                      <div className="feed-work-next-step">
                        <span className="feed-work-next-label">Next:</span> {w.next_step}
                      </div>
                    )}
                    {w.blocker_reason && w.status === "blocked" && (
                      <div className="feed-work-blocker">
                        <span className="feed-work-blocker-label">Blocked:</span> {w.blocker_reason}
                      </div>
                    )}
                    <div className="feed-work-footer">
                      <div className="feed-work-tasks">
                        {w.total_tasks > 0 ? (
                          <>
                            <div className="feed-progress-bar">
                              <div
                                className="feed-progress-fill"
                                style={{ width: `${((w.total_tasks - w.open_tasks) / w.total_tasks) * 100}%` }}
                              />
                            </div>
                            <span className="feed-work-task-count">
                              {w.total_tasks - w.open_tasks}/{w.total_tasks} tasks
                            </span>
                          </>
                        ) : (
                          <span className="feed-work-task-count">No tasks</span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Changes */}
          {recent_changes.length > 0 && (
            <section className="feed-section">
              <h3 className="feed-section-title">Changes</h3>
              <div className="feed-changes">
                {recent_changes.map((c) => (
                  <div
                    key={c.thread_id}
                    className="feed-change-row"
                    onClick={() => focusOnThread(c.thread_id)}
                    style={{ cursor: "pointer" }}
                  >
                    <span className="feed-change-thread">{c.thread_title}</span>
                    <span className="feed-change-desc">{c.description}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Empty state */}
          {signalGroups.length === 0 && your_work.length === 0 && recent_changes.length === 0 && (
            <div className="feed-empty">
              <div className="feed-empty-icon">&#10003;</div>
              <div className="feed-empty-text">All clear. No signals right now.</div>
            </div>
          )}
        </div>

        {/* Side Column */}
        <div className="feed-side">

          {/* AI Snapshot */}
          <section className="feed-section feed-snapshot-section">
            <div className="feed-snapshot-header">
              <h3 className="feed-section-title">AI Snapshot</h3>
              <button
                className="feed-snapshot-btn"
                onClick={handleRefreshSnapshot}
                disabled={snapshotLoading}
              >
                {snapshotLoading ? "Generating..." : snapshot ? "Refresh" : "Generate"}
              </button>
            </div>

            {snapshot && snapshot.content && (
              <div className="feed-snapshot-body">
                {snapshot.content.current_focus?.length > 0 && (
                  <div className="feed-snapshot-block">
                    <div className="feed-snapshot-label">Current Focus</div>
                    <ul className="feed-snapshot-list">
                      {snapshot.content.current_focus.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {snapshot.content.risks?.length > 0 && (
                  <div className="feed-snapshot-block feed-snapshot-risks">
                    <div className="feed-snapshot-label">Risks</div>
                    <ul className="feed-snapshot-list">
                      {snapshot.content.risks.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {snapshot.content.next_actions?.length > 0 && (
                  <div className="feed-snapshot-block">
                    <div className="feed-snapshot-label">Recommended Actions</div>
                    <ol className="feed-snapshot-actions-list">
                      {snapshot.content.next_actions.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ol>
                  </div>
                )}
                {snapshot.content.decisions_made?.length > 0 && (
                  <div className="feed-snapshot-block">
                    <div className="feed-snapshot-label">Decisions</div>
                    <ul className="feed-snapshot-list">
                      {snapshot.content.decisions_made.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {snapshot.content.summary && !snapshot.content.current_focus && (
                  <p className="feed-snapshot-summary">{snapshot.content.summary}</p>
                )}
                <div className="feed-snapshot-timestamp">
                  Generated {new Date(snapshot.created_at).toLocaleString()}
                </div>
              </div>
            )}

            {!snapshot && !snapshotLoading && (
              <p className="feed-snapshot-placeholder">
                Generate an AI snapshot to see focus areas, risks, and recommended actions.
              </p>
            )}

            <div className="feed-trust-notice">
              AI summary only uses items you have access to.
            </div>
          </section>

          {/* Team Pulse */}
          {team_pulse.length > 0 && (
            <section className="feed-section">
              <h3 className="feed-section-title">Team Pulse</h3>
              <div className="feed-pulse">
                {team_pulse.map((m) => (
                  <div key={m.email} className="feed-pulse-row">
                    <div className="feed-pulse-info">
                      <span className="feed-pulse-name">
                        {m.display_name || m.email.split("@")[0]}
                      </span>
                      {m.active_thread && (
                        <span className="feed-pulse-thread">{m.active_thread}</span>
                      )}
                    </div>
                    <div className="feed-pulse-meta">
                      <span className={`feed-status-badge feed-status-${m.status}`}>
                        {m.status}
                      </span>
                      <span className="feed-pulse-time">{timeAgo(m.last_activity)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

        </div>
      </div>

      {/* Micro-toast */}
      {toast && (
        <div className="feed-toast">{toast}</div>
      )}
    </div>
  );
}
