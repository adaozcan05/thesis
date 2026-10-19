import { useState, useEffect } from "react";
import { api } from "../api";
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
  const [attention, setAttention] = useState(null);
  const [attentionLoading, setAttentionLoading] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [showNewProject, setShowNewProject] = useState(false);
  const lastChat = JSON.parse(localStorage.getItem("last_chat") || "null");

  useEffect(() => {
    if (projects.length === 0) return;
    setAttentionLoading(true);
    Promise.all(
      projects.map(p => api.getFeed(p.id).then(feed => ({ ...feed, projectId: p.id, projectName: p.name })).catch(() => null))
    ).then(feeds => {
      const merged = { blocked: [], waiting: [], recent: [] };
      for (const f of feeds) {
        if (!f) continue;
        for (const s of (f.needs_attention || [])) {
          if (s.type === "blocked_thread" || s.type === "overdue_task") {
            merged.blocked.push({ ...s, projectName: f.projectName, projectId: f.projectId });
          }
        }
        for (const w of (f.your_work || [])) {
          if (w.open_tasks > 0) {
            merged.waiting.push({ ...w, projectName: f.projectName, projectId: f.projectId });
          }
        }
        for (const c of (f.recent_changes || [])) {
          merged.recent.push({ ...c, projectName: f.projectName, projectId: f.projectId });
        }
      }
      setAttention(merged);
      setAttentionLoading(false);
    });
  }, [projects]);

  const greeting = () => {
    const h = new Date().getHours();
    if (h < 12) return "Good morning";
    if (h < 17) return "Good afternoon";
    return "Good evening";
  };

  const today = new Date().toLocaleDateString("en-US", {
    weekday: "long", month: "long", day: "numeric",
  });

  const userName = user?.display_name?.split(" ")[0] || user?.email?.split("@")[0] || "";

  const handleCreateProject = () => {
    if (!newProjectName.trim()) return;
    onCreateProject(newProjectName.trim());
    setNewProjectName("");
    setShowNewProject(false);
  };

  const hasProjects = projects.length > 0;
  const hasAttention = attention && (attention.blocked.length > 0 || attention.waiting.length > 0 || attention.recent.length > 0);

  return (
    <div className="db-page">

      {/* ── Header ── */}
      <div className="db-header">
        <div>
          <h1 className="db-greeting">{greeting()}{userName ? `, ${userName}` : ""}</h1>
          <p className="db-date">{today}</p>
        </div>
        <button className="db-new-project-btn" onClick={() => setShowNewProject(v => !v)}>
          + New fund
        </button>
      </div>

      {/* ── New project inline input ── */}
      {showNewProject && (
        <div className="db-new-project-row">
          <input
            className="db-new-project-input"
            type="text"
            placeholder="e.g. KCL Investment Society, Global Equities Team..."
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
          <span className="db-resume-icon">&larr;</span>
          <div className="db-resume-text">
            <span className="db-resume-label">Pick up where you left off</span>
            <span className="db-resume-name">
              {lastChat.channelName || "Last chat"} &middot; {lastChat.projectName}
            </span>
          </div>
          <span className="db-resume-arrow">&rarr;</span>
        </button>
      )}

      {/* ── No projects yet ── */}
      {!hasProjects && (
        <div className="db-onboarding">
          <div className="db-onboarding-steps">
            <div className="db-onboard-step">
              <div className="db-onboard-num">1</div>
              <div>
                <div className="db-onboard-title">Create a fund</div>
                <div className="db-onboard-desc">One workspace for your investment club or research team. Invite your analysts.</div>
              </div>
            </div>
            <div className="db-onboard-connector" />
            <div className="db-onboard-step">
              <div className="db-onboard-num">2</div>
              <div>
                <div className="db-onboard-title">Pitch stocks</div>
                <div className="db-onboard-desc">Each idea gets a ticker, a long or short view, and a place for the team's research.</div>
              </div>
            </div>
            <div className="db-onboard-connector" />
            <div className="db-onboard-step">
              <div className="db-onboard-num">3</div>
              <div>
                <div className="db-onboard-title">Let the AI pressure-test it</div>
                <div className="db-onboard-desc">The AI drafts the thesis, risks and catalysts from your research, ready for the vote.</div>
              </div>
            </div>
          </div>
          <EmptyState
            icon="&#x1F9E0;"
            title="You have no funds yet"
            description="Create a fund for your club or team to start pitching."
            actionLabel="Create your fund"
            action={() => setShowNewProject(true)}
          />
        </div>
      )}

      {/* ── Main content ── */}
      {hasProjects && (
        <div className="db-body">
          <div className="db-projects">

            {/* ── Needs Your Attention ── */}
            {hasAttention && (
              <div className="db-attention">
                <div className="db-section-label">Needs Your Attention</div>
                <div className="db-attention-cards">
                  {attention.blocked.slice(0, 3).map((s, i) => (
                    <div
                      key={`b-${i}`}
                      className="db-attention-card db-attention-blocked"
                      onClick={() => {
                        const p = projects.find(pr => pr.id === s.projectId);
                        if (p) onSelectProject(p.id, p.name, p.role);
                      }}
                    >
                      <div className="db-attention-card-type">
                        {s.type === "blocked_thread" ? "Blocked" : "Overdue"}
                      </div>
                      <div className="db-attention-card-title">{s.title}</div>
                      <div className="db-attention-card-project">{s.projectName}</div>
                    </div>
                  ))}
                  {attention.waiting.slice(0, 3).map((w, i) => (
                    <div
                      key={`w-${i}`}
                      className="db-attention-card db-attention-waiting"
                      onClick={() => {
                        const p = projects.find(pr => pr.id === w.projectId);
                        if (p) onSelectProject(p.id, p.name, p.role);
                      }}
                    >
                      <div className="db-attention-card-type">Your pitch</div>
                      <div className="db-attention-card-title">{w.thread_title}</div>
                      <div className="db-attention-card-project">
                        {w.open_tasks} open task{w.open_tasks !== 1 ? "s" : ""} &middot; {w.projectName}
                      </div>
                    </div>
                  ))}
                  {attention.recent.slice(0, 3).map((c, i) => (
                    <div
                      key={`r-${i}`}
                      className="db-attention-card db-attention-recent"
                      onClick={() => {
                        const p = projects.find(pr => pr.id === c.projectId);
                        if (p) onSelectProject(p.id, p.name, p.role);
                      }}
                    >
                      <div className="db-attention-card-type">New Activity</div>
                      <div className="db-attention-card-title">{c.thread_title}</div>
                      <div className="db-attention-card-project">{c.description} &middot; {c.projectName}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {attentionLoading && !attention && (
              <div className="db-attention-loading">Loading signals...</div>
            )}

            {/* ── Projects list ── */}
            <div className="db-section-label">Your funds</div>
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
                    <span className="db-project-arrow">&rarr;</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right column */}
          <div className="db-sidebar-col">
            <div className="db-explainer">
              <div className="db-explainer-title">How Project Brain works</div>
              <ul className="db-explainer-list">
                <li>
                  <span className="db-explainer-icon">&#x1F5C2;</span>
                  <span><strong>Pitches</strong> take each stock from idea to vote to portfolio.</span>
                </li>
                <li>
                  <span className="db-explainer-icon">&#x1F4AC;</span>
                  <span><strong>The AI analyst</strong> reads all your research and drafts the pitch memo.</span>
                </li>
                <li>
                  <span className="db-explainer-icon">&#x1F9E0;</span>
                  <span><strong>Feed</strong> shows what needs attention: stalled research, open tasks, votes due.</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
