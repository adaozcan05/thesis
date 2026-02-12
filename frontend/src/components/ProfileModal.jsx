import { useState } from "react";
import { api } from "../api";

export default function ProfileModal({ user, onClose }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      await api.changePassword(currentPassword, newPassword);
      setSuccess("Password changed successfully");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="profile-panel">
      <div className="profile-header">
        <h2>Profile</h2>
        <button className="profile-close-btn" onClick={onClose}>
          x
        </button>
      </div>
      <div className="profile-section">
        <h3>Account</h3>
        <div className="profile-field">
          <span className="profile-label">Email</span>
          <span className="profile-value">{user.email}</span>
        </div>
        <div className="profile-field">
          <span className="profile-label">Member since</span>
          <span className="profile-value">
            {new Date(user.created_at).toLocaleDateString()}
          </span>
        </div>
      </div>
      <div className="profile-section">
        <h3>Change Password</h3>
        <form onSubmit={handleChangePassword} className="profile-form">
          <input
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Current password"
            required
          />
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password (min 8 chars)"
            required
            minLength={8}
          />
          <input
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Confirm new password"
            required
            minLength={8}
          />
          {error && <p className="auth-error">{error}</p>}
          {success && <p className="profile-success">{success}</p>}
          <button type="submit" disabled={loading}>
            {loading ? "..." : "Change Password"}
          </button>
        </form>
      </div>
    </div>
  );
}
