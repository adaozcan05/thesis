import { useState, useEffect } from "react";
import { api } from "../api";

export default function ProjectList({ selected, onSelect }) {
  const [projects, setProjects] = useState([]);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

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
    if (!confirm("Delete this project and all its data?")) return;
    try {
      await api.deleteProject(id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
      if (selected === id) onSelect(null);
    } catch (err) {
      setError(err.message);
    }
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
              <span className="item-name">{p.name}</span>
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
