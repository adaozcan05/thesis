import { useEffect, useRef, useState } from "react";

const FEATURES = [
  {
    icon: "🧠",
    color: "#818cf8",
    glow: "rgba(129,140,248,0.18)",
    tag: "AI Memory",
    title: "Context That Never Forgets",
    desc: "Your AI reads every message, doc, and decision across all threads. Ask anything — it already knows the full story of your project.",
  },
  {
    icon: "🔀",
    color: "#34d399",
    glow: "rgba(52,211,153,0.15)",
    tag: "Organize",
    title: "Threads for Every Initiative",
    desc: "Break complex work into focused threads. Each thread has its own AI chat, notes, tasks, and context — no more jumping between tabs.",
  },
  {
    icon: "✨",
    color: "#facc15",
    glow: "rgba(250,204,21,0.13)",
    tag: "Auto-Insights",
    title: "Signals Surface Automatically",
    desc: "Decisions, open questions, key facts, and blockers are extracted in real time — without anyone having to tag or summarize anything.",
  },
  {
    icon: "👥",
    color: "#fb923c",
    glow: "rgba(251,146,60,0.15)",
    tag: "Team",
    title: "Shared AI for the Whole Team",
    desc: "Invite teammates and give everyone access to the same intelligent memory. Your team's collective knowledge, always up to date.",
  },
];

const STEPS = [
  {
    num: "01",
    icon: "📁",
    title: "Create a project",
    desc: "Set up a workspace for any initiative — a product launch, a research effort, a client engagement. Add context and invite your team.",
  },
  {
    num: "02",
    icon: "💬",
    title: "Work in threads",
    desc: "Break your project into focused threads. Each one has its own AI assistant that remembers everything discussed inside it.",
  },
  {
    num: "03",
    icon: "✨",
    title: "Let AI do the heavy lifting",
    desc: "Ask the AI about anything in your project. It reads across all threads and surfaces decisions, blockers, and open questions automatically.",
  },
];

