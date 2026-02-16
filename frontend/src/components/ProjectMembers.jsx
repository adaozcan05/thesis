import { useState, useEffect } from "react";
import { api } from "../api";
import { useToast } from "./Toast";

export default function ProjectMembers({ projectId, userRole }) {
  const { confirm } = useToast();
  const [members, setMembers] = useState([]);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const isOwner = userRole === "owner";

  useEffect(() => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    api
      .listMembers(projectId)
      .then(setMembers)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [projectId]);

  const handleInvite = async (e) => {
    e.preventDefault();
    if (!email.trim()) return;
    setError(null);
    try {
      const member = await api.inviteMember(projectId, email.trim());
      setMembers((prev) => [...prev, member]);
      setEmail("");
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRemove = async (memberId) => {
    if (!(await confirm("Remove this member from the project?"))) return;
    try {
      await api.removeMember(projectId, memberId);
      setMembers((prev) => prev.filter((m) => m.id !== memberId));
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="members-panel">
      <div className="members-header">
        <h2>Project Members</h2>
      </div>
      {error && <p className="panel-error">{error}</p>}
      {loading ? (
        <p className="hint">Loading...</p>
      ) : (
        <ul className="members-list">
          {members.map((m) => (
            <li key={m.id} className="member-item">
              <div className="member-info">
                <span className="member-email">{m.email}</span>
                <span className="member-role">{m.role}</span>
              </div>
              {isOwner && m.role !== "owner" && (
                <button
                  className="delete-btn member-remove"
                  onClick={() => handleRemove(m.id)}
                  title="Remove member"
                >
                  x
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {isOwner && (
        <form onSubmit={handleInvite} className="members-invite-form">
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Invite by email"
            type="email"
          />
          <button type="submit">Invite</button>
        </form>
      )}
    </div>
  );
}
