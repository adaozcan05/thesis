import { useEffect, useRef, useState } from "react";

const FEATURES = [
  {
    icon: "📈",
    color: "#34d399",
    glow: "rgba(52,211,153,0.15)",
    tag: "Pitches",
    title: "Every Idea, From Ticker to Vote",
    desc: "Each stock idea gets a home: ticker, long or short view, and a pipeline from first idea through research and voting to the portfolio.",
  },
  {
    icon: "🧠",
    color: "#818cf8",
    glow: "rgba(129,140,248,0.18)",
    tag: "AI Analyst",
    title: "A Memo Drafted From Your Research",
    desc: "The AI reads your team's notes, docs and discussions, then drafts the thesis, risks, catalysts and valuation. You edit, it never invents numbers.",
  },
  {
    icon: "🗂️",
    color: "#facc15",
    glow: "rgba(250,204,21,0.13)",
    tag: "Research",
    title: "All the Work Behind the Call",
    desc: "Earnings notes, model write-ups, quick observations and task splits live next to the pitch, so the reasoning behind every decision is on record.",
  },
  {
    icon: "👥",
    color: "#fb923c",
    glow: "rgba(251,146,60,0.15)",
    tag: "Team",
    title: "Built for the Whole Club",
    desc: "Invite analysts, PMs and the committee. Roles control who can edit and who can only read, and the AI respects what each person can see.",
  },
];

const STEPS = [
  {
    num: "01",
    icon: "🏛️",
    title: "Set up your fund",
    desc: "Create a workspace for your investment club or research team and invite your analysts.",
  },
  {
    num: "02",
    icon: "🔎",
    title: "Pitch a stock",
    desc: "Add a ticker and your view. The team splits the research and collects notes, filings and model outputs in one place.",
  },
  {
    num: "03",
    icon: "✨",
    title: "Pressure-test, then vote",
    desc: "The AI drafts the memo from your research and flags what's missing. Move the pitch to a vote, and track approved names in the portfolio.",
  },
];

const USE_CASES = [
  {
    icon: "🎓",
    label: "Student investment clubs",
    desc: "Run your pitch pipeline in one place, and keep a record of every call the club has made, right or wrong.",
  },
  {
    icon: "📊",
    label: "Student-managed funds",
    desc: "Give the investment committee a consistent memo for every name, with the research behind it one click away.",
  },
  {
    icon: "🏆",
    label: "Stock pitch competitions",
    desc: "Split the work across your team, keep the thesis tight, and let the AI find the holes before the judges do.",
  },
  {
    icon: "🔬",
    label: "Equity research teams",
    desc: "Coverage notes, earnings takeaways and valuation work for every name, searchable and shared.",
  },
];

// Full-page fixed particle background
function ParticleCanvas() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");

    let animId;
    const particles = [];

    const dpr = window.devicePixelRatio || 1;

    const resize = () => {
      const w = canvas.parentElement?.offsetWidth || window.innerWidth;
      const h = canvas.parentElement?.offsetHeight || window.innerHeight;
      // Set CSS size so the element fills the parent
      canvas.style.width  = w + "px";
      canvas.style.height = h + "px";
      // Set pixel buffer size (scaled for sharpness on retina)
      canvas.width  = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      // Scale context so coordinates are in CSS pixels
      ctx.scale(dpr, dpr);
    };

    // Logical (CSS) pixel dimensions for particle math
    const logW = () => parseInt(canvas.style.width)  || canvas.width;
    const logH = () => parseInt(canvas.style.height) || canvas.height;

    const rand = (min, max) => Math.random() * (max - min) + min;

    const init = () => {
      const w = logW(), h = logH();
      // Density: ~1 dot per 8000px²
      const count = Math.round((w * h) / 8000);
      particles.length = 0;
      for (let i = 0; i < count; i++) {
        particles.push({
          x: rand(0, w),
          y: rand(0, h),
          r: rand(0.7, 2.1),
          vx: rand(-0.14, 0.14),
          vy: rand(-0.14, 0.14),
          opacity: rand(0.2, 0.7),
          pulse: rand(0, Math.PI * 2),
          pulseSpeed: rand(0.007, 0.02),
        });
      }
    };

    const draw = () => {
      const w = logW(), h = logH();
      ctx.clearRect(0, 0, w, h);
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.pulse += p.pulseSpeed;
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

    const ro = new ResizeObserver(() => { resize(); init(); /* ctx.scale already called inside resize */ });
    ro.observe(canvas.parentElement);
    resize();
    init();
    draw();

    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} className="lp-particle-canvas" aria-hidden="true" />;
}

