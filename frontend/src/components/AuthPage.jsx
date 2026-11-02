import { useState, useEffect, useRef } from "react";
import { api, BASE as API_BASE } from "../api";


const GoogleIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"/>
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
  </svg>
);

const GitHubIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path fill="currentColor" d="M12 2C6.477 2 2 6.477 2 12c0 4.42 2.865 8.17 6.839 9.49.5.092.682-.217.682-.482 0-.237-.008-.866-.013-1.7-2.782.604-3.369-1.34-3.369-1.34-.454-1.156-1.11-1.464-1.11-1.464-.908-.62.069-.608.069-.608 1.003.07 1.531 1.03 1.531 1.03.892 1.529 2.341 1.087 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.11-4.555-4.943 0-1.091.39-1.984 1.029-2.683-.103-.253-.446-1.27.098-2.647 0 0 .84-.269 2.75 1.025A9.578 9.578 0 0 1 12 6.836c.85.004 1.705.114 2.504.336 1.909-1.294 2.747-1.025 2.747-1.025.546 1.377.203 2.394.1 2.647.64.699 1.028 1.592 1.028 2.683 0 3.842-2.339 4.687-4.566 4.935.359.309.678.919.678 1.852 0 1.336-.012 2.415-.012 2.743 0 .267.18.578.688.48C19.138 20.167 22 16.418 22 12c0-5.523-4.477-10-10-10z"/>
  </svg>
);

const MicrosoftIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path fill="#F25022" d="M1 1h10v10H1z"/>
    <path fill="#00A4EF" d="M13 1h10v10H13z"/>
    <path fill="#7FBA00" d="M1 13h10v10H1z"/>
    <path fill="#FFB900" d="M13 13h10v10H13z"/>
  </svg>
);

function AuthParticleCanvas() {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let animId;
    const particles = [];
    const dpr = window.devicePixelRatio || 1;

    const resize = () => {
      const w = window.innerWidth, h = window.innerHeight;
      canvas.style.width  = w + "px";
      canvas.style.height = h + "px";
      canvas.width  = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.scale(dpr, dpr);
    };

    const logW = () => parseInt(canvas.style.width)  || canvas.width;
    const logH = () => parseInt(canvas.style.height) || canvas.height;
    const rand  = (a, b) => Math.random() * (b - a) + a;

    const init = () => {
      const w = logW(), h = logH();
      const count = Math.round((w * h) / 8000);
      particles.length = 0;
      for (let i = 0; i < count; i++) {
        particles.push({
          x: rand(0, w), y: rand(0, h),
          r: rand(0.6, 2.0),
          vx: rand(-0.13, 0.13), vy: rand(-0.13, 0.13),
          opacity: rand(0.18, 0.65),
          pulse: rand(0, Math.PI * 2), pulseSpeed: rand(0.007, 0.02),
        });
      }
    };

    const draw = () => {
      const w = logW(), h = logH();
      ctx.clearRect(0, 0, w, h);
      for (const p of particles) {
        p.x += p.vx; p.y += p.vy; p.pulse += p.pulseSpeed;
        if (p.x < -4) p.x = w + 4;
        if (p.x > w + 4) p.x = -4;
        if (p.y < -4) p.y = h + 4;
        if (p.y > h + 4) p.y = -4;
        const alpha = p.opacity * (0.7 + 0.3 * Math.sin(p.pulse));
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
        ctx.fill();
      }
      animId = requestAnimationFrame(draw);
    };

    const onResize = () => { resize(); init(); };
    window.addEventListener("resize", onResize);
    resize(); init(); draw();
    return () => { cancelAnimationFrame(animId); window.removeEventListener("resize", onResize); };
  }, []);
  return <canvas ref={canvasRef} className="auth-particle-canvas" aria-hidden="true" />;
}

