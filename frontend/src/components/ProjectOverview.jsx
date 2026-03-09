import { useState, useEffect, useMemo } from "react";
import ReactMarkdown from "react-markdown";
import { api } from "../api";
import useProjectStore from "../stores/projectStore";
import EmptyState from "./ui/EmptyState";
import { SkeletonText, SkeletonCard } from "./ui/Skeleton";

function timeAgo(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export default function ProjectOverview({ projectId, projectName, projectRole, onOpenChat }) {
  const [board, setBoard] = useState(null);
  const [insights, setInsights] = useState(null);
  const [activity, setActivity] = useState([]);
  const [loading, setLoading] = useState(true);

  const [question, setQuestion] = useState("");
  const [askAnswer, setAskAnswer] = useState(null);
  const [askLoading, setAskLoading] = useState(false);
  const [extracting, setExtracting] = useState(false);

  const [briefing, setBriefing] = useState(null);
  const [briefingLoading, setBriefingLoading] = useState(false);
  const [dailySummary, setDailySummary] = useState(null);
  const [dailySummaryLoading, setDailySummaryLoading] = useState(false);

  const openChat = useProjectStore((s) => s.openChat);
  const setScrollToMessageId = useProjectStore((s) => s.setScrollToMessageId);
  const setProjectTab = useProjectStore((s) => s.setProjectTab);

  useEffect(() => {
    if (!projectId) return;
    setLoading(true);
    Promise.all([
      api.getBoard(projectId).catch(() => null),
      api.getInsights(projectId).catch(() => null),
      api.getActivity(projectId).catch(() => []),
    ]).then(([boardData, insightsData, activityData]) => {
      setBoard(boardData);
      setInsights(insightsData);
      setActivity(activityData || []);
    }).finally(() => setLoading(false));
  }, [projectId]);

  const handleAsk = async (q) => {
    const text = q || question;
    if (!text.trim()) return;
    setAskLoading(true);
    setAskAnswer(null);
    try {
      const result = await api.askProject(projectId, text.trim());
      setAskAnswer(result);
    } catch {
      setAskAnswer({ answer: "Failed to get a response. Please try again.", citations: [] });
    }
    setAskLoading(false);
  };

  const handleCitationClick = async (messageId) => {
    try {
      const ctx = await api.getMessageContext(messageId);
      openChat(ctx.channel_id, ctx.thread_id);
      setScrollToMessageId(messageId);
    } catch {
      // fallback: can't resolve message
    }
  };

  const handleActivityClick = (item) => {
    openChat(item.channel_id, null);
    setScrollToMessageId(item.id);
  };

  const handleRefreshInsights = async () => {
    setExtracting(true);
    try {
      await api.extractInsights(projectId);
      const fresh = await api.getInsights(projectId);
      setInsights(fresh);
    } catch { /* ignore */ }
    setExtracting(false);
  };

  const handleGenerateBriefing = async () => {
    setBriefingLoading(true);
    try {
      const result = await api.getBriefing(projectId);
      setBriefing(result);
    } catch {
      setBriefing({ raw_markdown: "Failed to generate briefing. Please try again.", sections: [] });
    }
    setBriefingLoading(false);
  };

  const handleDailySummary = async () => {
    setDailySummaryLoading(true);
    try {
      const result = await api.getDailySummary(projectId);
      setDailySummary(result);
    } catch {
      setDailySummary({ summary_markdown: "Failed to generate summary. Please try again." });
    }
    setDailySummaryLoading(false);
  };

  // Compute stats from board data
  const stats = board ? (() => {
    let threads = board.threads?.length || 0;
    let messages = 0;
    let openTasks = 0;
    let doneTasks = 0;
    let docs = 0;
    for (const t of board.threads || []) {
      for (const ch of t.chats || []) messages += ch.message_count || 0;
      for (const tk of t.tasks || []) tk.done ? doneTasks++ : openTasks++;
      docs += (t.documents || []).length;
    }
    return { threads, messages, openTasks, doneTasks, docs };
  })() : null;

  // Compute attention signals
  const attentionSignals = useMemo(() => {
    if (!board) return { silentThreads: [], overdueTasks: [], unansweredQuestions: [] };

    const now = new Date();

    // Silent threads: status=active but no messages at all
    const silentThreads = (board.threads || []).filter((t) => {
      if (t.status && t.status !== "active") return false;
      const allChats = t.chats || [];
      if (allChats.length === 0) return true;
      return allChats.every((ch) => (ch.message_count || 0) === 0);
    });

    // Overdue tasks
    const overdueTasks = [];
    for (const t of board.threads || []) {
      for (const task of t.tasks || []) {
        if (!task.done && task.due_date && new Date(task.due_date) < now) {
          overdueTasks.push({ ...task, threadTitle: t.title });
        }
      }
    }

    // Unanswered questions from insights
    const unansweredQuestions = insights?.open_questions || [];

    return { silentThreads, overdueTasks, unansweredQuestions };
  }, [board, insights]);

  if (loading) {
    return (
      <div className="overview">
        <div className="overview-snapshot">
          <SkeletonText lines={1} style={{ maxWidth: 300, height: 28 }} />
          <div className="overview-stats" style={{ marginTop: 20 }}>
            {[1, 2, 3, 4].map((i) => <SkeletonCard key={i} style={{ width: 140, height: 70 }} />)}
          </div>
        </div>
        <div className="overview-grid">
          <div className="overview-col-main">
            <SkeletonCard style={{ height: 200 }} />
            <SkeletonCard style={{ height: 180 }} />
          </div>
          <div className="overview-col-side">
            <SkeletonCard style={{ height: 200 }} />
            <SkeletonCard style={{ height: 160 }} />
          </div>
        </div>
      </div>
    );
  }

  const suggestions = [
    { label: "What's happening?", q: "Give a brief overview of what's happening across the project. Summarize activity, progress, and any open questions." },
    { label: "Key decisions", q: "What key decisions have been made in this project?" },
    { label: "Open blockers", q: "Are there any blockers, unresolved questions, or issues that need attention?" },
    { label: "Project status", q: "What is the current status of this project? Summarize progress across all workstreams." },
  ];

  const hasAttention = attentionSignals.overdueTasks.length > 0 ||
    attentionSignals.silentThreads.length > 0 ||
    attentionSignals.unansweredQuestions.length > 0;

  return (
    <div className="overview">
      {/* SNAPSHOT */}
      <div className="overview-snapshot">
        <h1 className="overview-snapshot-title">{projectName}</h1>
        <p className="overview-snapshot-subtitle">
          Intelligence overview — everything happening across this project.
        </p>
        {stats && (
          <div className="overview-stats">
            <div className="overview-stat">
              <span className="overview-stat-value">{stats.threads}</span>
              <span className="overview-stat-label">Workstreams</span>
            </div>
            <div className="overview-stat">
              <span className="overview-stat-value">{stats.messages}</span>
              <span className="overview-stat-label">Messages</span>
            </div>
            <div className="overview-stat">
              <span className="overview-stat-value">{stats.openTasks}</span>
              <span className="overview-stat-label">Open Tasks</span>
            </div>
            <div className="overview-stat">
              <span className="overview-stat-value">{stats.doneTasks}</span>
              <span className="overview-stat-label">Completed</span>
            </div>
            <div className="overview-stat">
              <span className="overview-stat-value">{stats.docs}</span>
              <span className="overview-stat-label">Documents</span>
            </div>
          </div>
        )}
      </div>

      {/* GRID */}
      <div className="overview-grid">
        {/* MAIN COLUMN */}
        <div className="overview-col-main">
          {/* AI BRIEFING */}
          <div className="overview-section" style={{ animationDelay: "0s" }}>
            <div className="overview-section-header">
              <span className="overview-section-title">AI Briefing</span>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  className="overview-refresh-btn"
                  onClick={handleDailySummary}
                  disabled={dailySummaryLoading}
                >
                  {dailySummaryLoading ? "Generating..." : "Daily Summary"}
                </button>
                <button
                  className="overview-refresh-btn"
                  onClick={handleGenerateBriefing}
                  disabled={briefingLoading}
                >
                  {briefingLoading ? "Generating..." : "Generate Briefing"}
                </button>
              </div>
            </div>
            <div className="overview-section-body">
              {briefingLoading && <SkeletonText lines={6} />}
              {briefing && !briefingLoading && (
                <div className="overview-briefing-content">
                  <ReactMarkdown>{briefing.raw_markdown}</ReactMarkdown>
                </div>
              )}
              {dailySummary && !dailySummaryLoading && !briefing && (
                <div className="overview-briefing-content">
                  <ReactMarkdown>{dailySummary.summary_markdown}</ReactMarkdown>
                </div>
              )}
              {!briefing && !dailySummary && !briefingLoading && !dailySummaryLoading && (
                <EmptyState
                  icon="📊"
                  title="No briefing generated yet"
                  description="Click 'Generate Briefing' for an AI-powered overview, or 'Daily Summary' for a standup-style report."
                />
              )}
            </div>
          </div>

          {/* DAILY SUMMARY - shown alongside briefing if both exist */}
          {dailySummary && briefing && !dailySummaryLoading && (
            <div className="overview-section" style={{ animationDelay: "0.02s" }}>
              <div className="overview-section-header">
                <span className="overview-section-title">Daily Summary</span>
              </div>
              <div className="overview-section-body">
                <div className="overview-briefing-content">
                  <ReactMarkdown>{dailySummary.summary_markdown}</ReactMarkdown>
                </div>
              </div>
            </div>
          )}

          {/* WORKSTREAMS */}
          <div className="overview-section" style={{ animationDelay: "0.05s" }}>
            <div className="overview-section-header">
              <span className="overview-section-title">Active Workstreams</span>
            </div>
            <div className="overview-section-body">
              {(!board?.threads || board.threads.length === 0) ? (
                <EmptyState
                  icon="📋"
                  title="No workstreams yet"
                  description="Create a thread from the Board tab to get started."
                />
              ) : (
                board.threads.map((t) => {
                  const itemCount = (t.chats?.length || 0) + (t.documents?.length || 0) +
                    (t.sticky_notes?.length || 0) + (t.tasks?.length || 0);
                  const totalMsgs = (t.chats || []).reduce((sum, ch) => sum + (ch.message_count || 0), 0);
                  const firstChat = t.chats?.find((c) => c.type === "ai_chat");
                  return (
                    <div
                      key={t.id}
                      className="workstream-item"
                      onClick={() => {
                        if (firstChat) {
                          onOpenChat(firstChat.id, t.id, firstChat.name);
                        } else {
                          setProjectTab("board");
                        }
                      }}
                    >
                      <div className="workstream-info">
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span className="workstream-title">{t.title}</span>
                          {t.status && t.status !== "active" && (
                            <span className={`overview-status-badge overview-status-${t.status}`}>
                              {t.status}
                            </span>
                          )}
                        </div>
                        <span className="workstream-detail">
                          {itemCount} items · {totalMsgs} messages
                          {t.owner_email && ` · ${t.owner_email.split("@")[0]}`}
                        </span>
                      </div>
                      <div className="workstream-meta">
                        {(t.tasks || []).filter((tk) => !tk.done).length > 0 && (
                          <span className="workstream-count">
                            {(t.tasks || []).filter((tk) => !tk.done).length} open
                          </span>
                        )}
                        <span className="workstream-arrow">→</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* RECENT ACTIVITY */}
          <div className="overview-section" style={{ animationDelay: "0.1s" }}>
            <div className="overview-section-header">
              <span className="overview-section-title">Recent Activity</span>
            </div>
            <div className="overview-section-body">
              {activity.length === 0 ? (
                <EmptyState
                  icon="📡"
                  title="No recent activity"
                  description="Start a conversation to see updates here."
                />
              ) : (
                activity.slice(0, 10).map((item) => (
                  <div
                    key={item.id}
                    className="overview-activity-item"
                    onClick={() => handleActivityClick(item)}
                  >
                    <span className={`overview-activity-dot ${item.role === "assistant" ? "activity-ai" : ""}`} />
                    <div className="overview-activity-body">
                      <div className="overview-activity-meta">
                        {item.thread_title} › {item.channel_name} · {timeAgo(item.created_at)}
                      </div>
                      <div className="overview-activity-content">{item.content}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* SIDE COLUMN */}
        <div className="overview-col-side">
          {/* ATTENTION SIGNALS */}
          <div className="overview-section" style={{ animationDelay: "0.05s" }}>
            <div className="overview-section-header">
              <span className="overview-section-title">Attention Signals</span>
            </div>
            <div className="overview-section-body">
              {!hasAttention ? (
                <EmptyState
                  icon="✓"
                  title="All clear"
                  description="No attention signals at this time."
                />
              ) : (
                <>
                  {attentionSignals.overdueTasks.length > 0 && (
                    <div className="overview-insight-group">
                      <div className="overview-insight-label overview-label-warn">Overdue Tasks</div>
                      {attentionSignals.overdueTasks.map((task) => (
                        <div key={task.id} className="overview-insight-item overview-insight-warn">
                          <span className="overview-insight-content">
                            {task.title} — in {task.threadTitle}, due {task.due_date}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {attentionSignals.silentThreads.length > 0 && (
                    <div className="overview-insight-group">
                      <div className="overview-insight-label">Silent Workstreams</div>
                      {attentionSignals.silentThreads.map((t) => (
                        <div key={t.id} className="overview-insight-item">
                          <span className="overview-insight-content">{t.title} — no recent activity</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {attentionSignals.unansweredQuestions.length > 0 && (
                    <div className="overview-insight-group">
                      <div className="overview-insight-label">Unanswered Questions</div>
                      {attentionSignals.unansweredQuestions.slice(0, 5).map((q) => (
                        <div key={q.id} className="overview-insight-item">
                          <span className="overview-insight-content">{q.content}</span>
                          {q.source_message_id && (
                            <button
                              className="overview-citation-link"
                              onClick={() => handleCitationClick(q.source_message_id)}
                            >
                              [{q.source_message_id}]
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* THREAD OWNERSHIP */}
          <div className="overview-section" style={{ animationDelay: "0.08s" }}>
            <div className="overview-section-header">
              <span className="overview-section-title">Thread Ownership</span>
            </div>
            <div className="overview-section-body">
              {(!board?.threads || board.threads.length === 0) ? (
                <EmptyState icon="👥" title="No threads yet" description="Create threads from the board." />
              ) : (
                board.threads.map((t) => (
                  <div key={t.id} className="workstream-item" onClick={() => setProjectTab("board")}>
                    <div className="workstream-info">
                      <span className="workstream-title">{t.title}</span>
                      <span className="workstream-detail">
                        {t.owner_email ? t.owner_email.split("@")[0] : "Unassigned"}
                      </span>
                    </div>
                    <span className={`overview-status-badge overview-status-${t.status || "active"}`}>
                      {t.status || "active"}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* INTELLIGENCE */}
          <div className="overview-section" style={{ animationDelay: "0.1s" }}>
            <div className="overview-section-header">
              <span className="overview-section-title">Intelligence</span>
              <button
                className="overview-refresh-btn"
                onClick={handleRefreshInsights}
                disabled={extracting}
              >
                {extracting ? "Scanning..." : "Refresh"}
              </button>
            </div>
            <div className="overview-section-body">
              {!insights || (
                !insights.decisions?.length &&
                !insights.open_questions?.length &&
                !insights.contradictions?.length &&
                !insights.key_facts?.length
              ) ? (
                <EmptyState
                  icon="🧠"
                  title="No insights yet"
                  description="Add messages to your project, then click Refresh to extract insights."
                />
              ) : (
                <>
                  {insights.decisions?.length > 0 && (
                    <div className="overview-insight-group">
                      <div className="overview-insight-label">Decisions</div>
                      {insights.decisions.map((d) => (
                        <div key={d.id} className="overview-insight-item">
                          <span className="overview-insight-content">{d.content}</span>
                          {d.source_message_id && (
                            <button
                              className="overview-citation-link"
                              onClick={() => handleCitationClick(d.source_message_id)}
                            >
                              [{d.source_message_id}]
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {insights.open_questions?.length > 0 && (
                    <div className="overview-insight-group">
                      <div className="overview-insight-label">Open Questions</div>
                      {insights.open_questions.map((q) => (
                        <div key={q.id} className="overview-insight-item">
                          <span className="overview-insight-content">{q.content}</span>
                          {q.source_message_id && (
                            <button
                              className="overview-citation-link"
                              onClick={() => handleCitationClick(q.source_message_id)}
                            >
                              [{q.source_message_id}]
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {insights.contradictions?.length > 0 && (
                    <div className="overview-insight-group">
                      <div className="overview-insight-label overview-label-warn">Contradictions</div>
                      {insights.contradictions.map((c) => (
                        <div key={c.id} className="overview-insight-item overview-insight-warn">
                          <span className="overview-insight-content">{c.content}</span>
                          {c.source_message_id && (
                            <button
                              className="overview-citation-link"
                              onClick={() => handleCitationClick(c.source_message_id)}
                            >
                              [{c.source_message_id}]
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {insights.key_facts?.length > 0 && (
                    <div className="overview-insight-group">
                      <div className="overview-insight-label">Key Facts</div>
                      {insights.key_facts.slice(0, 5).map((f) => (
                        <div key={f.id} className="overview-insight-item">
                          <span className="overview-insight-content">{f.content}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* ASK THE PROJECT */}
          <div className="overview-section" style={{ animationDelay: "0.15s" }}>
            <div className="overview-section-header">
              <span className="overview-section-title">Ask the Project</span>
            </div>
            <div className="overview-section-body">
              <form
                className="overview-ask-input"
                onSubmit={(e) => { e.preventDefault(); handleAsk(); }}
              >
                <input
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Ask anything about this project..."
                  maxLength={2000}
                  disabled={askLoading}
                />
                <button type="submit" disabled={askLoading || !question.trim()}>
                  {askLoading ? "..." : "Ask"}
                </button>
              </form>

              <div className="overview-ask-suggestions">
                {suggestions.map((s) => (
                  <button
                    key={s.label}
                    className="overview-suggest-btn"
                    onClick={() => { setQuestion(s.q); handleAsk(s.q); }}
                    disabled={askLoading}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              {askLoading && (
                <div className="overview-ask-answer">
                  <SkeletonText lines={3} />
                </div>
              )}

              {askAnswer && !askLoading && (
                <div className="overview-ask-answer">
                  <ReactMarkdown>{askAnswer.answer}</ReactMarkdown>
                  {askAnswer.citations?.length > 0 && (
                    <div className="overview-ask-citations">
                      <span className="overview-citation-label">Sources:</span>
                      {askAnswer.citations.map((id, i) => (
                        <button
                          key={id}
                          className="overview-citation-link"
                          onClick={() => handleCitationClick(id)}
                          title={`Go to message #${id}`}
                        >
                          [{i + 1}]
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