export default function LandingPage({ onLogin, onRegister }) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 50);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const scrollTo = (id) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="lp-page">
      {/* Full-page particle background — fixed, behind everything */}
      <ParticleCanvas />

      {/* ── Nav ── */}
      <nav className={`lp-nav${scrolled ? " lp-nav--scrolled" : ""}`}>
        <div className="lp-nav-logo">
          <span className="lp-logo-mark">PB</span>
          <span className="lp-logo-name">Project Brain</span>
        </div>

        <div className="lp-nav-links">
          <button className="lp-nav-link" onClick={() => scrollTo("features")}>Features</button>
          <button className="lp-nav-link" onClick={() => scrollTo("how")}>How it works</button>
        </div>

        <div className="lp-nav-actions">
          <button className="lp-btn-ghost" onClick={onLogin}>Log in</button>
          <button className="lp-btn-primary" onClick={onRegister}>Sign up free</button>
        </div>
      </nav>

      {/* ── Hero ── */}
      <section className="lp-hero">
        <div className="lp-hero-inner">
          <div className="lp-hero-badge">Free for student investment clubs</div>
          <h1 className="lp-hero-title">
            Pitch better stocks,<br />
            <span className="lp-hero-accent">together</span>
          </h1>
          <p className="lp-hero-sub">
            Project Brain is the research workspace for investment clubs. Collect your team&apos;s research on every stock idea, let the AI draft the thesis, risks and catalysts, and take each pitch from idea to vote to portfolio.
          </p>
          <div className="lp-hero-btns">
            <button className="lp-btn-primary lp-btn-lg" onClick={onRegister}>
              Start for free &rarr;
            </button>
            <button className="lp-btn-ghost lp-btn-lg" onClick={onLogin}>
              Log in
            </button>
          </div>
          <p className="lp-hero-footnote">No credit card required &bull; Free for student teams</p>
        </div>
        <div className="lp-hero-blob" aria-hidden="true" />
      </section>

      {/* ── Social proof strip ── */}
      <section className="lp-proof-strip">
        <div className="lp-proof-inner">
          <span className="lp-proof-label">Built for</span>
          <div className="lp-proof-logos">
            <span className="lp-proof-logo-item">Investment clubs</span>
            <span className="lp-proof-divider">&bull;</span>
            <span className="lp-proof-logo-item">Student-managed funds</span>
            <span className="lp-proof-divider">&bull;</span>
            <span className="lp-proof-logo-item">Pitch competitions</span>
            <span className="lp-proof-divider">&bull;</span>
            <span className="lp-proof-logo-item">Equity research</span>
          </div>
        </div>
      </section>

      {/* ── Features ── */}
      <section className="lp-features" id="features">
        <div className="lp-section-inner">
          <div className="lp-section-header">
            <div className="lp-section-eyebrow">Features</div>
            <h2 className="lp-section-title">From first idea<br />to investment decision</h2>
            <p className="lp-section-sub">Built for teams who want their calls backed by research, not vibes.</p>
          </div>
          <div className="lp-feature-grid">
            {FEATURES.map((f, i) => (
              <div key={i} className="lp-feature-card" style={{"--card-glow": f.glow, "--card-color": f.color}}>
                <div className="lp-feature-card-top">
                  <div className="lp-feature-icon-wrap" style={{background: f.glow}}>
                    <span className="lp-feature-icon">{f.icon}</span>
                  </div>
                  <span className="lp-feature-tag" style={{color: f.color, background: f.glow}}>{f.tag}</span>
                </div>
                <h3 className="lp-feature-title">{f.title}</h3>
                <p className="lp-feature-desc">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Big statement ── */}
      <section className="lp-statement">
        <div className="lp-statement-inner">
          <p className="lp-statement-quote">
            &ldquo;A good pitch isn&apos;t one person&apos;s hunch. It&apos;s a team&apos;s research, argued over, written down, and voted on. Project Brain keeps all of it in one place.&rdquo;
          </p>
        </div>
      </section>

      {/* ── How it works ── */}
      <section className="lp-how" id="how">
        <div className="lp-section-inner">
          <div className="lp-section-header">
            <div className="lp-section-eyebrow">How it works</div>
            <h2 className="lp-section-title">How a pitch comes together</h2>
            <p className="lp-section-sub">Your team does the thinking. The AI keeps the memo honest and up to date.</p>
          </div>
          <div className="lp-steps">
            {STEPS.map((s, i) => (
              <div key={i} className="lp-step">
                <div className="lp-step-icon-wrap">
                  <span className="lp-step-icon">{s.icon}</span>
                  <div className="lp-step-num-badge">{s.num}</div>
                </div>
                {i < STEPS.length - 1 && <div className="lp-step-connector" aria-hidden="true" />}
                <h3 className="lp-step-title">{s.title}</h3>
                <p className="lp-step-desc">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Use cases ── */}
      <section className="lp-usecases">
        <div className="lp-section-inner">
          <div className="lp-section-header">
            <div className="lp-section-eyebrow">Use cases</div>
            <h2 className="lp-section-title">Made for teams that invest together</h2>
          </div>
          <div className="lp-usecase-grid">
            {USE_CASES.map((u, i) => (
              <div key={i} className="lp-usecase-card">
                <div className="lp-usecase-icon">{u.icon}</div>
                <div className="lp-usecase-label">{u.label}</div>
                <p className="lp-usecase-desc">{u.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA Banner ── */}
      <section className="lp-cta-banner">
        <div className="lp-cta-eyebrow">Get started today</div>
        <h2 className="lp-cta-title">Bring your next pitch here.</h2>
        <p className="lp-cta-sub">Set up your fund in a minute, invite your analysts, and put your first ticker on the table.</p>
        <button className="lp-btn-white lp-btn-lg" onClick={onRegister}>
          Create your free account &rarr;
        </button>
      </section>

      {/* ── Footer ── */}
      <footer className="lp-footer">
        <div className="lp-footer-inner">
          <div className="lp-footer-logo">
            <span className="lp-logo-mark lp-logo-mark--sm">PB</span>
            <span className="lp-logo-name">Project Brain</span>
          </div>
          <p className="lp-footer-copy">&copy; {new Date().getFullYear()} Project Brain. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}
