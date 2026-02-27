import { useState, useEffect } from "react";
import { api } from "../api";
import ReactMarkdown from "react-markdown";
import { SkeletonStats } from "./ui/Skeleton";
import EmptyState from "./ui/EmptyState";

const PROJECT_COLORS = [
  { bg: "rgba(99,102,241,0.15)",  color: "#818cf8" },
  { bg: "rgba(52,211,153,0.15)",  color: "#34d399" },
  { bg: "rgba(251,146,60,0.15)",  color: "#fb923c" },
  { bg: "rgba(250,204,21,0.13)",  color: "#facc15" },
  { bg: "rgba(236,72,153,0.13)",  color: "#f472b6" },
  { bg: "rgba(56,189,248,0.13)",  color: "#38bdf8" },
];

export default function Dashboard({ user, projects, onSelectProject, onCreateProject }) {
  const [stats, setStats]               = useState(null);
  const [aiSummary, setAiSummary]       = useState("");
  const [aiLoading, setAiLoading]       = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [showNewProject, setShowNewProject] = useState(false);
  const lastChat = JSON.parse(localStorage.getItem("last_chat") || "null");

  useEffect(() => {
    api.getDashboardStats().then(setStats).catch(console.error);
  }, []);

  const greeting = () => {
    const h = new Date().getHours();
    if (h < 12) return "Good morning";
    if (h < 17) return "Good afternoon";
    return "Good evening";
  };

  const today = new Date().toLocaleDateString("en-US", {
    weekday: "long", month: "long", day: "numeric",
  });

  const userName = user?.full_name?.split(" ")[0] || user?.email?.split("@")[0] || "";

  const handleAiSummary = async () => {
    if (aiLoading || !projects.length) return;
    setAiLoading(true);
    setAiSummary("");
    try {
      const res = await api.askProject(
        projects[0].id,
        "Give a brief overview of what's happening across the project. Highlight any recent activity, open tasks, or key decisions."
      );
      setAiSummary(res.answer);
    } catch {
      setAiSummary("Could not load AI summary.");
    }
    setAiLoading(false);
  };

  const handleCreateProject = () => {
    if (!newProjectName.trim()) return;
    onCreateProject(newProjectName.trim());
    setNewProjectName("");
    setShowNewProject(false);
  };

  const hasProjects = projects.length > 0;

  return (
    <div className="db-page">

      {/* ── Header ── */}
      <div className="db-header">
        <div>
          <h1 className="db-greeting">{greeting()}{userName ? `, ${userName}` : ""} 👋</h1>
          <p className="db-date">{today}</p>
        </div>
        <button className="db-new-project-btn" onClick={() => setShowNewProject(v => !v)}>
          + New Project
        </button>
      </div>

      {/* ── New project inline input ── */}
      {showNewProject && (
        <div className="db-new-project-row">
          <input
            className="db-new-project-input"
            type="text"
            placeholder="e.g. Product Launch Q3, Client Research, Sprint 12…"
            value={newProjectName}
            onChange={e => setNewProjectName(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter") handleCreateProject();
              if (e.key === "Escape") setShowNewProject(false);
            }}
            autoFocus
          />
          <button className="db-new-project-confirm" onClick={handleCreateProject} disabled={!newProjectName.trim()}>
            Create
          </button>
          <button className="db-new-project-cancel" onClick={() => setShowNewProject(false)}>
            Cancel
          </button>
        </div>
      )}

      {/* ── Stats ── */}
      {!stats ? (
        <SkeletonStats count={4} />
      ) : (
        <div className="db-stats">
          <div className="db-stat">
            <span className="db-stat-icon">📁</span>
            <span className="db-stat-value">{stats.total_projects}</span>
            <span className="db-stat-label">Projects</span>
          </div>
          <div className="db-stat">
            <span className="db-stat-icon">🗂️</span>
            <span className="db-stat-value">{stats.total_threads}</span>
            <span className="db-stat-label">Topics</span>
          </div>
          <div className="db-stat">
            <span className="db-stat-icon">💬</span>
            <span className="db-stat-value">{stats.total_messages}</span>
            <span className="db-stat-label">AI Messages</span>
          </div>
          <div className="db-stat">
            <span className="db-stat-icon">✅</span>
            <span className="db-stat-value">
              {stats.total_tasks > 0 ? `${stats.tasks_done}/${stats.total_tasks}` : "—"}
            </span>
            <span className="db-stat-label">Tasks Done</span>
          </div>
        </div>
      )}

      {/* ── Resume last chat ── */}
      {lastChat && (
        <button
          className="db-resume"
          onClick={() => {
            onSelectProject(lastChat.projectId, lastChat.projectName, lastChat.projectRole);
            setTimeout(() => {
              window.dispatchEvent(new CustomEvent("resume-chat", { detail: lastChat }));
            }, 100);
          }}
        >
          <span className="db-resume-icon">↩</span>
          <div className="db-resume-text">
            <span className="db-resume-label">Pick up where you left off</span>
            <span className="db-resume-name">
              {lastChat.channelName || "Last chat"} · {lastChat.projectName}
            </span>
          </div>
          <span className="db-resume-arrow">→</span>
        </button>
      )}

      {/* ── No projects yet ── */}
      {!hasProjects && (
        <div className="db-onboarding">
          <div className="db-onboarding-steps">
            <div className="db-onboard-step">
              <div className="db-onboard-num">1</div>
              <div>
                <div className="db-onboard-title">Create a project</div>
                <div className="db-onboard-desc">A project is a workspace for anything — a product, a client, a research effort.</div>
              </div>
            </div>
            <div className="db-onboard-connector" />
            <div className="db-onboard-step">
              <div className="db-onboard-num">2</div>
              <div>
                <div className="db-onboard-title">Add topics</div>
                <div className="db-onboard-desc">Break your project into focused topics. Each topic has its own AI chat and documents.</div>
              </div>
            </div>
            <div className="db-onboard-connector" />
            <div className="db-onboard-step">
              <div className="db-onboard-num">3</div>
              <div>
                <div className="db-onboard-title">Ask the AI anything</div>
                <div className="db-onboard-desc">Your AI reads everything across all topics and surfaces decisions, tasks, and key facts.</div>
              </div>
            </div>
          </div>
          <EmptyState
            icon={"🧠"}
            title="You have no projects yet"
            description="Create your first project to get started."
            actionLabel="Create your first project"
            action={() => setShowNewProject(true)}
          />
        </div>
      )}

      {/* ── Main content ── */}
      {hasProjects && (
        <div className="db-body">

          {/* Projects list */}
          <div className="db-projects">
            <div className="db-section-label">Your Projects</div>
            <div className="db-project-grid">
              {projects.map((p, i) => {
                const palette = PROJECT_COLORS[i % PROJECT_COLORS.length];
                return (
                  <div
                    key={p.id}
                    className="db-project-card"
                    onClick={() => onSelectProject(p.id, p.name, p.role)}
                  >
                    <div
                      className="db-project-avatar"
                      style={{ background: palette.bg, color: palette.color }}
                    >
                      {p.name[0]?.toUpperCase()}
                    </div>
                    <div className="db-project-info">
                      <div className="db-project-name">{p.name}</div>
                      <div className="db-project-role">{p.role}</div>
                    </div>
                    <span className="db-project-arrow">→</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right column */}
          <div className="db-sidebar-col">

            {/* What is this? explainer — shown until they have used AI */}
            {!aiSummary && (
              <div className="db-explainer">
                <div className="db-explainer-title">How Project Brain works</div>
                <ul className="db-explainer-list">
                  <li>
                    <span className="db-explainer-icon">🗂️</span>
                    <span><strong>Topics</strong> organise your project into focused areas — like sprints, research, or client briefs.</span>
                  </li>
                  <li>
                    <span className="db-explainer-icon">💬</span>
                    <span><strong>AI Chat</strong> in every topic remembers the full conversation so you never lose context.</span>
                  </li>
                  <li>
                    <span className="db-explainer-icon">🧠</span>
                    <span><strong>Ask AI anything</strong> across all your topics — it reads every message and document.</span>
                  </li>
                </ul>
              </div>
            )}

            {/* AI Overview panel */}
            <div className="db-ai-panel">
              <div className="db-ai-header">
                <div className="db-ai-title">
                  <span className="db-ai-dot" />
                  AI Overview
                </div>
                <button className="db-ai-btn" onClick={handleAiSummary} disabled={aiLoading}>
                  {aiLoading ? "Thinking…" : aiSummary ? "Refresh" : "Summarise"}
                </button>
              </div>
              {!aiSummary && !aiLoading && (
                <p className="db-ai-placeholder">
                  Get an instant AI summary of what&apos;s happening across your projects — recent activity, open tasks, and key decisions.
                </p>
              )}
              {aiLoading && (
                <div className="db-ai-loading">
                  <span className="db-ai-spinner" />
                  <span>Reading your project…</span>
                </div>
              )}
              {aiSummary && (
                <div className="db-ai-content">
                  <ReactMarkdown>{aiSummary}</ReactMarkdown>
                </div>
              )}
            </div>

          </div>
        </div>
      )}
    </div>
  );
}
