import { useEffect, useState } from "react";
import { api } from "../api";

export default function InviteAcceptPage({ token, isLoggedIn, onLogin, onDone }) {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.getInviteInfo(token).then(setInfo).catch((err) => setError(err.message));
  }, [token]);

  const respond = async (accept) => {
    setBusy(true);
    setError(null);
    try {
      const res = accept ? await api.acceptInvite(token) : await api.declineInvite(token);
      onDone(accept ? res.project_id : null);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="center-page">
      <div className="center-card">
        <p className="wordmark">Thesis</p>
        {!info && !error && <p className="loading">Loading the invite…</p>}
        {!info && error && (
          <>
            <h1>This invite doesn&apos;t work</h1>
            <p className="form-error">{error}</p>
            <button className="btn" onClick={() => onDone(null)}>Continue to Thesis</button>
          </>
        )}
        {info && (
          <>
            <p className="kicker">You&apos;re invited to join</p>
            <h1>{info.project_name}</h1>
            <p className="muted">
              as {info.role === "admin" ? "an" : "a"} {info.role}
              {info.invited_by_email && <>, invited by {info.invited_by_email}</>}
            </p>
            {error && <p className="form-error">{error}</p>}
            {isLoggedIn ? (
              <div className="button-row">
                <button className="btn" onClick={() => respond(false)} disabled={busy}>Decline</button>
                <button className="btn btn-primary" onClick={() => respond(true)} disabled={busy}>
                  {busy ? "Joining…" : "Join the fund"}
                </button>
              </div>
            ) : (
              <>
                <p>Log in or create an account with the invited email address to accept.</p>
                <button className="btn btn-primary" onClick={onLogin}>Log in or sign up</button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
