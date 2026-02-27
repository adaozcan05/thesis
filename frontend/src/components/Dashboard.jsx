import { useState, useEffect } from "react";
import { api } from "../api";
import ReactMarkdown from "react-markdown";
import { SkeletonStats } from "./ui/Skeleton";
import EmptyState from "./ui/EmptyState";

export default function Dashboard({ user, projects, onSelectProject, onCreateProject }) {
  const [stats, setStats] = useState(null);
  const [aiSummary, setAiSummary] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const lastChat = JSON.parse(localStorage.getItem("last_chat") || "null");

  useEffect(() => {
    api.getDashboardStats().then(setStats).catch(console.error);
  }, []);

  const greeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 17) return "Good afternoon";
    return "Good evening";
  };

  const userName = user?.email?.split("@")[0] || "";

  const handleAiSummary = async () => {
    if (aiLoading || !projects.length) return;
    setAiLoading(true);
    setAiSummary("");
    try {
      const res = await api.askProject(projects[0].id, "Give a brief overview of what's happening across the project. Highlight any recent activity, open tasks, or key decisions.");
      setAiSummary(res.answer);
    } catch (err) {
      setAiSummary("Could not load AI summary.");
    }
    setAiLoading(false);
  };

  return (
    <div className="dashboard">
      <div className="dashboard-hero">
        <h1>{greeting()}{userName ? `, ${userName}` : ""}</h1>
        <p className="dashboard-subtitle">What would you like to work on today?</p>
      </div>

      {!stats ? (
        <SkeletonStats count={4} />
      ) : (
        <div className="dashboard-stats">
          <div className="stat-card">
            <span className="stat-value">{stats.total_projects}</span>
            <span className="stat-label">Projects</span>
          </div>
          <div className="stat-card">
            <span className="stat-value">{stats.total_threads}</span>
            <span className="stat-label">Threads</span>
          </div>
          <div className="stat-card">
            <span className="stat-value">{stats.total_messages}</span>
            <span className="stat-label">Messages</span>
          </div>
          <div className="stat-card">
            <span className="stat-value">{stats.total_tasks > 0 ? `${stats.tasks_done}/${stats.total_tasks}` : "0"}</span>
            <span className="stat-label">Tasks Done</span>
          </div>
        </div>
      )}

      {lastChat && (
        <div className="dashboard-resume">
          <button
            className="resume-btn"
            onClick={() => {
              onSelectProject(lastChat.projectId, lastChat.projectName, lastChat.projectRole);
              setTimeout(() => {
                window.dispatchEvent(new CustomEvent("resume-chat", { detail: lastChat }));
              }, 100);
            }}
          >
            <span className="resume-icon">&#8634;</span>
            <span>Resume: {lastChat.channelName || "Last chat"}</span>
          </button>
        </div>
      )}

      {projects.length > 0 && (
        <div className="dashboard-ai-widget">
          <div className="ai-widget-header">
            <span className="ai-widget-title">AI Overview</span>
            <button className="ai-widget-btn" onClick={handleAiSummary} disabled={aiLoading}>
              {aiLoading ? "Thinking..." : aiSummary ? "Refresh" : "Get Summary"}
            </button>
          </div>
          {aiSummary && (
            <div className="ai-widget-content">
              <ReactMarkdown>{aiSummary}</ReactMarkdown>
            </div>
          )}
        </div>
      )}

      <div className="dashboard-section">
        <h2>Your Projects</h2>
        <div className="project-grid">
          {projects.map((p) => (
            <div
              key={p.id}
              className="project-card"
              onClick={() => onSelectProject(p.id, p.name, p.role)}
            >
              <div className="project-card-icon">{p.name[0]?.toUpperCase()}</div>
              <div className="project-card-info">
                <h3>{p.name}</h3>
                <span className="project-card-role">{p.role}</span>
              </div>
            </div>
          ))}
          <div
            className="project-card project-card-new"
            onClick={() => {
              const name = prompt("New project name:");
              if (name?.trim()) onCreateProject(name.trim());
            }}
          >
            <div className="project-card-icon project-card-plus">+</div>
            <div className="project-card-info">
              <h3>New Project</h3>
              <span className="project-card-role">Create a workspace</span>
            </div>
          </div>
        </div>
      </div>

      {projects.length === 0 && (
        <EmptyState
          icon={"\u{1F9E0}"}
          title="Welcome to Project Brain"
          description="Create your first project to get started with AI-powered collaboration."
          actionLabel="Create Project"
          action={() => {
            const name = prompt("New project name:");
            if (name?.trim()) onCreateProject(name.trim());
          }}
        />
      )}
    </div>
  );
}
