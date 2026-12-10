import { useEffect, useState } from "react";
import useProjectStore from "../stores/projectStore";
import useUIStore from "../stores/uiStore";

const TABS = [["pitches", "Pitches"], ["watchlist", "Watchlist"], ["decisions", "Decisions"], ["portfolio", "Portfolio"]];

function useCommands() {
  const { projects, projectId, projectName, goHome, openFund, openTab } = useProjectStore();
  const toggleTheme = useUIStore((s) => s.toggleTheme);
  return [
    { id: "home", group: "Go to", label: "Home", run: goHome },
    ...(projectId ? TABS.map(([tab, label]) => ({ id: tab, group: projectName, label, run: () => openTab(tab) })) : []),
    ...projects.map((p) => ({ id: `fund-${p.id}`, group: "Funds", label: p.name, run: () => openFund(p.id, p.name, p.role) })),
    { id: "theme", group: "Settings", label: "Switch light / dark mode", run: toggleTheme },
  ];
}

// Opens with ⌘K / Ctrl+K and finds funds and sections by name
function Palette({ onClose }) {
  const commands = useCommands();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);

  const q = query.trim().toLowerCase();
  const results = commands.filter((c) => !q || c.label.toLowerCase().includes(q));

  const run = (command) => {
    onClose();
    command.run();
  };

  const onKeyDown = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setSelected((i) => Math.min(i + 1, results.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSelected((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter" && results[selected]) { e.preventDefault(); run(results[selected]); }
    else if (e.key === "Escape") onClose();
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="palette" role="dialog" aria-label="Jump to" onClick={(e) => e.stopPropagation()}>
        <input className="palette-input" value={query} autoFocus placeholder="Jump to a fund or section…"
          onChange={(e) => { setQuery(e.target.value); setSelected(0); }} onKeyDown={onKeyDown}
          role="combobox" aria-expanded="true" aria-controls="palette-results"
          aria-activedescendant={results[selected] ? `cmd-${results[selected].id}` : undefined} />
        <ul className="palette-results" id="palette-results" role="listbox">
          {results.map((c, i) => (
            <li key={c.id} id={`cmd-${c.id}`} role="option" aria-selected={i === selected}
              className={i === selected ? "is-selected" : ""}
              onMouseEnter={() => setSelected(i)} onClick={() => run(c)}>
              <span>{c.label}</span>
              <span className="palette-group">{c.group}</span>
            </li>
          ))}
          {results.length === 0 && <li className="palette-empty">Nothing matches “{query}”</li>}
        </ul>
      </div>
    </div>
  );
}

export default function CommandPalette() {
  const { paletteOpen, setPaletteOpen } = useUIStore();

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen(!useUIStore.getState().paletteOpen);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setPaletteOpen]);

  return paletteOpen ? <Palette onClose={() => setPaletteOpen(false)} /> : null;
}