export default function AuthPage({ onLogin, onBack, initialMode = "login" }) {
  const [mode, setMode] = useState(initialMode);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);
  const [loading, setLoading] = useState(false);
  const [providers, setProviders] = useState({ google: false, github: false });

  useEffect(() => {
    api.getAuthProviders().then(setProviders).catch(() => {});
    const params = new URLSearchParams(window.location.search);
    const t = params.get("reset_token");
    if (t) { setResetToken(t); setMode("reset"); }
  }, []);

  const switchMode = (newMode) => {
    setMode(newMode);
    setError(null);
    setSuccessMsg(null);
    setPassword("");
    setConfirmPassword("");
    setFullName("");
    setAgreedToTerms(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    if (mode === "register") {
      if (password !== confirmPassword) { setError("Passwords don't match"); return; }
      if (!agreedToTerms) { setError("Please agree to the Terms of Service to continue"); return; }
    }
    if (mode === "reset" && password !== confirmPassword) {
      setError("Passwords don't match"); return;
    }
    setLoading(true);
    try {
      if (mode === "login") {
        await api.login(email.trim(), password);
        onLogin();
      } else if (mode === "register") {
        await api.register(email.trim(), password, fullName.trim() || undefined);
        onLogin();
      } else if (mode === "forgot") {
        await api.forgotPassword(email.trim());
        setSuccessMsg("If that email is registered, we've sent a reset link. It works for 1 hour.");
      } else if (mode === "reset") {
        await api.resetPassword(resetToken, password);
        // Drop the token from the address bar so it isn't left in history
        window.history.replaceState({}, "", window.location.pathname);
        switchMode("login");
        setSuccessMsg("Password reset! You can now log in."); // after switchMode, which clears messages
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const isAuthMode = mode === "login" || mode === "register";

  return (
    <div className="auth-layout">
      <AuthParticleCanvas />

      <div className="auth-form-side">
        {/* Logo */}
        <div className="auth-form-logo">
          <span className="auth-form-logo-mark">T</span>
          <span className="auth-form-logo-name">Thesis</span>
        </div>

        <div className="auth-box">
          {/* Back button */}
          {!isAuthMode ? (
            <button className="auth-back-btn" onClick={() => switchMode("login")}>← Back to log in</button>
          ) : onBack ? (
            <button className="auth-back-btn" onClick={onBack}>← Back to home</button>
          ) : null}

          {/* Tab switcher */}
          {isAuthMode && (
            <div className="auth-tabs">
              <button className={`auth-tab-btn ${mode === "login" ? "active" : ""}`} onClick={() => switchMode("login")}>
                Log in
              </button>
              <button className={`auth-tab-btn ${mode === "register" ? "active" : ""}`} onClick={() => switchMode("register")}>
                Sign up
              </button>
            </div>
          )}

          <p className="auth-box-subtitle">
            {mode === "login" && "Welcome back — sign in to continue"}
            {mode === "register" && "Create your free account"}
            {mode === "forgot" && "Enter your email to reset your password"}
            {mode === "reset" && "Choose a new password"}
          </p>

          {successMsg && <p className="auth-success">{successMsg}</p>}

          {/* Social sign-in */}
          {isAuthMode && (
            <div className="oauth-buttons">
              {providers.google ? (
                <a href={`${API_BASE}/auth/google`} className="oauth-btn oauth-google">
                  <GoogleIcon />Continue with Google
                </a>
              ) : (
                <button className="oauth-btn oauth-google oauth-btn--disabled" disabled>
                  <GoogleIcon />Continue with Google
                </button>
              )}
              {providers.github ? (
                <a href={`${API_BASE}/auth/github`} className="oauth-btn oauth-github">
                  <GitHubIcon />Continue with GitHub
                </a>
              ) : (
                <button className="oauth-btn oauth-github oauth-btn--disabled" disabled>
                  <GitHubIcon />Continue with GitHub
                </button>
              )}
              <button className="oauth-btn oauth-microsoft oauth-btn--disabled" disabled>
                <MicrosoftIcon />Continue with Microsoft
                <span className="oauth-soon-badge">Soon</span>
              </button>
            </div>
          )}

          {isAuthMode && (
            <div className="oauth-divider"><span>or continue with email</span></div>
          )}

          <form onSubmit={handleSubmit} className="auth-form">
            {mode === "register" && (
              <div className="auth-field">
                <label className="auth-label">Full name</label>
                <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)}
                  placeholder="Jane Smith" autoComplete="name" autoFocus />
              </div>
            )}

            {mode !== "reset" && (
              <div className="auth-field">
                <label className="auth-label">Email address</label>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com" required
                  autoFocus={mode === "login" || mode === "forgot"} autoComplete="email" />
              </div>
            )}

            {mode === "reset" && (
              <div className="auth-field">
                <label className="auth-label">Reset token</label>
                <input type="text" value={resetToken} onChange={(e) => setResetToken(e.target.value)}
                  placeholder="Paste your reset token" required autoFocus />
              </div>
            )}

            {mode !== "forgot" && (
              <div className="auth-field">
                <div className="auth-label-row">
                  <label className="auth-label">{mode === "reset" ? "New password" : "Password"}</label>
                  {mode === "login" && (
                    <button type="button" className="auth-forgot-inline" onClick={() => switchMode("forgot")}>
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="auth-password-wrap">
                  <input type={showPassword ? "text" : "password"} value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === "login" ? "Your password" : "Min. 8 characters"}
                    required minLength={mode === "login" ? 1 : 8}
                    autoComplete={mode === "login" ? "current-password" : "new-password"} />
                  <button type="button" className="auth-show-pw" onClick={() => setShowPassword(v => !v)} tabIndex={-1}>
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
              </div>
            )}

            {(mode === "register" || mode === "reset") && (
              <div className="auth-field">
                <label className="auth-label">Confirm password</label>
                <input type={showPassword ? "text" : "password"} value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat password" required autoComplete="new-password" />
              </div>
            )}

            {mode === "register" && (
              <label className="auth-terms">
                <input type="checkbox" checked={agreedToTerms} onChange={(e) => setAgreedToTerms(e.target.checked)} />
                <span>
                  I agree to the <button type="button" className="auth-link">Terms of Service</button> and{" "}
                  <button type="button" className="auth-link">Privacy Policy</button>
                </span>
              </label>
            )}

            {error && <p className="auth-error">{error}</p>}

            <button type="submit" className="auth-submit-btn" disabled={loading}>
              {loading ? <span className="auth-spinner" /> : {
                login: "Log in",
                register: "Create account →",
                forgot: "Send reset link",
                reset: "Reset password",
              }[mode]}
            </button>
          </form>

          {!isAuthMode && (
            <p className="auth-switch" style={{textAlign: "center", marginTop: "16px"}}>
              Remembered your password?{" "}
              <button className="auth-switch-btn" onClick={() => switchMode("login")}>Log in</button>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
