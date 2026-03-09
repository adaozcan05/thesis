import { useState, useEffect } from "react";
import { api } from "../api";
import { useToast } from "./Toast";
import useProjectStore from "../stores/projectStore";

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

  // Check for unread activity per project
  useEffect(() => {
    const checkUnread = async () => {
      const seen = JSON.parse(localStorage.getItem("project_seen") || "{}");
      const map = {};
      for (const p of projects) {
        try {
          const activity = await api.getActivity(p.id);
          const latestId = activity.length > 0 ? activity[0].id : 0;
          const lastSeen = seen[p.id] || 0;
          if (latestId > lastSeen) {
            map[p.id] = true;
          }
        } catch {
          // ignore
        }
      }
      setUnreadMap(map);
    };
    if (projects.length > 0) checkUnread();
  }, [projects]);

  // Mark current project as seen
  useEffect(() => {
    if (projectId) {
      const markSeen = async () => {
        try {
          const activity = await api.getActivity(projectId);
          const latestId = activity.length > 0 ? activity[0].id : 0;
          const seen = JSON.parse(localStorage.getItem("project_seen") || "{}");
          seen[projectId] = latestId;
          localStorage.setItem("project_seen", JSON.stringify(seen));
          setUnreadMap((prev) => {
            const next = { ...prev };
            delete next[projectId];
            return next;
          });
        } catch {
          // ignore
        }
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

  return (
    <div className={`sidebar ${collapsed ? "sidebar-collapsed" : ""}`}>
      {/* Header */}
      <div className="sidebar-header">
        <div className="sidebar-logo" onClick={onHome}>
          <span className="logo-letter">P</span>
          {!collapsed && <span className="logo-text">roject Brain</span>}
        </div>
        <button className="sidebar-toggle" onClick={onToggleCollapse} title={collapsed ? "Expand" : "Collapse"}>
          {collapsed ? "\u276F" : "\u276E"}
        </button>
      </div>

      {/* Search */}
      {!collapsed && (
        <div className="sidebar-search">
          <span className="sidebar-search-icon">&#x1F50D;</span>
          <input
            className="sidebar-search-input"
            placeholder="Search..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      )}

      {/* Main nav */}
      <nav className="sidebar-nav">
        <button
          className={`sidebar-nav-item ${!projectId && view === "dashboard" ? "active" : ""}`}
          onClick={onHome}
        >
          <span className="nav-icon">{"\u2302"}</span>
          {!collapsed && <span>Home</span>}
        </button>

        {user?.is_global_admin && (
          <button className="sidebar-nav-item" onClick={onShowAdmin}>
            <span className="nav-icon">{"\u2699"}</span>
            {!collapsed && <span>Admin</span>}
          </button>
        )}
      </nav>

      {/* Project context nav — shows when inside a project */}
      {!collapsed && inProject && currentProject && (
        <div className="sidebar-context">
          <div className="sidebar-context-header">
            <span className="sidebar-context-initial">{currentProject.name[0]?.toUpperCase()}</span>
            <span className="sidebar-context-name">{currentProject.name}</span>
          </div>
          <div className="sidebar-context-nav">
            <button
              className={`sidebar-ctx-item ${projectTab === "list" ? "active" : ""}`}
              onClick={() => setProjectTab("list")}
            >
              <span className="nav-icon">{"\u2630"}</span>
              <span>Threads</span>
            </button>
            <button
              className={`sidebar-ctx-item ${projectTab === "board" ? "active" : ""}`}
              onClick={() => setProjectTab("board")}
            >
              <span className="nav-icon">{"\u25A6"}</span>
              <span>Board</span>
            </button>
            <button
              className={`sidebar-ctx-item ${projectTab === "feed" ? "active" : ""}`}
              onClick={() => setProjectTab("feed")}
            >
              <span className="nav-icon">{"\u26A1"}</span>
              <span>Feed</span>
            </button>
          </div>
        </div>
      )}

      {/* Projects section */}
      <div className="sidebar-section">
        {!collapsed && (
          <div className="sidebar-section-header">
            <span>Projects</span>
            <button className="sidebar-add-btn" onClick={() => setShowCreate(!showCreate)}>+</button>
          </div>
        )}
        {collapsed && (
          <button className="sidebar-add-btn collapsed-add" onClick={() => { onToggleCollapse(); setShowCreate(true); }}>+</button>
        )}
        {!collapsed && showCreate && (
          <form onSubmit={handleCreate} className="sidebar-create-form">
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
        <ul className="sidebar-project-list">
          {filteredProjects.map((p) => (
            <li
              key={p.id}
              className={`sidebar-project-item ${p.id === projectId ? "active" : ""}`}
              onClick={() => onSelectProject(p.id, p.name, p.role)}
              title={collapsed ? p.name : undefined}
            >
              <span className="project-initial">
                {p.name[0]?.toUpperCase()}
                {unreadMap[p.id] && <span className="unread-dot" />}
              </span>
              {!collapsed && (
                <>
                  <span className="project-name">{p.name}</span>
                  {unreadMap[p.id] && <span className="unread-badge" />}
                  {p.role === "owner" && (
                    <button
                      className="project-delete"
                      onClick={(e) => handleDelete(e, p.id)}
                      title="Delete"
                    >
                      &times;
                    </button>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      </div>

      {/* Footer */}
      <div className="sidebar-footer">
        {!collapsed && user && (
          <button className="sidebar-user-btn" onClick={onShowProfile}>
            <span className="user-avatar">{user.display_name?.[0]?.toUpperCase() || user.email[0]?.toUpperCase()}</span>
            <span className="user-email">{user.display_name || user.email}</span>
          </button>
        )}
        <div className="sidebar-footer-actions">
          <button
            className="sidebar-action-btn"
            onClick={onThemeToggle}
            title={theme === "dark" ? "Light mode" : "Dark mode"}
          >
            {theme === "dark" ? "\u2600" : "\u263D"}
          </button>
          {!collapsed && (
            <button className="sidebar-action-btn" onClick={onLogout} title="Logout">
              {"\u21AA"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
