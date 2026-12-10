import { useState } from "react";
import useAuthStore from "../stores/authStore";
import useProjectStore from "../stores/projectStore";
import useUIStore from "../stores/uiStore";
import { useConfirm } from "./Confirm";
import Icon from "./Icon";

const FUND_TABS = [
  { id: "pitches", label: "Pitches", icon: "description" },
  { id: "watchlist", label: "Watchlist", icon: "visibility" },
  { id: "decisions", label: "Decisions", icon: "gavel" },
  { id: "portfolio", label: "Portfolio", icon: "account_balance" },
];

function NavButton({ icon, active, onClick, children }) {
  return (
    <button className={`nav-item ${active ? "is-active" : ""}`} aria-current={active ? "page" : undefined} onClick={onClick}>
      <Icon name={icon} />
      <span>{children}</span>
    </button>
  );
}

function NewFundForm({ onDone }) {
  const createProject = useProjectStore((s) => s.createProject);
  const [name, setName] = useState("");
  const [error, setError] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await createProject(name.trim());
      onDone();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <form className="nav-new-fund" onSubmit={submit}>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Fund name" maxLength={200}
        aria-label="New fund name" autoFocus onKeyDown={(e) => e.key === "Escape" && onDone()} />
      {error && <p className="form-error">{error}</p>}
    </form>
  );
}

export default function Sidebar({ onLogout }) {
  const confirm = useConfirm();
  const user = useAuthStore((s) => s.user);
  const { projects, projectId, projectName, view, tab, goHome, openFund, openTab, openProfile, openAdmin, deleteProject } = useProjectStore();
  const { theme, toggleTheme, setShowMembers, setPaletteOpen } = useUIStore();
  const [creating, setCreating] = useState(false);

  const inFund = projectId && ["fund", "pitch", "document"].includes(view);

  const removeFund = async (fund) => {
    if (await confirm(`Delete ${fund.name}, with all its pitches, research and portfolio?`)) deleteProject(fund.id);
  };

  return (
    <aside className="sidebar">
      <button className="brand" onClick={goHome}>
        <span className="brand-name">Thesis</span>
        <span className="brand-tag">Investment research</span>
      </button>

      <button className="nav-jump" onClick={() => setPaletteOpen(true)}>
        <Icon name="search" />
        <span>Jump to…</span>
        <kbd>⌘K</kbd>
      </button>

      <nav className="nav" aria-label="Main">
        <NavButton icon="home" active={view === "home"} onClick={goHome}>Home</NavButton>
        {user?.is_global_admin && (
          <NavButton icon="admin_panel_settings" active={view === "admin"} onClick={openAdmin}>Site admin</NavButton>
        )}
      </nav>

      {inFund && (
        <nav className="nav nav-fund" aria-label={projectName}>
          <p className="nav-label">{projectName}</p>
          {FUND_TABS.map((t) => (
            <NavButton key={t.id} icon={t.icon} active={view === "fund" && tab === t.id} onClick={() => openTab(t.id)}>
              {t.label}
            </NavButton>
          ))}
          <NavButton icon="group" onClick={() => setShowMembers(true)}>Members</NavButton>
        </nav>
      )}

      <section className="nav nav-funds" aria-labelledby="nav-funds-label">
        <div className="nav-label-row">
          <p className="nav-label" id="nav-funds-label">Funds</p>
          <button className="icon-btn" onClick={() => setCreating((c) => !c)} aria-label="New fund" title="New fund">
            <Icon name="add" />
          </button>
        </div>
        {creating && <NewFundForm onDone={() => setCreating(false)} />}
        <ul>
          {projects.map((p) => (
            <li key={p.id} className={`nav-fund-row ${p.id === projectId ? "is-active" : ""}`}>
              <button className="nav-fund" onClick={() => openFund(p.id, p.name, p.role)}>{p.name}</button>
              {p.role === "owner" && (
                <button className="icon-btn nav-fund-delete" onClick={() => removeFund(p)} aria-label={`Delete ${p.name}`}>
                  <Icon name="close" />
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <div className="sidebar-foot">
        {user && (
          <NavButton icon="account_circle" active={view === "profile"} onClick={openProfile}>
            {user.display_name || user.email}
          </NavButton>
        )}
        <NavButton icon={theme === "dark" ? "light_mode" : "dark_mode"} onClick={toggleTheme}>
          {theme === "dark" ? "Light mode" : "Dark mode"}
        </NavButton>
        <NavButton icon="logout" onClick={onLogout}>Log out</NavButton>
      </div>
    </aside>
  );
}
