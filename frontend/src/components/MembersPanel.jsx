import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { canAdminFund } from "../pitch";
import useAuthStore from "../stores/authStore";
import Icon from "./Icon";
import { useConfirm } from "./Confirm";

const ROLES = ["viewer", "editor", "admin"];

const ROLE_HELP = {
  viewer: "reads everything",
  editor: "pitches, research and votes",
  admin: "manages members, closes votes, runs the portfolio",
};

const fetchMembers = (projectId, withInvites) =>
  Promise.all([api.listMembers(projectId), withInvites ? api.listInvites(projectId) : []]);

export default function MembersPanel({ projectId, userRole, onClose }) {
  const confirm = useConfirm();
  const currentUserId = useAuthStore((s) => s.user?.id);
  const canManage = canAdminFund(userRole);
  const [members, setMembers] = useState(null);
  const [invites, setInvites] = useState([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("editor");
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const load = useCallback(() => fetchMembers(projectId, canManage).then(([m, inv]) => {
    setMembers(m);
    setInvites(inv);
  }), [projectId, canManage]);

  useEffect(() => {
    let cancelled = false;
    fetchMembers(projectId, canManage).then(([m, inv]) => {
      if (cancelled) return;
      setMembers(m);
      setInvites(inv);
    }).catch((err) => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [projectId, canManage]);

  const run = async (action, message) => {
    setError(null);
    setNotice(null);
    try {
      await action();
      if (message) setNotice(message);
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  // Existing users join straight away; anyone else gets an invite link
  const invite = (e) => {
    e.preventDefault();
    const address = email.trim();
    if (!address) return;
    run(async () => {
      try {
        const member = await api.addMember(projectId, address);
        if (role !== "editor") await api.changeMemberRole(projectId, member.id, role);
        setNotice(`${address} added as ${role}`);
      } catch (err) {
        if (!err.message.includes("No user found")) throw err;
        await api.createInvite(projectId, address, role);
        setNotice(`Invite created for ${address}. Copy the link below and send it to them.`);
      }
      setEmail("");
    });
  };

  const copyLink = async (token) => {
    await navigator.clipboard.writeText(`${window.location.origin}?invite=${token}`);
    setNotice("Invite link copied");
  };

  const leave = async () => {
    if (!(await confirm("Leave this fund? You'll lose access to its pitches and portfolio."))) return;
    run(async () => {
      await api.leaveProject(projectId);
      window.location.reload();
    });
  };

  const remove = async (m) => {
    if (await confirm(`Remove ${m.email} from the fund?`)) run(() => api.removeMember(projectId, m.id));
  };

  return (
    <div className="overlay overlay-side" onClick={onClose}>
      <aside className="drawer" aria-labelledby="members-title" onClick={(e) => e.stopPropagation()}>
        <header className="drawer-head">
          <h2 id="members-title">Members</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        </header>

        {canManage && (
          <form className="drawer-form" onSubmit={invite}>
            <label className="field">
              <span>Invite by email</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="analyst@university.ac.uk" required />
            </label>
            <div className="drawer-form-row">
              <label className="field field-grow">
                <span>Role</span>
                <select value={role} onChange={(e) => setRole(e.target.value)}>
                  {ROLES.map((r) => <option key={r} value={r}>{r[0].toUpperCase() + r.slice(1)}: {ROLE_HELP[r]}</option>)}
                </select>
              </label>
              <button type="submit" className="btn btn-primary">Invite</button>
            </div>
          </form>
        )}
        {error && <p className="form-error">{error}</p>}
        {notice && <p className="form-success">{notice}</p>}

        {members === null ? <p className="loading">Loading…</p> : (
          <ul className="member-list">
            {members.map((m) => {
              const editable = canManage && m.role !== "owner" && m.user_id !== currentUserId;
              return (
                <li key={m.id}>
                  <span className="member-email">{m.email}</span>
                  {editable ? (
                    <select value={m.role} aria-label={`Role for ${m.email}`}
                      onChange={(e) => run(() => api.changeMemberRole(projectId, m.id, e.target.value))}>
                      {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                  ) : <span className="role">{m.role}</span>}
                  {editable && (
                    <button className="icon-btn" onClick={() => remove(m)} aria-label={`Remove ${m.email}`} title="Remove">
                      <Icon name="close" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {canManage && invites.length > 0 && (
          <>
            <h3 className="subhead">Pending invites</h3>
            <ul className="member-list">
              {invites.map((inv) => (
                <li key={inv.id}>
                  <span className="member-email">{inv.email}</span>
                  <span className="role">{inv.role}</span>
                  <button className="btn btn-sm" onClick={() => copyLink(inv.token)}>Copy link</button>
                  <button className="icon-btn" onClick={() => run(() => api.revokeInvite(projectId, inv.id))}
                    aria-label={`Revoke the invite for ${inv.email}`} title="Revoke">
                    <Icon name="close" />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        {userRole !== "owner" && <button className="btn btn-danger drawer-leave" onClick={leave}>Leave fund</button>}
      </aside>
    </div>
  );
}
