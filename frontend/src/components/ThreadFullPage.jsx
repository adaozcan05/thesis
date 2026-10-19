import { useState, useEffect, useCallback, useRef } from "react";
import { api } from "../api";
import useProjectStore from "../stores/projectStore";
import Icon from "./Icon";
import ThreadWindowContent from "./ThreadWindowContent";

function getAccentColor(status) {
  if (status === "blocked") return "var(--tc-error, #ef4444)";
  if (status === "done") return "var(--tc-outline, #75757c)";
  return "var(--tc-tertiary, #9093ff)";
}

function getStatusLabel(status) {
  if (status === "blocked") return "Blocked";
  if (status === "done") return "Archived";
  return "Active";
}

const DEFAULT_W = 720;
const DEFAULT_H_RATIO = 0.85;
const MIN_W = 400;
const MIN_H = 340;

export default function ThreadFullPage({ threadId, projectId, projectName, projectRole, currentUserId }) {
  const goBack = useProjectStore((s) => s.goBack);
  const [thread, setThread] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [maximized, setMaximized] = useState(false);

  // Window position & size (null = centered default)
  const [pos, setPos] = useState(null);
  const [size, setSize] = useState(null);
  const containerRef = useRef(null);

  const canEdit = projectRole === "owner" || projectRole === "admin" || projectRole === "editor";
  const canAdmin = projectRole === "owner" || projectRole === "admin";

  const loadThread = useCallback(async () => {
    try {
      const data = await api.getBoard(projectId);
      const found = (data.threads || []).find((t) => t.id === threadId);
      if (!found) {
        setError("Thread not found");
        return;
      }
      setThread(found);
      setError(null);
    } catch (err) {
      setError("Failed to load thread");
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [projectId, threadId]);

  useEffect(() => { loadThread(); }, [loadThread]);

  // Compute centered default position/size once loaded
  useEffect(() => {
    if (loading || !containerRef.current || pos) return;
    const rect = containerRef.current.getBoundingClientRect();
    const w = Math.min(DEFAULT_W, rect.width * 0.9);
    const h = rect.height * DEFAULT_H_RATIO;
    setSize({ w, h });
    setPos({ x: (rect.width - w) / 2, y: (rect.height - h) / 2 });
  }, [loading, pos]);

  // Escape to close
  useEffect(() => {
    const h = (e) => {
      if (e.key === "Escape" && e.target.tagName !== "INPUT" && e.target.tagName !== "TEXTAREA") goBack();
    };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [goBack]);

  // Drag title bar to move
  const handleDrag = (e) => {
    if (maximized) return;
    if (e.target.closest("button")) return;
    e.preventDefault();
    const sx = e.clientX - (pos?.x || 0);
    const sy = e.clientY - (pos?.y || 0);
    const move = (ev) => setPos({ x: ev.clientX - sx, y: ev.clientY - sy });
    const up = () => { document.removeEventListener("mousemove", move); document.removeEventListener("mouseup", up); };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  };

  // Resize from edges/corners
  const handleEdgeResize = (e, edges) => {
    if (maximized) return;
    e.preventDefault();
    e.stopPropagation();
    const sx = e.clientX, sy = e.clientY;
    const sw = size?.w || DEFAULT_W, sh = size?.h || 500;
    const spx = pos?.x || 0, spy = pos?.y || 0;

    const move = (ev) => {
      const dx = ev.clientX - sx;
      const dy = ev.clientY - sy;
      let newW = sw, newH = sh, newX = spx, newY = spy;

      if (edges.includes("right")) newW = Math.max(MIN_W, sw + dx);
      if (edges.includes("bottom")) newH = Math.max(MIN_H, sh + dy);
      if (edges.includes("left")) {
        const dw = Math.min(dx, sw - MIN_W);
        newW = sw - dw;
        newX = spx + dw;
      }
      if (edges.includes("top")) {
        const dh = Math.min(dy, sh - MIN_H);
        newH = sh - dh;
        newY = spy + dh;
      }

      setSize({ w: newW, h: newH });
      if (edges.includes("left") || edges.includes("top")) {
        setPos({ x: newX, y: newY });
      }
    };
    const up = () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", up);
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  };

  // Double-click titlebar toggles maximize
  const handleTitlebarDblClick = (e) => {
    if (e.target.closest("button")) return;
    setMaximized((m) => !m);
  };

  if (loading) {
    return <div className="tfp tfp-full"><div className="tfp-loading">Loading...</div></div>;
  }

  if (error || !thread) {
    return (
      <div className="tfp tfp-full">
        <div className="tfp-error">
          <p>{error || "Thread not found"}</p>
          <button className="tfp-back-btn" onClick={goBack}>Go Back</button>
        </div>
      </div>
    );
  }

  const status = thread.status || "active";
  const accent = getAccentColor(status);

  const winStyle = maximized ? {} : (pos && size ? { left: pos.x, top: pos.y, width: size.w, height: size.h, position: "absolute" } : {});

  return (
    <div className="tfp tfp-full" ref={containerRef}>
      {!maximized && <div className="tfp-backdrop" onClick={goBack} />}

      <div className={`tfp-window ${maximized ? "tfp-window-max" : "tfp-window-free"}`} style={winStyle}>
        {/* Resize handles (windowed only) */}
        {!maximized && (
          <>
            <div className="tfp-edge tfp-edge-t" onMouseDown={(e) => handleEdgeResize(e, ["top"])} />
            <div className="tfp-edge tfp-edge-b" onMouseDown={(e) => handleEdgeResize(e, ["bottom"])} />
            <div className="tfp-edge tfp-edge-l" onMouseDown={(e) => handleEdgeResize(e, ["left"])} />
            <div className="tfp-edge tfp-edge-r" onMouseDown={(e) => handleEdgeResize(e, ["right"])} />
            <div className="tfp-edge tfp-edge-tl" onMouseDown={(e) => handleEdgeResize(e, ["top", "left"])} />
            <div className="tfp-edge tfp-edge-tr" onMouseDown={(e) => handleEdgeResize(e, ["top", "right"])} />
            <div className="tfp-edge tfp-edge-bl" onMouseDown={(e) => handleEdgeResize(e, ["bottom", "left"])} />
            <div className="tfp-edge tfp-edge-br" onMouseDown={(e) => handleEdgeResize(e, ["bottom", "right"])} />
          </>
        )}

        {/* Title bar */}
        <div className="tfp-titlebar" onMouseDown={handleDrag} onDoubleClick={handleTitlebarDblClick}>
          <div className="tfp-titlebar-left">
            <div className="tfp-titlebar-dot" style={{ background: accent }} />
            <span className="tfp-titlebar-label">{thread.title}</span>
            <span className="tfp-titlebar-sep">/</span>
            <span className="tfp-titlebar-project">{projectName}</span>
            <span className={`tfp-status`} style={{ color: accent, background: `color-mix(in srgb, ${accent} 10%, transparent)` }}>
              {getStatusLabel(status)}
            </span>
          </div>
          <div className="tfp-titlebar-right">
            <button
              className="tfp-win-btn"
              onClick={() => setMaximized(false)}
              title="Window"
              disabled={!maximized}
            >
              <Icon name="picture_in_picture_alt" />
            </button>
            <button
              className="tfp-win-btn"
              onClick={() => setMaximized(true)}
              title="Full Screen"
              disabled={maximized}
            >
              <Icon name="fullscreen" />
            </button>
            <button className="tfp-win-btn tfp-win-close" onClick={goBack} title="Close">
              <Icon name="close" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="tfp-body">
          <ThreadWindowContent
            thread={thread}
            canEdit={canEdit}
            canAdmin={canAdmin}
            onReload={loadThread}
            initialTab="chat"
          />
        </div>
      </div>
    </div>
  );
}
