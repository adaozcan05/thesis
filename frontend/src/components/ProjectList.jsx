import { useState, useEffect } from "react";
import { api } from "../api";
import { useToast } from "./Toast";

export default function ProjectList({ selected, onSelect }) {
  const { confirm } = useToast();
  const [projects, setProjects] = useState([]);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState("");

  useEffect(() => {
    setLoading(true);
    api
      .listProjects()
      .then(setProjects)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      const p = await api.createProject(name.trim());
      setProjects((prev) => [...prev, p]);
      setName("");
      onSelect(p.id, "owner");
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async (e, id) => {
    e.stopPropagation();
    if (!(await confirm("Delete this project and all its data?"))) return;
    try {
      await api.deleteProject(id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
      if (selected === id) onSelect(null);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRenameSave = async (id) => {
    const original = projects.find((p) => p.id === id);
    if (!editName.trim() || editName.trim() === original?.name) {
      setEditingId(null);
      return;
    }
    try {
      const updated = await api.renameProject(id, editName.trim());
      setProjects((prev) => prev.map((p) => (p.id === id ? { ...p, name: updated.name } : p)));
    } catch (err) {
      setError(err.message);
    }
    setEditingId(null);
  };

  return (
    <div className="panel">
      <h2>Projects</h2>
      {error && <p className="panel-error">{error}</p>}
      {loading ? (
        <p className="hint">Loading...</p>
      ) : projects.length === 0 ? (
        <p className="hint">Create your first project below</p>
      ) : (
        <ul className="item-list">
          {projects.map((p) => (
            <li
              key={p.id}
              className={p.id === selected ? "active" : ""}
              onClick={() => onSelect(p.id, p.role)}
            >
              {editingId === p.id ? (
                <input
                  className="rename-input"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleRenameSave(p.id);
                    if (e.key === "Escape") setEditingId(null);
                  }}
                  onBlur={() => handleRenameSave(p.id)}
                  onClick={(e) => e.stopPropagation()}
                  maxLength={200}
                  autoFocus
                />
              ) : (
                <span
                  className="item-name"
                  onDoubleClick={(e) => {
                    if (p.role === "owner") {
                      e.stopPropagation();
                      setEditingId(p.id);
                      setEditName(p.name);
                    }
                  }}
                >
                  {p.name}
                </span>
              )}
              {p.role === "member" && <span className="member-badge">member</span>}
              {p.role === "owner" && (
                <button
                  className="delete-btn"
                  onClick={(e) => handleDelete(e, p.id)}
                  title="Delete project"
                >
                  x
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={handleCreate} className="create-form">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New project name"
          maxLength={200}
        />
        <button type="submit">+</button>
      </form>
    </div>
  );
}
