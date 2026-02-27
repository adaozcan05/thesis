import { useState, useEffect } from "react";
import { api } from "../api";

export default function InviteAcceptPage({ token, isLoggedIn, onLogin, onAccepted }) {
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    api.getInviteInfo(token)
      .then(setInfo)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [token]);

  const handleAccept = async () => {
    setAccepting(true);
    setError(null);
    try {
      const res = await api.acceptInvite(token);
      onAccepted(res.project_id);
    } catch (err) {
      setError(err.message);
    }
    setAccepting(false);
  };

  const handleDecline = async () => {
    try {
      await api.declineInvite(token);
      onAccepted(null); // go to dashboard
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading) {
    return (
      <div className="invite-page">
        <div className="invite-card">
          <p>Loading invite...</p>
        </div>
      </div>
    );
  }

  if (error && !info) {
    return (
      <div className="invite-page">
        <div className="invite-card">
          <h2>Invalid Invite</h2>
          <p className="invite-error">{error}</p>
          <button className="invite-action-btn" onClick={() => onAccepted(null)}>Go to Dashboard</button>
        </div>
      </div>
    );
  }

  if (!isLoggedIn) {
    return (
      <div className="invite-page">
        <div className="invite-card">
          <h2>You've been invited!</h2>
          <p className="invite-project">{info?.project_name}</p>
          <p className="invite-detail">Role: <strong>{info?.role}</strong></p>
          {info?.invited_by_email && <p className="invite-detail">Invited by: {info.invited_by_email}</p>}
          <p className="invite-login-prompt">Please log in or create an account to accept this invite.</p>
          <button className="invite-action-btn" onClick={onLogin}>Log In / Sign Up</button>
        </div>
      </div>
    );
  }

  return (
    <div className="invite-page">
      <div className="invite-card">
        <h2>Project Invite</h2>
        <p className="invite-project">{info?.project_name}</p>
        <p className="invite-detail">Role: <strong>{info?.role}</strong></p>
        {info?.invited_by_email && <p className="invite-detail">Invited by: {info.invited_by_email}</p>}
        {error && <p className="invite-error">{error}</p>}
        <div className="invite-buttons">
          <button className="invite-action-btn invite-accept" onClick={handleAccept} disabled={accepting}>
            {accepting ? "Joining..." : "Accept"}
          </button>
          <button className="invite-action-btn invite-decline" onClick={handleDecline}>Decline</button>
        </div>
      </div>
    </div>
  );
}
