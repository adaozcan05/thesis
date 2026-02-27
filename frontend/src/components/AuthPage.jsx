import { useState, useRef, useEffect } from "react";
import { api } from "../api";

const API_BASE = "http://localhost:8000";

const FEATURES = [
  {
    icon: "🧠",
    title: "AI with Full Context",
    desc: "AI that knows your entire project — across threads, channels, and conversations.",
  },
  {
    icon: "🔀",
    title: "Organized by Threads",
    desc: "Split your project into topics. Each thread has its own AI chats and note channels.",
  },
  {
    icon: "👥",
    title: "Real-time Collaboration",
    desc: "Invite team members, share projects, and work together with shared AI context.",
  },
  {
    icon: "💡",
    title: "Auto-extracted Insights",
    desc: "Decisions, open questions, key facts, and contradictions — detected automatically.",
  },
];

export default function AuthPage({ onLogin }) {
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [providers, setProviders] = useState({ google: false, github: false });
  const formRef = useRef(null);

  useEffect(() => {
    api.getAuthProviders().then(setProviders).catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setLoading(true);
    setError(null);
    try {
      if (isRegister) {
        await api.register(email.trim(), password);
      } else {
        await api.login(email.trim(), password);
      }
      onLogin();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const scrollToForm = () => {
    formRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="landing">
      {/* Hero */}
      <section className="landing-hero">
        <h1 className="landing-title">
          <span className="logo-accent">P</span>roject Brain
        </h1>
        <p className="landing-tagline">
          The AI-powered workspace where your projects think with you.
        </p>
        <p className="landing-desc">
          Organize projects into threads, collaborate with your team, and let AI keep track of everything — decisions, questions, facts, and contradictions — so nothing gets lost.
        </p>
        <div className="landing-cta">
          <button className="landing-cta-btn" onClick={scrollToForm}>
            Get Started Free
          </button>
        </div>
      </section>

      {/* Features */}
      <section className="landing-features">
        {FEATURES.map((f, i) => (
          <div key={i} className="feature-card">
            <div className="feature-icon">{f.icon}</div>
            <h3 className="feature-title">{f.title}</h3>
            <p className="feature-desc">{f.desc}</p>
          </div>
        ))}
      </section>

      {/* Auth Form */}
      <section className="landing-auth" ref={formRef}>
        <div className="auth-card">
          <h2 className="auth-title">
            {isRegister ? "Create your account" : "Welcome back"}
          </h2>
          <p className="auth-subtitle">
            {isRegister ? "Start organizing your projects with AI" : "Sign in to your workspace"}
          </p>
          {/* OAuth buttons */}
          {(providers.google || providers.github) && (
            <div className="oauth-buttons">
              {providers.google && (
                <a href={`${API_BASE}/auth/google`} className="oauth-btn oauth-google">
                  <svg viewBox="0 0 24 24" width="20" height="20"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>
                  Continue with Google
                </a>
              )}
              {providers.github && (
                <a href={`${API_BASE}/auth/github`} className="oauth-btn oauth-github">
                  <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M12 2C6.477 2 2 6.477 2 12c0 4.42 2.865 8.17 6.839 9.49.5.092.682-.217.682-.482 0-.237-.008-.866-.013-1.7-2.782.604-3.369-1.34-3.369-1.34-.454-1.156-1.11-1.464-1.11-1.464-.908-.62.069-.608.069-.608 1.003.07 1.531 1.03 1.531 1.03.892 1.529 2.341 1.087 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.11-4.555-4.943 0-1.091.39-1.984 1.029-2.683-.103-.253-.446-1.27.098-2.647 0 0 .84-.269 2.75 1.025A9.578 9.578 0 0 1 12 6.836c.85.004 1.705.114 2.504.336 1.909-1.294 2.747-1.025 2.747-1.025.546 1.377.203 2.394.1 2.647.64.699 1.028 1.592 1.028 2.683 0 3.842-2.339 4.687-4.566 4.935.359.309.678.919.678 1.852 0 1.336-.012 2.415-.012 2.743 0 .267.18.578.688.48C19.138 20.167 22 16.418 22 12c0-5.523-4.477-10-10-10z"/></svg>
                  Continue with GitHub
                </a>
              )}
              <div className="oauth-divider">
                <span>or</span>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="auth-form">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              required
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isRegister ? "Password (min 8 chars)" : "Password"}
              required
              minLength={isRegister ? 8 : 1}
            />
            {error && <p className="auth-error">{error}</p>}
            <button type="submit" disabled={loading}>
              {loading ? "..." : isRegister ? "Create Account" : "Log In"}
            </button>
          </form>
          <p className="auth-switch">
            {isRegister ? "Already have an account?" : "Don't have an account?"}{" "}
            <button
              className="auth-switch-btn"
              onClick={() => {
                setIsRegister(!isRegister);
                setError(null);
              }}
            >
              {isRegister ? "Log in" : "Sign up"}
            </button>
          </p>
        </div>
      </section>

      <footer className="landing-footer">
        <p>Project Brain — AI-powered project management for teams.</p>
      </footer>
    </div>
  );
}
