import { useState, useEffect } from "react";
import { api } from "../api";
import { useToast } from "./Toast";
import useProjectStore from "../stores/projectStore";
import Icon from "./Icon";
import MiniCalendar from "./MiniCalendar";

export default function Sidebar({
  user, projects, projectId,
  onSelectProject, onHome, onLogout, onDeleteProject, onCreateProject,
  theme, onThemeToggle, collapsed, onToggleCollapse, onShowProfile, onShowAdmin,
}) {
  const { confirm } = useToast();
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [unreadMap, setUnreadMap] = useState({});
  const [searchQuery, setSearchQuery] = useState("");
  const projectTab = useProjectStore((s) => s.projectTab);
  const setProjectTab = useProjectStore((s) => s.setProjectTab);
  const view = useProjectStore((s) => s.view);

  useEffect(() => {
    const checkUnread = async () => {
      const seen = JSON.parse(localStorage.getItem("project_seen") || "{}");
      const map = {};
      for (const p of projects) {
        try {
          const activity = await api.getActivity(p.id);
          const latestId = activity.length > 0 ? activity[0].id : 0;
          const lastSeen = seen[p.id] || 0;
          if (latestId > lastSeen) map[p.id] = true;
        } catch { /* ignore */ }
      }
      setUnreadMap(map);
    };
    if (projects.length > 0) checkUnread();
  }, [projects]);

  useEffect(() => {
    if (projectId) {
      const markSeen = async () => {
        try {
          const activity = await api.getActivity(projectId);
          const latestId = activity.length > 0 ? activity[0].id : 0;
          const seen = JSON.parse(localStorage.getItem("project_seen") || "{}");
          seen[projectId] = latestId;
          localStorage.setItem("project_seen", JSON.stringify(seen));
          setUnreadMap((prev) => { const next = { ...prev }; delete next[projectId]; return next; });
        } catch { /* ignore */ }
      };
      markSeen();
    }
  }, [projectId]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onCreateProject(name.trim());
    setName("");
    setShowCreate(false);
  };

  const handleDelete = async (e, id) => {
    e.stopPropagation();
    if (!(await confirm("Delete this project and all its data?"))) return;
    onDeleteProject(id);
  };

  const filteredProjects = searchQuery
    ? projects.filter((p) => p.name.toLowerCase().includes(searchQuery.toLowerCase()))
    : projects;

  const currentProject = projects.find((p) => p.id === projectId);
  const inProject = view === "project" && projectId;

  if (collapsed) {
    return (
      <aside className="sb sb-collapsed">
        <div className="sb-header">
          <div className="sb-logo" onClick={onHome}>
            <div className="sb-logo-icon">
              <Icon name="psychology" />
            </div>
          </div>
          <button className="sb-toggle" onClick={onToggleCollapse}>
            <Icon name="chevron_right" />
          </button>
        </div>
        <nav className="sb-nav">
          <button className={`sb-nav-item ${!projectId && view === "dashboard" ? "active" : ""}`} onClick={onHome} title="Home">
            <Icon name="home" />
          </button>
          {inProject && (
            <>
              <button className={`sb-nav-item ${projectTab === "list" ? "active" : ""}`} onClick={() => setProjectTab("list")} title="Threads">
                <Icon name="chat_bubble" />
              </button>
              <button className={`sb-nav-item ${projectTab === "board" ? "active" : ""}`} onClick={() => setProjectTab("board")} title="Board">
                <Icon name="dashboard" />
              </button>
              <button className={`sb-nav-item ${projectTab === "feed" ? "active" : ""}`} onClick={() => setProjectTab("feed")} title="Feed">
                <Icon name="rss_feed" />
              </button>
              <button className={`sb-nav-item ${projectTab === "calendar" ? "active" : ""}`} onClick={() => setProjectTab("calendar")} title="Calendar">
                <Icon name="calendar_month" />
              </button>
            </>
          )}
        </nav>
        <div className="sb-projects">
          <button className="sb-add-btn" onClick={() => { onToggleCollapse(); setShowCreate(true); }} title="New project">
            <Icon name="add" />
          </button>
          {filteredProjects.map((p) => (
            <button
              key={p.id}
              className={`sb-project-dot ${p.id === projectId ? "active" : ""}`}
              onClick={() => onSelectProject(p.id, p.name, p.role)}
              title={p.name}
            >
              {p.name[0]?.toUpperCase()}
              {unreadMap[p.id] && <span className="sb-unread-dot" />}
            </button>
          ))}
        </div>
        <div className="sb-footer">
          <button className="sb-nav-item" onClick={onThemeToggle} title={theme === "dark" ? "Light mode" : "Dark mode"}>
            <Icon name={theme === "dark" ? "light_mode" : "dark_mode"} />
          </button>
        </div>
      </aside>
    );
  }

  return (
    <aside className="sb">
      {/* Header */}
      <div className="sb-header">
        <div className="sb-logo" onClick={onHome}>
          <div className="sb-logo-icon">
            <Icon name="psychology" />
          </div>
          <div className="sb-logo-text">
            <span className="sb-logo-title">Project Brain</span>
            <span className="sb-logo-sub">Intelligence Hub</span>
          </div>
        </div>
      </div>

      {/* Main nav */}
      <nav className="sb-nav">
        <button
          className={`sb-nav-item ${!projectId && view === "dashboard" ? "active" : ""}`}
          onClick={onHome}
        >
          <Icon name="home" />
          <span>Home</span>
        </button>

        {inProject && currentProject && (
          <>
            <button
              className={`sb-nav-item ${projectTab === "list" ? "active" : ""}`}
              onClick={() => setProjectTab("list")}
            >
              <Icon name="chat_bubble" />
              <span>Threads</span>
            </button>
            <button
              className={`sb-nav-item ${projectTab === "board" ? "active" : ""}`}
              onClick={() => setProjectTab("board")}
            >
              <Icon name="dashboard" />
              <span>Board</span>
            </button>
            <button
              className={`sb-nav-item ${projectTab === "feed" ? "active" : ""}`}
              onClick={() => setProjectTab("feed")}
            >
              <Icon name="rss_feed" />
              <span>Feed</span>
            </button>
            <button
              className={`sb-nav-item ${projectTab === "calendar" ? "active" : ""}`}
              onClick={() => setProjectTab("calendar")}
            >
              <Icon name="calendar_month" />
              <span>Calendar</span>
            </button>
          </>
        )}

        {user?.is_global_admin && (
          <button className="sb-nav-item" onClick={onShowAdmin}>
            <Icon name="admin_panel_settings" />
            <span>Admin</span>
          </button>
        )}
      </nav>

      {/* Mini Calendar */}
      {inProject && projectId && (
        <div className="sb-mini-cal-wrap">
          <MiniCalendar projectId={projectId} />
        </div>
      )}

      {/* Bottom section */}
      <div className="sb-bottom">
        {/* Search */}
        <button className="sb-search-btn">
          <Icon name="search" className="sb-search-icon" />
          <span>Search Projects</span>
        </button>

        {/* Projects section */}
        <div className="sb-section">
          <div className="sb-section-header">
            <span className="sb-section-label">Projects</span>
            <button className="sb-section-add" onClick={() => setShowCreate(!showCreate)}>
              <Icon name="add" />
            </button>
          </div>

          {showCreate && (
            <form onSubmit={handleCreate} className="sb-create-form">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Project name..."
                maxLength={200}
                autoFocus
                onKeyDown={(e) => e.key === "Escape" && setShowCreate(false)}
              />
            </form>
          )}

          <ul className="sb-project-list">
            {filteredProjects.map((p) => (
              <li
                key={p.id}
                className={`sb-project-item ${p.id === projectId ? "active" : ""}`}
                onClick={() => onSelectProject(p.id, p.name, p.role)}
              >
                <span className="sb-project-initial">
                  {p.name[0]?.toUpperCase()}
                  {unreadMap[p.id] && <span className="sb-unread-dot" />}
                </span>
                <span className="sb-project-name">{p.name}</span>
                {p.role === "owner" && (
                  <button className="sb-project-delete" onClick={(e) => handleDelete(e, p.id)} title="Delete">
                    <Icon name="close" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>

        {/* Footer links */}
        <div className="sb-footer-links">
          {user && (
            <button className="sb-footer-link" onClick={onShowProfile}>
              <Icon name="account_circle" />
              <span>{user.display_name || user.email}</span>
            </button>
          )}
          <button className="sb-footer-link" onClick={onThemeToggle}>
            <Icon name={theme === "dark" ? "light_mode" : "dark_mode"} />
            <span>Theme</span>
          </button>
          <button className="sb-footer-link" onClick={onLogout}>
            <Icon name="logout" />
            <span>Logout</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
