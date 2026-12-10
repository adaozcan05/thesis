import { useEffect, useState } from "react";
import { api } from "../api";
import { formatDate } from "../format";
import Kpi from "./Kpi";
import PageHeader from "./PageHeader";
import { useConfirm } from "./Confirm";

/** Site-wide administration, for global admins only (the API enforces this). */
export default function AdminPage() {
  const confirm = useConfirm();
  const [tab, setTab] = useState("users");
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [funds, setFunds] = useState([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState(null);

  useEffect(() => {
    api.adminStats().then(setStats).catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    const load = tab === "users" ? api.adminListUsers(search).then(setUsers) : api.adminListProjects().then(setFunds);
    load.catch((err) => setError(err.message));
  }, [tab, search]);

  const toggleAdmin = async (u) => {
    try {
      const updated = await api.adminUpdateUser(u.id, { is_global_admin: !u.is_global_admin });
      setUsers((prev) => prev.map((x) => (x.id === u.id ? updated : x)));
    } catch (err) {
      setError(err.message);
    }
  };

  const deleteFund = async (f) => {
    if (!(await confirm(`Delete ${f.name} and all of its data? This can't be undone.`))) return;
    try {
      await api.adminDeleteProject(f.id);
      setFunds((prev) => prev.filter((x) => x.id !== f.id));
      setStats((s) => s && { ...s, total_projects: s.total_projects - 1 });
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="page">
      <PageHeader kicker="Thesis" title="Site admin" />
      {stats && (
        <dl className="kpis">
          <Kpi label="Users" value={stats.total_users} />
          <Kpi label="Funds" value={stats.total_projects} />
          <Kpi label="Messages" value={stats.total_messages} />
        </dl>
      )}
      {error && <p className="form-error">{error}</p>}

      <div className="toolbar">
        <div className="tabs" role="tablist" aria-label="Admin">
          <button role="tab" className="tab" aria-selected={tab === "users"} onClick={() => setTab("users")}>Users</button>
          <button role="tab" className="tab" aria-selected={tab === "funds"} onClick={() => setTab("funds")}>Funds</button>
        </div>
        {tab === "users" && (
          <input className="search-input" type="search" value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by email" aria-label="Search users by email" />
        )}
      </div>

      <div className="table-wrap">
        {tab === "users" ? (
          <table className="table">
            <thead>
              <tr><th scope="col">Email</th><th scope="col">Name</th><th scope="col">Joined</th><th scope="col">Site admin</th></tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <th scope="row">{u.email}</th>
                  <td>{u.display_name || "—"}</td>
                  <td>{formatDate(u.created_at)}</td>
                  <td>
                    <label className="switch">
                      <input type="checkbox" checked={u.is_global_admin} onChange={() => toggleAdmin(u)} />
                      <span>{u.is_global_admin ? "Yes" : "No"}</span>
                    </label>
                  </td>
                </tr>
              ))}
              {users.length === 0 && <tr><td colSpan="4" className="muted">No users found</td></tr>}
            </tbody>
          </table>
        ) : (
          <table className="table">
            <thead>
              <tr><th scope="col">Fund</th><th scope="col"><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody>
              {funds.map((f) => (
                <tr key={f.id}>
                  <th scope="row">{f.name}</th>
                  <td className="row-actions"><button className="btn btn-sm btn-danger" onClick={() => deleteFund(f)}>Delete</button></td>
                </tr>
              ))}
              {funds.length === 0 && <tr><td colSpan="2" className="muted">No funds</td></tr>}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