const USE_CASES = [
  {
    icon: "🚀",
    label: "Product Teams",
    desc: "Keep specs, decisions, and feedback in one place — with an AI that can answer any question about your roadmap.",
  },
  {
    icon: "🔬",
    label: "Research",
    desc: "Synthesize notes, papers, and findings across sessions. Your AI remembers every source you've reviewed.",
  },
  {
    icon: "💼",
    label: "Client Work",
    desc: "Manage briefs, feedback threads, and deliverables per client. Never lose context between meetings.",
  },
  {
    icon: "⚙️",
    label: "Engineering",
    desc: "Track architecture decisions, incident threads, and planning docs. AI answers questions across all of them.",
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
          <button className="lp-nav-link" onClick={() => scrollTo("pricing")}>Pricing</button>
        </div>

        <div className="lp-nav-actions">
          <button className="lp-btn-ghost" onClick={onLogin}>Log in</button>
          <button className="lp-btn-primary" onClick={onRegister}>Sign up free</button>
        </div>
      </nav>

      {/* ── Hero ── */}
      <section className="lp-hero">
        <div className="lp-hero-inner">
          <div className="lp-hero-badge">Now in beta &mdash; free to use</div>
          <h1 className="lp-hero-title">
            The AI that knows<br />
            <span className="lp-hero-accent">your entire project</span>
          </h1>
          <p className="lp-hero-sub">
            Project Brain brings AI chat, threaded discussions, documents, and tasks together in one workspace &mdash; with a shared memory that never loses context between sessions, teammates, or threads.
          </p>
          <div className="lp-hero-btns">
            <button className="lp-btn-primary lp-btn-lg" onClick={onRegister}>
              Start for free &rarr;
            </button>
            <button className="lp-btn-ghost lp-btn-lg" onClick={onLogin}>
              Log in
            </button>
          </div>
          <p className="lp-hero-footnote">No credit card required &bull; Free during beta</p>
        </div>
        <div className="lp-hero-blob" aria-hidden="true" />
      </section>

      {/* ── Social proof strip ── */}
      <section className="lp-proof-strip">
        <div className="lp-proof-inner">
          <span className="lp-proof-label">Built for</span>
          <div className="lp-proof-logos">
            <span className="lp-proof-logo-item">Startups</span>
            <span className="lp-proof-divider">&bull;</span>
            <span className="lp-proof-logo-item">Agencies</span>
            <span className="lp-proof-divider">&bull;</span>
            <span className="lp-proof-logo-item">Research labs</span>
            <span className="lp-proof-divider">&bull;</span>
            <span className="lp-proof-logo-item">Freelancers</span>
            <span className="lp-proof-divider">&bull;</span>
            <span className="lp-proof-logo-item">Product teams</span>
          </div>
        </div>
      </section>

      {/* ── Features ── */}
      <section className="lp-features" id="features">
        <div className="lp-section-inner">
          <div className="lp-section-header">
            <div className="lp-section-eyebrow">Features</div>
            <h2 className="lp-section-title">Everything your team needs<br />to stay aligned</h2>
            <p className="lp-section-sub">Built for teams that think deeply, move fast, and can&apos;t afford to lose context.</p>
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
            &ldquo;Your team generates thousands of messages, decisions, and documents. Project Brain makes it all instantly queryable &mdash; so nothing ever gets lost in the noise.&rdquo;
          </p>
        </div>
      </section>

      {/* ── How it works ── */}
      <section className="lp-how" id="how">
        <div className="lp-section-inner">
          <div className="lp-section-header">
            <div className="lp-section-eyebrow">How it works</div>
            <h2 className="lp-section-title">Up and running in minutes</h2>
            <p className="lp-section-sub">No complicated setup. Just create a project and start working — the AI takes care of the rest.</p>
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
            <h2 className="lp-section-title">Built for any kind of knowledge work</h2>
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

      {/* ── Pricing ── */}
      <section className="lp-pricing" id="pricing">
        <div className="lp-pricing-inner">
          <div className="lp-section-header">
            <div className="lp-section-eyebrow">Pricing</div>
            <h2 className="lp-pricing-headline">Plans That Adapt<br />To Your Needs</h2>
            <p className="lp-pricing-sub">All plans include AI chat, project threads, documents, tasks, and team collaboration.<br />Pricing is based on AI usage and team size.</p>
          </div>

          <div className="lp-pricing-cards">

            {/* Free */}
            <div className="lp-price-card">
              <div className="lp-price-tier">Free</div>
              <div className="lp-price-amount">
                <span className="lp-price-num">$0</span>
                <span className="lp-price-period">forever</span>
              </div>
              <p className="lp-price-tagline">For individuals who want to try out Project Brain for personal projects.</p>
              <div className="lp-price-divider" />
              <ul className="lp-price-perks">
                <li><span className="lp-perk-check">✓</span>3 projects</li>
                <li><span className="lp-perk-check">✓</span>50 AI messages / month</li>
                <li><span className="lp-perk-check">✓</span>1 GB storage</li>
                <li><span className="lp-perk-check">✓</span>Threads, tasks &amp; docs</li>
                <li><span className="lp-perk-check">✓</span>1 team member</li>
              </ul>
              <button className="lp-price-btn lp-price-btn--ghost" onClick={onRegister}>Get started</button>
            </div>

            {/* Starter */}
            <div className="lp-price-card">
              <div className="lp-price-tier">Starter</div>
              <div className="lp-price-amount">
                <span className="lp-price-num">$12</span>
                <span className="lp-price-period">/ month</span>
              </div>
              <p className="lp-price-tagline">For freelancers and small teams who want AI-powered project memory.</p>
              <div className="lp-price-divider" />
              <ul className="lp-price-perks">
                <li><span className="lp-perk-check">✓</span>10 projects</li>
                <li><span className="lp-perk-check">✓</span>500 AI messages / month</li>
                <li><span className="lp-perk-check">✓</span>10 GB storage</li>
                <li><span className="lp-perk-check">✓</span>Threads, tasks &amp; docs</li>
                <li><span className="lp-perk-check">✓</span>Up to 5 team members</li>
                <li><span className="lp-perk-check">✓</span>Auto-extracted insights</li>
              </ul>
              <button className="lp-price-btn lp-price-btn--ghost" onClick={onRegister}>Get started</button>
            </div>

            {/* Pro — recommended */}
            <div className="lp-price-card lp-price-card--featured">
              <div className="lp-price-card-top-row">
                <div className="lp-price-tier">Pro</div>
                <span className="lp-price-recommended">Recommended</span>
              </div>
              <div className="lp-price-amount">
                <span className="lp-price-num">$39</span>
                <span className="lp-price-period">/ month</span>
              </div>
              <p className="lp-price-tagline">For growing teams who want unlimited AI context and full collaboration.</p>
              <div className="lp-price-divider" />
              <ul className="lp-price-perks">
                <li><span className="lp-perk-check">✓</span>Unlimited projects</li>
                <li><span className="lp-perk-check">✓</span>Unlimited AI messages</li>
                <li><span className="lp-perk-check">✓</span>100 GB storage</li>
                <li><span className="lp-perk-check">✓</span>Threads, tasks &amp; docs</li>
                <li><span className="lp-perk-check">✓</span>Up to 20 team members</li>
                <li><span className="lp-perk-check">✓</span>Auto-extracted insights</li>
                <li><span className="lp-perk-check">✓</span>File attachments &amp; search</li>
              </ul>
              <button className="lp-price-btn lp-price-btn--primary" onClick={onRegister}>Get started &rarr;</button>
            </div>

            {/* Enterprise */}
            <div className="lp-price-card">
              <div className="lp-price-tier">Enterprise</div>
              <div className="lp-price-amount">
                <span className="lp-price-num">$99</span>
                <span className="lp-price-period">/ month</span>
              </div>
              <p className="lp-price-tagline">For large teams and organisations that need scale, security, and admin controls.</p>
              <div className="lp-price-divider" />
              <ul className="lp-price-perks">
                <li><span className="lp-perk-check">✓</span>Unlimited everything</li>
                <li><span className="lp-perk-check">✓</span>Unlimited AI messages</li>
                <li><span className="lp-perk-check">✓</span>1 TB storage</li>
                <li><span className="lp-perk-check">✓</span>Unlimited team members</li>
                <li><span className="lp-perk-check">✓</span>Admin panel &amp; audit logs</li>
                <li><span className="lp-perk-check">✓</span>Priority support</li>
                <li><span className="lp-perk-check">✓</span>Custom integrations</li>
              </ul>
              <button className="lp-price-btn lp-price-btn--ghost" onClick={onRegister}>Contact us</button>
            </div>

          </div>
          <p className="lp-pricing-note">All plans are free during beta &mdash; prices reflect our future roadmap.</p>
        </div>
      </section>

      {/* ── CTA Banner ── */}
      <section className="lp-cta-banner">
        <div className="lp-cta-eyebrow">Get started today</div>
        <h2 className="lp-cta-title">Give your team a second brain.</h2>
        <p className="lp-cta-sub">Join teams already using Project Brain to stay aligned, move faster, and never lose context.</p>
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
