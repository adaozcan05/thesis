import { useState, useEffect } from "react";
import { api } from "../api";
import Icon from "./Icon";

export default function ProjectSettingsModal({ projectId, projectRole, onClose }) {
  const [connection, setConnection] = useState(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  // Connect form state
  const [repoOwner, setRepoOwner] = useState("");
  const [repoName, setRepoName] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [connecting, setConnecting] = useState(false);

  const canManage = projectRole === "owner" || projectRole === "admin";

  useEffect(() => {
    loadConnection();
  }, [projectId]);

  useEffect(() => {
    const handleKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const loadConnection = async () => {
    try {
      const conn = await api.getGitHubConnection(projectId);
      setConnection(conn);
    } catch {
      // no connection
    } finally {
      setLoading(false);
    }
  };

  const handleConnect = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setConnecting(true);
    try {
      const conn = await api.connectGitHub(projectId, repoOwner, repoName, accessToken);
      setConnection(conn);
      setSuccess("Repository connected and commits synced!");
      setRepoOwner("");
      setRepoName("");
      setAccessToken("");
    } catch (err) {
      setError(err.message);
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    if (!confirm("Disconnect GitHub repository? All stored commits will be deleted.")) return;
    try {
      await api.disconnectGitHub(projectId);
      setConnection(null);
      setSuccess("Repository disconnected.");
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    setError(null);
    try {
      const result = await api.syncGitHub(projectId);
      setSuccess(`Synced! ${result.new_commits} new commit${result.new_commits !== 1 ? "s" : ""} (${result.total_commits} total)`);
      setConnection((prev) => prev ? { ...prev, last_synced_at: result.last_synced_at } : prev);
    } catch (err) {
      setError(err.message);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <>
      <div className="popup-overlay" onClick={onClose} />
      <div className="popup-panel ps-modal">
        <div className="popup-panel-header">
          <h3>Project Settings</h3>
          <button className="popup-panel-close" onClick={onClose}>&times;</button>
        </div>

        <div className="ps-section">
          <h4 className="ps-section-title">
            <Icon name="code" /> GitHub Integration
          </h4>

          {loading ? (
            <div className="ps-loading">Loading...</div>
          ) : connection ? (
            <div className="gh-connected">
              <div className="gh-repo-info">
                <span className="gh-repo-name">{connection.repo_owner}/{connection.repo_name}</span>
                <span className="gh-sync-time">
                  Last synced: {connection.last_synced_at
                    ? new Date(connection.last_synced_at).toLocaleString()
                    : "Never"}
                </span>
              </div>
              <div className="gh-actions">
                <button className="gh-btn" onClick={handleSync} disabled={syncing}>
                  <Icon name="sync" />
                  {syncing ? "Syncing..." : "Sync Now"}
                </button>
                {canManage && (
                  <button className="gh-btn gh-btn-danger" onClick={handleDisconnect}>
                    <Icon name="link_off" />
                    Disconnect
                  </button>
                )}
              </div>
            </div>
          ) : canManage ? (
            <form onSubmit={handleConnect} className="gh-connect-form">
              <p className="gh-help-text">
                Connect a GitHub repository so the AI assistant can see recent commits and understand code changes.
              </p>
              <div className="gh-form-row">
                <input
                  placeholder="Owner (e.g. adaozcan05)"
                  value={repoOwner}
                  onChange={(e) => setRepoOwner(e.target.value)}
                  required
                />
                <span className="gh-slash">/</span>
                <input
                  placeholder="Repository name"
                  value={repoName}
                  onChange={(e) => setRepoName(e.target.value)}
                  required
                />
              </div>
              <input
                type="password"
                placeholder="Personal Access Token"
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                required
              />
              <p className="gh-token-help">
                Create a fine-grained token at GitHub Settings &gt; Developer settings &gt; Personal access tokens with repository read access.
              </p>
              <button type="submit" className="gh-btn gh-btn-primary" disabled={connecting}>
                {connecting ? "Connecting..." : "Connect Repository"}
              </button>
            </form>
          ) : (
            <p className="gh-help-text">No GitHub repository connected. Ask a project admin to set one up.</p>
          )}

          {error && <p className="gh-error">{error}</p>}
          {success && <p className="gh-success">{success}</p>}
        </div>
      </div>
    </>
  );
}
