import { useState } from "react";
import { api } from "../api";
import { formatDate } from "../format";
import PageHeader from "./PageHeader";

function PasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (next !== repeat) {
      setMessage({ error: true, text: "The new passwords don't match." });
      return;
    }
    setSaving(true);
    try {
      await api.changePassword(current, next);
      setMessage({ text: "Password changed." });
      setCurrent("");
      setNext("");
      setRepeat("");
    } catch (err) {
      setMessage({ error: true, text: err.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="stack-form" onSubmit={submit}>
      <label className="field">
        <span>Current password</span>
        <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
      </label>
      <label className="field">
        <span>New password</span>
        <input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" minLength={8} required />
      </label>
      <label className="field">
        <span>Repeat new password</span>
        <input type="password" value={repeat} onChange={(e) => setRepeat(e.target.value)} autoComplete="new-password" minLength={8} required />
      </label>
      {message && <p className={message.error ? "form-error" : "form-success"}>{message.text}</p>}
      <div><button type="submit" className="btn btn-primary" disabled={saving}>Change password</button></div>
    </form>
  );
}

export default function ProfilePage({ user }) {
  if (!user) return <div className="page"><p className="loading">Loading…</p></div>;
  return (
    <div className="page page-narrow">
      <PageHeader kicker="Account" title={user.display_name || user.email} />
      <section className="section">
        <h2 className="section-title">Details</h2>
        <dl className="details">
          <div><dt>Email</dt><dd>{user.email}</dd></div>
          <div><dt>Member since</dt><dd>{formatDate(user.created_at)}</dd></div>
        </dl>
      </section>
      <section className="section">
        <h2 className="section-title">Password</h2>
        <PasswordForm />
      </section>
    </div>
  );
}
