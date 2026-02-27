import { useState, useEffect } from "react";
import { api } from "../api";
import { useToast } from "./Toast";

export default function Sidebar({
  user, projects, projectId,
  onSelectProject, onHome, onLogout, onDeleteProject, onCreateProject,
  theme, onThemeToggle, collapsed, onToggleCollapse, onShowProfile, onShowAdmin,
}) {
  const { confirm } = useToast();
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [unreadMap, setUnreadMap] = useState({});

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

  return (
    <div className={`sidebar ${collapsed ? "sidebar-collapsed" : ""}`}>
      <div className="sidebar-header">
        <div className="sidebar-logo" onClick={onHome}>
          <span className="logo-letter">P</span>
          {!collapsed && <span className="logo-text">roject Brain</span>}
        </div>
        <button className="sidebar-toggle" onClick={onToggleCollapse} title={collapsed ? "Expand" : "Collapse"}>
          {collapsed ? "\u276F" : "\u276E"}
        </button>
      </div>

      <button
        className={`sidebar-nav-item ${!projectId ? "active" : ""}`}
        onClick={onHome}
      >
        <span className="nav-icon">{"\u2302"}</span>
        {!collapsed && <span>Home</span>}
      </button>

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
          {projects.map((p) => (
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
                  <span className={`sidebar-role-badge role-${p.role}`}>
                    {p.role?.[0]?.toUpperCase()}
                  </span>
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

      {user?.is_global_admin && (
        <button
          className="sidebar-nav-item sidebar-admin-link"
          onClick={onShowAdmin}
        >
          <span className="nav-icon">{"\u2699"}</span>
          {!collapsed && <span>Admin</span>}
        </button>
      )}

      <div className="sidebar-footer">
        {!collapsed && user && (
          <button className="sidebar-user-btn" onClick={onShowProfile}>
            <span className="user-avatar">{user.email[0]?.toUpperCase()}</span>
            <span className="user-email">{user.email}</span>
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
