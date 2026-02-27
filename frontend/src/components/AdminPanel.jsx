import { useState, useEffect } from "react";
import { api } from "../api";
import { useToast } from "./Toast";

export default function AdminPanel({ onBack }) {
  const { confirm } = useToast();
  const [tab, setTab] = useState("stats");
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [projects, setProjects] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.adminGetStats().then(setStats).catch(console.error);
  }, []);

  useEffect(() => {
    if (tab === "users") {
      setLoading(true);
      api.adminListUsers(search).then(setUsers).catch(console.error).finally(() => setLoading(false));
    } else if (tab === "projects") {
      setLoading(true);
      api.adminListProjects().then(setProjects).catch(console.error).finally(() => setLoading(false));
    }
  }, [tab, search]);

  const toggleAdmin = async (userId, currentValue) => {
    try {
      const updated = await api.adminUpdateUser(userId, { is_global_admin: !currentValue });
      setUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
    } catch (err) {
      console.error(err);
    }
  };

  const deleteProject = async (id) => {
    if (!(await confirm("Force-delete this project and all its data?"))) return;
    try {
      await api.adminDeleteProject(id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
      if (stats) setStats((s) => ({ ...s, total_projects: s.total_projects - 1 }));
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="admin-panel">
      <div className="admin-header">
        <button className="doc-back-btn" onClick={onBack}>&larr; Back</button>
        <h2 className="admin-title">Admin Panel</h2>
      </div>

      <div className="admin-tabs">
        <button className={`admin-tab ${tab === "stats" ? "active" : ""}`} onClick={() => setTab("stats")}>
          Stats
        </button>
        <button className={`admin-tab ${tab === "users" ? "active" : ""}`} onClick={() => setTab("users")}>
          Users
        </button>
        <button className={`admin-tab ${tab === "projects" ? "active" : ""}`} onClick={() => setTab("projects")}>
          Projects
        </button>
      </div>

      {tab === "stats" && (
        <div className="admin-stats">
          {stats ? (
            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-number">{stats.total_users}</div>
                <div className="stat-label">Total Users</div>
              </div>
              <div className="stat-card">
                <div className="stat-number">{stats.total_projects}</div>
                <div className="stat-label">Total Projects</div>
              </div>
              <div className="stat-card">
                <div className="stat-number">{stats.total_messages}</div>
                <div className="stat-label">Total Messages</div>
              </div>
            </div>
          ) : (
            <div className="loading-dots"><span></span><span></span><span></span></div>
          )}
        </div>
      )}

      {tab === "users" && (
        <div className="admin-users">
          <input
            className="admin-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search users by email..."
          />
          {loading ? (
            <div className="loading-dots"><span></span><span></span><span></span></div>
          ) : (
            <table className="admin-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Email</th>
                  <th>Name</th>
                  <th>Joined</th>
                  <th>Admin</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>{u.id}</td>
                    <td>{u.email}</td>
                    <td>{u.display_name || "-"}</td>
                    <td>{new Date(u.created_at).toLocaleDateString()}</td>
                    <td>
                      <button
                        className={`admin-toggle-btn ${u.is_global_admin ? "active" : ""}`}
                        onClick={() => toggleAdmin(u.id, u.is_global_admin)}
                      >
                        {u.is_global_admin ? "Yes" : "No"}
                      </button>
                    </td>
                  </tr>
                ))}
                {users.length === 0 && (
                  <tr><td colSpan="5" className="admin-empty">No users found</td></tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === "projects" && (
        <div className="admin-projects">
          {loading ? (
            <div className="loading-dots"><span></span><span></span><span></span></div>
          ) : (
            <table className="admin-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Name</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((p) => (
                  <tr key={p.id}>
                    <td>{p.id}</td>
                    <td>{p.name}</td>
                    <td>
                      <button className="admin-delete-btn" onClick={() => deleteProject(p.id)}>
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
                {projects.length === 0 && (
                  <tr><td colSpan="3" className="admin-empty">No projects</td></tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
