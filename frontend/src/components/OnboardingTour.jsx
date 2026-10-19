import { useState, useEffect } from "react";

const STEPS = [
  {
    title: "Welcome to Project Brain!",
    text: "Let's take a quick tour of the key features.",
    target: null,
  },
  {
    title: "Create your fund",
    text: "Start by creating a fund for your investment club or research team. Everyone you invite works on its pitches together.",
    target: ".create-form",
  },
  {
    title: "Pitches",
    text: "Each stock idea is a pitch: add research, let the AI draft the thesis, risks and catalysts, then move it to a vote.",
    target: ".sidebar-threads",
  },
  {
    title: "AI Intelligence",
    text: "Click 'AI' to see auto-extracted insights: decisions, questions, facts, and contradictions.",
    target: ".header-right",
  },
  {
    title: "Search & Export",
    text: "Use the search bar (Cmd+K) to find research across every pitch in your fund.",
    target: ".search-bar",
  },
  {
    title: "You're all set!",
    text: "Start by creating a fund below. Happy hunting!",
    target: null,
  },
];

export default function OnboardingTour({ onComplete }) {
  const [step, setStep] = useState(0);
  const [position, setPosition] = useState({ top: "50%", left: "50%" });

  useEffect(() => {
    const target = STEPS[step].target;
    if (target) {
      const el = document.querySelector(target);
      if (el) {
        const rect = el.getBoundingClientRect();
        setPosition({
          top: `${Math.min(rect.bottom + 12, window.innerHeight - 200)}px`,
          left: `${Math.max(rect.left, 16)}px`,
        });
        return;
      }
    }
    setPosition({ top: "50%", left: "50%" });
  }, [step]);

  const isCenter = !STEPS[step].target || position.top === "50%";

  const handleNext = () => {
    if (step < STEPS.length - 1) {
      setStep(step + 1);
    } else {
      localStorage.setItem("onboarding_done", "1");
      onComplete();
    }
  };

  const handleSkip = () => {
    localStorage.setItem("onboarding_done", "1");
    onComplete();
  };

  return (
    <>
      <div className="onboarding-overlay" onClick={handleSkip} />
      <div
        className={`onboarding-tooltip ${isCenter ? "onboarding-center" : ""}`}
        style={isCenter ? {} : { top: position.top, left: position.left }}
      >
        <div className="onboarding-step-indicator">
          {step + 1} / {STEPS.length}
        </div>
        <h3 className="onboarding-title">{STEPS[step].title}</h3>
        <p className="onboarding-text">{STEPS[step].text}</p>
        <div className="onboarding-actions">
          <button className="onboarding-skip" onClick={handleSkip}>
            Skip tour
          </button>
          <button className="onboarding-next" onClick={handleNext}>
            {step < STEPS.length - 1 ? "Next" : "Get Started"}
          </button>
        </div>
      </div>
    </>
  );
}
