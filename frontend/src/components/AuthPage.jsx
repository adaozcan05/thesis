import { useEffect, useState } from "react";
import { api, BASE } from "../api";

const GoogleIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
  </svg>
);

const GitHubIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path fill="currentColor" d="M12 2C6.477 2 2 6.477 2 12c0 4.42 2.865 8.17 6.839 9.49.5.092.682-.217.682-.482 0-.237-.008-.866-.013-1.7-2.782.604-3.369-1.34-3.369-1.34-.454-1.156-1.11-1.464-1.11-1.464-.908-.62.069-.608.069-.608 1.003.07 1.531 1.03 1.531 1.03.892 1.529 2.341 1.087 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.11-4.555-4.943 0-1.091.39-1.984 1.029-2.683-.103-.253-.446-1.27.098-2.647 0 0 .84-.269 2.75 1.025A9.578 9.578 0 0 1 12 6.836c.85.004 1.705.114 2.504.336 1.909-1.294 2.747-1.025 2.747-1.025.546 1.377.203 2.394.1 2.647.64.699 1.028 1.592 1.028 2.683 0 3.842-2.339 4.687-4.566 4.935.359.309.678.919.678 1.852 0 1.336-.012 2.415-.012 2.743 0 .267.18.578.688.48C19.138 20.167 22 16.418 22 12c0-5.523-4.477-10-10-10z" />
  </svg>
);

const TITLES = {
  login: "Log in",
  register: "Create an account",
  forgot: "Reset your password",
  reset: "Choose a new password",
};

const SUBMIT = {
  login: "Log in",
  register: "Create account",
  forgot: "Send reset link",
  reset: "Set new password",
};

export default function AuthPage({ onLogin, onBack, initialMode = "login" }) {
  const resetToken = new URLSearchParams(window.location.search).get("reset_token");
  const [mode, setMode] = useState(resetToken ? "reset" : initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [loading, setLoading] = useState(false);
  const [providers, setProviders] = useState({});

  useEffect(() => {
    api.getAuthProviders().then(setProviders).catch(() => {});
  }, []);

  const switchMode = (next) => {
    setMode(next);
    setError(null);
    setNotice(null);
    setPassword("");
    setRepeat("");
  };

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if ((mode === "register" || mode === "reset") && password !== repeat) {
      setError("The passwords don't match.");
      return;
    }
    setLoading(true);
    try {
      if (mode === "login") {
        await api.login(email.trim(), password);
        onLogin();
      } else if (mode === "register") {
        await api.register(email.trim(), password, name.trim() || undefined);
        onLogin();
      } else if (mode === "forgot") {
        await api.forgotPassword(email.trim());
        setNotice("If that email has an account, a reset link is on its way. It works for an hour.");
      } else {
        await api.resetPassword(resetToken, password);
        // Drop the token from the address bar so it isn't left in history
        window.history.replaceState({}, "", window.location.pathname);
        switchMode("login");
        setNotice("Password changed. You can log in now.");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const signIn = mode === "login" || mode === "register";
  const oauth = signIn && (providers.google || providers.github);

  return (
    <div className="auth">
      <div className="auth-panel">
        <button className="wordmark wordmark-link" onClick={onBack}>Thesis</button>

        <div className="auth-form-wrap">
          <h1>{TITLES[mode]}</h1>
          {signIn && (
            <p className="muted">
              {mode === "login" ? "New to Thesis? " : "Already have an account? "}
              <button className="link" onClick={() => switchMode(mode === "login" ? "register" : "login")}>
                {mode === "login" ? "Create an account" : "Log in"}
              </button>
            </p>
          )}
          {mode === "forgot" && <p className="muted">Enter your email and we&apos;ll send you a link to set a new password.</p>}

          {notice && <p className="form-success">{notice}</p>}

          {oauth && (
            <>
              <div className="oauth">
                {providers.google && <a className="btn btn-block" href={`${BASE}/auth/google`}><GoogleIcon /> Continue with Google</a>}
                {providers.github && <a className="btn btn-block" href={`${BASE}/auth/github`}><GitHubIcon /> Continue with GitHub</a>}
              </div>
              <p className="rule-text"><span>or with email</span></p>
            </>
          )}

          <form className="stack-form" onSubmit={submit}>
            {mode === "register" && (
              <label className="field">
                <span>Name</span>
                <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" autoFocus />
              </label>
            )}
            {mode !== "reset" && (
              <label className="field">
                <span>Email</span>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required
                  autoFocus={mode !== "register"} />
              </label>
            )}
            {mode !== "forgot" && (
              <label className="field">
                <span className="field-label-row">
                  {mode === "reset" ? "New password" : "Password"}
                  {mode === "login" && <button type="button" className="link" onClick={() => switchMode("forgot")}>Forgot it?</button>}
                </span>
                <span className="password">
                  <input type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)}
                    required minLength={mode === "login" ? 1 : 8} autoFocus={mode === "reset"}
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    placeholder={mode === "login" ? "" : "At least 8 characters"} />
                  <button type="button" className="link" onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}>
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </span>
              </label>
            )}
            {(mode === "register" || mode === "reset") && (
              <label className="field">
                <span>Repeat password</span>
                <input type={showPassword ? "text" : "password"} value={repeat} onChange={(e) => setRepeat(e.target.value)}
                  required autoComplete="new-password" />
              </label>
            )}
            {error && <p className="form-error">{error}</p>}
            <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={loading}>
              {loading ? "One moment…" : SUBMIT[mode]}
            </button>
          </form>

          {!signIn && <button className="link" onClick={() => switchMode("login")}>Back to log in</button>}
        </div>
      </div>

      <aside className="auth-aside" aria-hidden="true">
        <blockquote>
          A pitch is only as good as the argument against it.
        </blockquote>
        <p>Research, memo, committee vote and portfolio, in one place for your investment club.</p>
      </aside>
    </div>
  );
}
