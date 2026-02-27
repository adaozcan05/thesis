import { useState, useEffect } from "react";
import { api } from "../api";
import { useToast } from "./Toast";

const ROLE_OPTIONS = ["viewer", "editor", "admin"];

export default function ProjectMembers({ projectId, userRole, currentUserId }) {
  const { confirm } = useToast();
  const [members, setMembers] = useState([]);
  const [invites, setInvites] = useState([]);
  const [tab, setTab] = useState("members"); // "members" | "invite"
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("editor");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const canManage = userRole === "owner" || userRole === "admin";

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const m = await api.listMembers(projectId);
      setMembers(m);
      if (canManage) {
        const inv = await api.listInvites(projectId);
        setInvites(inv);
      }
    } catch (err) {
      setError(err.message);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (projectId) loadData();
  }, [projectId]);

  const handleDirectInvite = async (e) => {
    e.preventDefault();
    if (!email.trim()) return;
    setError(null);
    setSuccess(null);
    try {
      // Try direct add first (if user exists)
      const member = await api.inviteMember(projectId, email.trim());
      setMembers((prev) => [...prev, member]);
      setEmail("");
      setSuccess(`${email.trim()} added as editor`);
    } catch (err) {
      // If user not found, create an invite link instead
      if (err.message.includes("No user found")) {
        try {
          await api.createInvite(projectId, email.trim(), inviteRole);
          const inv = await api.listInvites(projectId);
          setInvites(inv);
          setEmail("");
          setSuccess(`Invite sent to ${email.trim()}`);
        } catch (invErr) {
          setError(invErr.message);
        }
      } else {
        setError(err.message);
      }
    }
  };

  const handleRoleChange = async (memberId, newRole) => {
    setError(null);
    try {
      await api.changeMemberRole(projectId, memberId, newRole);
      setMembers((prev) =>
        prev.map((m) => (m.id === memberId ? { ...m, role: newRole } : m))
      );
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

  const handleRevokeInvite = async (inviteId) => {
    try {
      await api.revokeInvite(projectId, inviteId);
      setInvites((prev) => prev.filter((i) => i.id !== inviteId));
    } catch (err) {
      setError(err.message);
    }
  };

  const handleLeave = async () => {
    if (!(await confirm("Leave this project? You'll lose access."))) return;
    try {
      await api.leaveProject(projectId);
      window.location.reload();
    } catch (err) {
      setError(err.message);
    }
  };

  const copyInviteLink = (token) => {
    const url = `${window.location.origin}?invite=${token}`;
    navigator.clipboard.writeText(url);
    setSuccess("Invite link copied!");
    setTimeout(() => setSuccess(null), 2000);
  };

  const roleBadge = (role) => {
    const colors = { owner: "#7c6ff7", admin: "#f59e0b", editor: "#22c55e", viewer: "#6b7280" };
    return (
      <span className="role-badge" style={{ background: colors[role] || "#6b7280" }}>
        {role}
      </span>
    );
  };

  return (
    <div className="members-panel">
      <div className="members-header">
        <h2>Members</h2>
        {canManage && (
          <div className="members-tabs">
            <button className={`members-tab ${tab === "members" ? "active" : ""}`} onClick={() => setTab("members")}>Members</button>
            <button className={`members-tab ${tab === "invite" ? "active" : ""}`} onClick={() => setTab("invite")}>Invite</button>
          </div>
        )}
      </div>

      {error && <p className="panel-error">{error}</p>}
      {success && <p className="panel-success">{success}</p>}

      {loading ? (
        <p className="hint">Loading...</p>
      ) : tab === "members" ? (
        <>
          <ul className="members-list">
            {members.map((m) => (
              <li key={m.id} className="member-item">
                <div className="member-info">
                  <span className="member-avatar">{m.email[0]?.toUpperCase()}</span>
                  <div className="member-details">
                    <span className="member-email">{m.email}</span>
                    {canManage && m.role !== "owner" && m.user_id !== currentUserId ? (
                      <select
                        className="role-select"
                        value={m.role}
                        onChange={(e) => handleRoleChange(m.id, e.target.value)}
                      >
                        {ROLE_OPTIONS.map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                    ) : (
                      roleBadge(m.role)
                    )}
                  </div>
                </div>
                {canManage && m.role !== "owner" && m.user_id !== currentUserId && (
                  <button className="member-remove" onClick={() => handleRemove(m.id)} title="Remove">&times;</button>
                )}
              </li>
            ))}
          </ul>
          {userRole !== "owner" && (
            <button className="leave-btn" onClick={handleLeave}>Leave Project</button>
          )}
        </>
      ) : (
        <div className="invite-section">
          <form onSubmit={handleDirectInvite} className="invite-form">
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email address"
              type="email"
            />
            <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)} className="role-select">
              {ROLE_OPTIONS.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            <button type="submit">Invite</button>
          </form>
          <p className="invite-hint">If the user exists, they'll be added directly. Otherwise, an invite link is created.</p>

          {invites.length > 0 && (
            <div className="pending-invites">
              <h3>Pending Invites</h3>
              <ul className="invites-list">
                {invites.map((inv) => (
                  <li key={inv.id} className="invite-item">
                    <div className="invite-info">
                      <span className="invite-email">{inv.email}</span>
                      {roleBadge(inv.role)}
                    </div>
                    <div className="invite-actions">
                      <button className="invite-copy" onClick={() => copyInviteLink(inv.token)} title="Copy link">Link</button>
                      <button className="invite-revoke" onClick={() => handleRevokeInvite(inv.id)} title="Revoke">&times;</button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
