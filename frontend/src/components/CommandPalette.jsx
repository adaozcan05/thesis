import { useState, useEffect, useRef, useCallback } from "react";
import useProjectStore from "../stores/projectStore";
import useUIStore from "../stores/uiStore";
import "./CommandPalette.css";

const ACTIONS = [
  { id: "home", label: "Go to Dashboard", icon: "\u2302", section: "Navigation" },
  { id: "theme", label: "Toggle Theme", icon: "\u263D", section: "Actions" },
  { id: "new-project", label: "New Project", icon: "+", section: "Actions" },
];

export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const projects = useProjectStore((s) => s.projects);
  const selectProject = useProjectStore((s) => s.selectProject);
  const goHome = useProjectStore((s) => s.goHome);
  const toggleTheme = useUIStore((s) => s.toggleTheme);

  // Build results list
  const getResults = useCallback(() => {
    const q = query.toLowerCase().trim();
    const results = [];

    // Static actions
    const matchedActions = ACTIONS.filter(
      (a) => !q || a.label.toLowerCase().includes(q)
    );
    matchedActions.forEach((a) => results.push({ ...a, type: "action" }));

    // Projects
    const matchedProjects = projects.filter(
      (p) => !q || p.name.toLowerCase().includes(q)
    );
    matchedProjects.forEach((p) =>
      results.push({
        id: `project-${p.id}`,
        label: p.name,
        icon: p.name[0]?.toUpperCase(),
        section: "Projects",
        type: "project",
        data: p,
      })
    );

    return results;
  }, [query, projects]);

  const results = getResults();

  // Keyboard shortcut to open
  useEffect(() => {
    const handler = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
        setQuery("");
        setSelectedIndex(0);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // Focus input when opened
  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  // Scroll selected item into view
  useEffect(() => {
    const el = listRef.current?.children[selectedIndex];
    el?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex]);

  const execute = (item) => {
    setOpen(false);
    setQuery("");

    if (item.type === "project") {
      selectProject(item.data.id, item.data.name, item.data.role);
    } else if (item.id === "home") {
      goHome();
    } else if (item.id === "theme") {
      toggleTheme();
    } else if (item.id === "new-project") {
      // Focus the sidebar create input
      const addBtn = document.querySelector(".sidebar-add-btn");
      if (addBtn) addBtn.click();
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && results[selectedIndex]) {
      e.preventDefault();
      execute(results[selectedIndex]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  if (!open) return null;

  // Group results by section
  const sections = {};
  results.forEach((r) => {
    if (!sections[r.section]) sections[r.section] = [];
    sections[r.section].push(r);
  });

  let flatIndex = 0;

  return (
    <>
      <div className="cmd-overlay" onClick={() => setOpen(false)} />
      <div className="cmd-palette">
        <div className="cmd-input-wrap">
          <span className="cmd-search-icon">{"\u2315"}</span>
          <input
            ref={inputRef}
            className="cmd-input"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Search projects, actions..."
          />
          <kbd className="cmd-kbd">esc</kbd>
        </div>

        <div className="cmd-results" ref={listRef}>
          {results.length === 0 && (
            <div className="cmd-empty">No results found</div>
          )}
          {Object.entries(sections).map(([section, items]) => (
            <div key={section}>
              <div className="cmd-section">{section}</div>
              {items.map((item) => {
                const idx = flatIndex++;
                return (
                  <button
                    key={item.id}
                    className={`cmd-item ${idx === selectedIndex ? "cmd-item-selected" : ""}`}
                    onClick={() => execute(item)}
                    onMouseEnter={() => setSelectedIndex(idx)}
                  >
                    <span className="cmd-item-icon">{item.icon}</span>
                    <span className="cmd-item-label">{item.label}</span>
                    {item.type === "project" && (
                      <span className="cmd-item-hint">Open project</span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        <div className="cmd-footer">
          <span><kbd>{"\u2191"}</kbd><kbd>{"\u2193"}</kbd> navigate</span>
          <span><kbd>{"\u23CE"}</kbd> select</span>
          <span><kbd>esc</kbd> close</span>
        </div>
      </div>
    </>
  );
}
