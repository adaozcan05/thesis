import { useState, useRef } from "react";
import { api } from "../api";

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
  const formRef = useRef(null);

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
