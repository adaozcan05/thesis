import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  Handle,
  Position,
  NodeResizer,
  useNodesState,
  useEdgesState,
  addEdge,
  useReactFlow,
  ReactFlowProvider,
  MarkerType,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { api } from "../api";
import useProjectStore from "../stores/projectStore";
import Icon from "./Icon";
import PermissionControl from "./PermissionControl";
import AiAccessToggle from "./AiAccessToggle";

/* ─── Constants ─── */
const COLS = 8;
const GAP_X = 110;
const GAP_Y = 110;
const SNAP_GRID = [16, 16];

/* ─── Helpers ─── */
function getStatusDotColor(thread) {
  const s = thread.status || "active";
  return s === "blocked" ? "#ef4444" : s === "done" ? "#22c55e" : "#3b82f6";
}

function timeAgo(dateStr) {
  if (!dateStr) return "";
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

/* ═══════════════════════════════════════════
   ThreadNode — Intelligence Node (Stitch)
   ═══════════════════════════════════════════ */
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

function ThreadNode({ data }) {
  const { thread, onDoubleClick, onContextMenu, onSave } = data;
  const status = thread.status || "active";
  const accent = getAccentColor(status);
  const tasksDone = thread.tasks?.filter(t => t.done).length || 0;
  const tasksTotal = thread.tasks?.length || 0;
  const progress = tasksTotal > 0 ? tasksDone / tasksTotal : 0;
  const isDone = status === "done";
  const isBlocked = status === "blocked";
  const docs = thread.documents || [];
  const chats = thread.chats || [];

  // Build avatar stack: owner + unique task assignees
  const avatars = [];
  if (thread.owner_email) avatars.push(thread.owner_email);
  const seen = new Set(avatars);
  (thread.tasks || []).forEach(t => {
    if (t.assignee_email && !seen.has(t.assignee_email)) {
      seen.add(t.assignee_email);
      avatars.push(t.assignee_email);
    }
  });
  const maxAvatars = 3;
  const visibleAvatars = avatars.slice(0, maxAvatars);
  const overflowCount = avatars.length - maxAvatars;

  // Pick a bottom card: first doc or first chat
  const bottomItem = docs[0] ? { icon: "description", text: docs[0].title } :
                     chats[0] ? { icon: "chat_bubble", text: chats[0].name } : null;

  return (
    <>
      <NodeResizer minWidth={160} minHeight={100} lineClassName="cb-resize-line" handleClassName="cb-resize-handle" onResizeEnd={() => onSave?.()} />
      <Handle type="target" position={Position.Top} id="top" />
      <Handle type="target" position={Position.Left} id="left" />
      <Handle type="source" position={Position.Bottom} id="bottom" />
      <Handle type="source" position={Position.Right} id="right" />
      <div
        className={`cb-node ${isDone ? "cb-node-done" : ""} ${isBlocked ? "cb-node-blocked" : ""}`}
        onDoubleClick={(e) => { e.stopPropagation(); onDoubleClick(thread); }}
        onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); onContextMenu(e, thread); }}
      >
        {/* Header: status dot + title + menu */}
        <div className="cb-node-header">
          <div className="cb-node-header-left">
            <div className={`cb-node-dot ${!isDone ? "cb-node-dot-pulse" : ""}`} style={{ background: accent, boxShadow: !isDone ? `0 0 8px ${accent}` : "none" }} />
            <p className="cb-node-title">{thread.title}</p>
          </div>
          <div className="cb-node-header-right">
            {thread.ai_access === false && (
              <AiAccessToggle itemId={thread.id} itemType="thread" aiAccess={false} compact />
            )}
            {thread.visibility && thread.visibility !== "all" && (
              <PermissionControl itemId={thread.id} itemType="thread" visibility={thread.visibility} editPermission={thread.edit_permission || "editors"} compact />
            )}
            <button className="cb-node-menu" onClick={(e) => { e.stopPropagation(); e.preventDefault(); onContextMenu(e, thread); }}>
              <Icon name="more_vert" />
            </button>
          </div>
        </div>

        {/* Avatar stack */}
        {visibleAvatars.length > 0 && (
          <div className="cb-node-avatars">
            {visibleAvatars.map((email, i) => (
              <div key={email} className="cb-node-avatar" style={{ zIndex: visibleAvatars.length - i }}>
                {email.split("@")[0][0]?.toUpperCase()}
              </div>
            ))}
            {overflowCount > 0 && (
              <div className="cb-node-avatar cb-node-avatar-overflow" style={{ zIndex: 0 }}>+{overflowCount}</div>
            )}
          </div>
        )}

        {/* Quick actions — always visible */}
        <div className="cb-node-actions">
          <button className="cb-node-action" title="Open thread" onClick={(e) => { e.stopPropagation(); onDoubleClick(thread); }}>
            <Icon name="chat_bubble" />
          </button>
          <button className="cb-node-action" title="Tasks" onClick={(e) => { e.stopPropagation(); onDoubleClick(thread); }}>
            <Icon name="checklist" />
          </button>
          <button className="cb-node-action" title="Documents" onClick={(e) => { e.stopPropagation(); onDoubleClick(thread); }}>
            <Icon name="description" />
          </button>
        </div>

        {/* Progress bar */}
        {tasksTotal > 0 && (
          <div className="cb-node-progress">
            <div className="cb-node-progress-bar">
              <div className="cb-node-progress-fill" style={{ width: `${progress * 100}%`, background: accent }} />
            </div>
            <span className="cb-node-progress-text">{tasksDone}/{tasksTotal}</span>
          </div>
        )}

        {/* Blocker reason */}
        {isBlocked && thread.blocker_reason && (
          <p className="cb-node-blocker">{thread.blocker_reason}</p>
        )}

        {/* Bottom attachment card */}
        {bottomItem && (
          <div className="cb-node-attach">
            <Icon name={bottomItem.icon} className="cb-node-attach-icon" />
            <span className="cb-node-attach-text">{bottomItem.text}</span>
          </div>
        )}
      </div>
    </>
  );
}

/* ═══════════════════════════════════════════
   QuickEditPanel — Centered overlay editor
   ═══════════════════════════════════════════ */
function QuickEditPanel({ thread, canEdit, onClose, onOpenFull, onReload, showPrompt, showConfirm }) {
  const [title, setTitle] = useState(thread.title || "");
  const [status, setStatus] = useState(thread.status || "active");
  const [nextStep, setNextStep] = useState(thread.next_step || "");
  const accent = getAccentColor(status);

  useEffect(() => { setTitle(thread.title || ""); }, [thread.title]);
  useEffect(() => { setStatus(thread.status || "active"); }, [thread.status]);
  useEffect(() => { setNextStep(thread.next_step || ""); }, [thread.next_step]);

  useEffect(() => {
    const h = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [onClose]);

  const saveTitle = async () => {
    if (title.trim() && title !== thread.title) {
      await api.updateThread(thread.id, { title: title.trim() });
      onReload();
    }
  };

  const changeStatus = async (s) => {
    const update = { status: s };
    if (s === "blocked") {
      const r = await showPrompt("Why is this blocked?");
      if (!r) return;
      update.blocker_reason = r;
    }
    await api.updateThread(thread.id, update);
    setStatus(s);
    onReload();
  };

  const saveNextStep = async () => {
    if (nextStep !== (thread.next_step || "")) {
      await api.updateThread(thread.id, { next_step: nextStep || null });
      onReload();
    }
  };

  const handleDelete = async () => {
    if (!(await showConfirm(`Delete "${thread.title}" and all contents?`))) return;
    await api.deleteThread(thread.id);
    onClose();
    onReload();
  };

  const owner = thread.owner_email?.split("@")[0];

  return (
    <div className="cb-qe-backdrop" onClick={onClose}>
      <div className="cb-qe" onClick={(e) => e.stopPropagation()}>
        {/* Selected node preview */}
        <div className="cb-qe-node-preview" style={{ borderColor: accent }}>
          <div className="cb-qe-node-badge" style={{ background: accent }}>
            {getStatusLabel(status).toUpperCase()}
          </div>
          <div className="cb-qe-node-label">
            <Icon name="alt_route" style={{ color: accent }} />
            <span style={{ color: accent }}>{thread.title.slice(0, 24)}</span>
          </div>
          <h2 className="cb-qe-node-title">{thread.title}</h2>
          {owner && (
            <div className="cb-qe-node-avatars">
              <div className="cb-qe-node-avatar">{owner[0]?.toUpperCase()}</div>
            </div>
          )}
        </div>

        {/* Editor panel */}
        <div className="cb-qe-editor">
          <div className="cb-qe-header">
            <div className="cb-qe-header-left">
              <Icon name="edit_note" />
              <span>Quick Edit</span>
            </div>
            <div className="cb-qe-header-right">
              {canEdit && (
                <button className="cb-qe-header-btn cb-qe-header-danger" onClick={handleDelete}>
                  <Icon name="delete" />
                </button>
              )}
            </div>
          </div>

          <div className="cb-qe-body">
            <div className="cb-qe-field">
              <label className="cb-qe-label">Thread Title</label>
              {canEdit ? (
                <input className="cb-qe-input" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={saveTitle}
                  onKeyDown={(e) => { if (e.key === "Enter") { saveTitle(); e.target.blur(); } }} />
              ) : (
                <p className="cb-qe-value">{title}</p>
              )}
            </div>

            <div className="cb-qe-row">
              <div className="cb-qe-field">
                <label className="cb-qe-label">Status</label>
                {canEdit ? (
                  <div className="cb-qe-status-wrap">
                    <div className="cb-qe-status-dot" style={{ background: accent }} />
                    <select className="cb-qe-select" value={status} onChange={(e) => changeStatus(e.target.value)}>
                      <option value="active">Active</option>
                      <option value="blocked">Blocked</option>
                      <option value="done">Done</option>
                    </select>
                  </div>
                ) : (
                  <div className="cb-qe-status-wrap">
                    <div className="cb-qe-status-dot" style={{ background: accent }} />
                    <span className="cb-qe-value">{getStatusLabel(status)}</span>
                  </div>
                )}
              </div>
              <div className="cb-qe-field">
                <label className="cb-qe-label">Owner</label>
                <div className="cb-qe-owner">
                  {owner ? (
                    <>
                      <div className="cb-qe-owner-avatar">{owner[0]?.toUpperCase()}</div>
                      <span>{owner}</span>
                    </>
                  ) : (
                    <span className="cb-qe-empty">Unassigned</span>
                  )}
                </div>
              </div>
            </div>

            <div className="cb-qe-field">
              <label className="cb-qe-label">Next Step</label>
              <div className="cb-qe-nextstep">
                <Icon name="arrow_forward_ios" className="cb-qe-nextstep-icon" />
                {canEdit ? (
                  <input className="cb-qe-nextstep-input" value={nextStep}
                    onChange={(e) => setNextStep(e.target.value)} onBlur={saveNextStep}
                    onKeyDown={(e) => { if (e.key === "Enter") { saveNextStep(); e.target.blur(); } }}
                    placeholder="Define next action..." />
                ) : (
                  <span className={nextStep ? "cb-qe-value" : "cb-qe-empty"}>{nextStep || "No next step"}</span>
                )}
              </div>
            </div>
          </div>

          <div className="cb-qe-footer">
            <button className="cb-qe-open-btn" onClick={() => onOpenFull(thread)}>
              Open Full Detail
              <Icon name="open_in_new" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════
   StickyNode — Canvas Note
   ═══════════════════════════════════════════ */
function StickyNode({ id, data }) {
  const { content, color, onUpdate, onDelete, onSave } = data;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(content || "");
  useEffect(() => { setText(content || ""); }, [content]);
  const save = () => { setEditing(false); if (text !== content) onUpdate(id, { content: text }); };

  return (
    <>
      <NodeResizer minWidth={100} minHeight={60} lineClassName="cb-resize-line" handleClassName="cb-resize-handle" onResizeEnd={() => onSave?.()} />
      <Handle type="target" position={Position.Top} id="top" />
      <Handle type="target" position={Position.Left} id="left" />
      <Handle type="source" position={Position.Bottom} id="bottom" />
      <Handle type="source" position={Position.Right} id="right" />
      <div className={`cb-note cb-note-${color || "yellow"}`} onDoubleClick={() => !editing && setEditing(true)}>
        <button className="cb-note-delete" onClick={() => onDelete(id)}>
          <Icon name="close" />
        </button>
        {editing ? (
          <textarea className="cb-note-edit" value={text} onChange={(e) => setText(e.target.value)}
            onBlur={save} onKeyDown={(e) => { if (e.key === "Escape") save(); }} autoFocus />
        ) : (
          <div className="cb-note-content">{content || "Double-click to edit..."}</div>
        )}
      </div>
    </>
  );
}

/* ═══════════════════════════════════════════
   AreaNode — Grouping Zone (renamed from Folder)
   ═══════════════════════════════════════════ */
function AreaNode({ id, data }) {
  const { title, onUpdate, onDelete, onSave } = data;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(title || "");
  useEffect(() => { setName(title || ""); }, [title]);
  const save = () => { setEditing(false); if (name !== title) onUpdate(id, { title: name }); };

  return (
    <div className="cb-area" style={{ width: "100%", height: "100%" }}>
      <NodeResizer minWidth={200} minHeight={150} lineClassName="cb-resize-line" handleClassName="cb-resize-handle" onResizeEnd={() => onSave?.()} />
      <div className="cb-area-header">
        {editing ? (
          <input className="cb-area-input" value={name} onChange={(e) => setName(e.target.value)}
            onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") { setName(title || ""); setEditing(false); } }} autoFocus />
        ) : (
          <span className="cb-area-title" onDoubleClick={() => setEditing(true)}>{title || "Untitled Area"}</span>
        )}
        <button className="cb-area-delete" onClick={() => onDelete(id)}>
          <Icon name="close" />
        </button>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════
   ContextMenu — Right-click menu
   ═══════════════════════════════════════════ */
function ContextMenu({ x, y, items, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [onClose]);

  return (
    <div className="cb-ctx" style={{ left: x, top: y }} ref={ref}>
      {items.map((item, i) =>
        item.separator ? <div key={i} className="cb-ctx-sep" /> : (
          <button key={i} className={`cb-ctx-item ${item.danger ? "cb-ctx-danger" : ""}`}
            onClick={() => { item.action(); onClose(); }}>
            {item.icon && <span className="cb-ctx-icon">{item.icon}</span>}
            {item.label}
          </button>
        )
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════
   PromptDialog — Styled replacement for browser prompt()
   ═══════════════════════════════════════════ */
function PromptDialog({ title, defaultValue, onConfirm, onCancel }) {
  const [value, setValue] = useState(defaultValue || "");
  const inputRef = useRef(null);

  useEffect(() => {
    setTimeout(() => { inputRef.current?.focus(); inputRef.current?.select(); }, 50);
  }, []);

  return (
    <div className="cb-prompt-backdrop" onClick={onCancel}>
      <div className="cb-prompt" onClick={(e) => e.stopPropagation()}>
        <p className="cb-prompt-title">{title}</p>
        <input
          ref={inputRef}
          className="cb-prompt-input"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onConfirm(value);
            if (e.key === "Escape") onCancel();
          }}
          placeholder="Type here..."
        />
        <div className="cb-prompt-actions">
          <button className="cb-prompt-cancel" onClick={onCancel}>Cancel</button>
          <button className="cb-prompt-ok" onClick={() => onConfirm(value)}>OK</button>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════
   ConfirmDialog — Styled replacement for browser confirm()
   ═══════════════════════════════════════════ */
function ConfirmDialog({ message, onConfirm, onCancel }) {
  useEffect(() => {
    const h = (e) => {
      if (e.key === "Escape") onCancel();
      if (e.key === "Enter") onConfirm();
    };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [onConfirm, onCancel]);

  return (
    <div className="cb-prompt-backdrop" onClick={onCancel}>
      <div className="cb-prompt" onClick={(e) => e.stopPropagation()}>
        <p className="cb-prompt-title">{message}</p>
        <div className="cb-prompt-actions">
          <button className="cb-prompt-cancel" onClick={onCancel}>Cancel</button>
          <button className="cb-prompt-ok cb-prompt-danger" onClick={onConfirm}>Delete</button>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════
   CanvasInsight — Bottom-right intelligence widget
   ═══════════════════════════════════════════ */
function CanvasInsight({ threadCount, noteCount, linkCount, threads }) {
  const [expanded, setExpanded] = useState(false);
  const activeCount = threads.filter(t => (t.status || "active") === "active").length;
  const blockedCount = threads.filter(t => t.status === "blocked").length;
  const doneCount = threads.filter(t => t.status === "done").length;

  return (
    <div className={`cb-insight ${expanded ? "cb-insight-expanded" : ""}`}>
      <button className="cb-insight-toggle" onClick={() => setExpanded(!expanded)}>
        <Icon name="insights" className="cb-insight-toggle-icon" />
        <span>Canvas Intelligence</span>
        <Icon name={expanded ? "expand_more" : "expand_less"} />
      </button>
      {expanded && (
        <div className="cb-insight-body">
          <div className="cb-insight-metrics">
            <div className="cb-insight-metric">
              <span className="cb-insight-metric-val">{threadCount}</span>
              <span className="cb-insight-metric-label">Nodes</span>
            </div>
            <div className="cb-insight-metric">
              <span className="cb-insight-metric-val">{noteCount}</span>
              <span className="cb-insight-metric-label">Notes</span>
            </div>
            <div className="cb-insight-metric">
              <span className="cb-insight-metric-val">{linkCount}</span>
              <span className="cb-insight-metric-label">Links</span>
            </div>
          </div>
          <div className="cb-insight-status">
            <div className="cb-insight-status-row">
              <div className="cb-insight-status-dot" style={{ background: "var(--tc-tertiary)" }} />
              <span>{activeCount} Active</span>
            </div>
            <div className="cb-insight-status-row">
              <div className="cb-insight-status-dot" style={{ background: "var(--tc-error)" }} />
              <span>{blockedCount} Blocked</span>
            </div>
            <div className="cb-insight-status-row">
              <div className="cb-insight-status-dot" style={{ background: "var(--tc-outline)" }} />
              <span>{doneCount} Archived</span>
            </div>
          </div>
          <div className="cb-insight-online">
            <div className="cb-insight-online-dot" />
            <span>Cortex Engine Online</span>
          </div>
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════
   CanvasBoardInner — Main workspace
   ═══════════════════════════════════════════ */
function CanvasBoardInner({ projectId, projectRole, currentUserId }) {
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [loading, setLoading] = useState(true);
  const [showEdges, setShowEdges] = useState(true);
  const [ctxMenu, setCtxMenu] = useState(null);
  const [quickEditThread, setQuickEditThread] = useState(null);
  const [promptModal, setPromptModal] = useState(null);
  const [confirmModal, setConfirmModal] = useState(null);
  const reactFlow = useReactFlow();
  const saveTimerRef = useRef(null);
  const canvasInitRef = useRef(false);
  const boardRef = useRef(null);

  const canEdit = projectRole !== "viewer";
  const canAdmin = projectRole === "owner" || projectRole === "admin";
  const openThreadPage = useProjectStore((s) => s.openThread);

  const showPrompt = useCallback((title, defaultValue = "") => {
    return new Promise((resolve) => {
      setPromptModal({
        title,
        defaultValue,
        onConfirm: (val) => { setPromptModal(null); resolve(val); },
        onCancel: () => { setPromptModal(null); resolve(null); },
      });
    });
  }, []);
  const showPromptRef = useRef(showPrompt);
  showPromptRef.current = showPrompt;

  const showConfirm = useCallback((message) => {
    return new Promise((resolve) => {
      setConfirmModal({
        message,
        onConfirm: () => { setConfirmModal(null); resolve(true); },
        onCancel: () => { setConfirmModal(null); resolve(false); },
      });
    });
  }, []);
  const showConfirmRef = useRef(showConfirm);
  showConfirmRef.current = showConfirm;

  const nodeTypes = useMemo(() => ({ thread: ThreadNode, canvasNote: StickyNode, folder: AreaNode }), []);
  const defaultEdgeOptions = useMemo(() => ({ type: "smoothstep", markerEnd: { type: MarkerType.ArrowClosed }, style: { strokeWidth: 2 } }), []);

  /* ── Double-click opens thread full page ── */
  const handleDblClick = useCallback((thread) => { openThreadPage(thread.id); }, [openThreadPage]);
  const handleDblClickRef = useRef(handleDblClick);
  handleDblClickRef.current = handleDblClick;

  /* ── Icon context menu ── */
  const handleIconCtx = useCallback((e, thread) => {
    setCtxMenu({ x: e.clientX, y: e.clientY, items: [
      { icon: "\u{1F4C2}", label: "Open", action: () => openThreadPage(thread.id) },
      { icon: "\u270F\uFE0F", label: "Rename", action: async () => {
        const n = await showPromptRef.current("Rename thread:", thread.title);
        if (n?.trim()) { await api.updateThread(thread.id, { title: n.trim() }); reloadBoardRef.current(); }
      }},
      { separator: true },
      { icon: "\u{1F7E2}", label: "Set Active", action: async () => { await api.updateThread(thread.id, { status: "active" }); reloadBoardRef.current(); }},
      { icon: "\u{1F534}", label: "Set Blocked", action: async () => {
        const r = await showPromptRef.current("Why is this blocked?");
        if (r) { await api.updateThread(thread.id, { status: "blocked", blocker_reason: r }); reloadBoardRef.current(); }
      }},
      { icon: "\u2705", label: "Set Done", action: async () => { await api.updateThread(thread.id, { status: "done" }); reloadBoardRef.current(); }},
      { separator: true },
      { icon: "\u{1F5D1}", label: "Delete", danger: true, action: async () => {
        if (await showConfirmRef.current(`Delete "${thread.title}"?`)) { await api.deleteThread(thread.id); reloadBoardRef.current(); }
      }},
    ]});
  }, [openThreadPage]);
  const handleIconCtxRef = useRef(handleIconCtx);
  handleIconCtxRef.current = handleIconCtx;

  /* ── Desktop context menu ── */
  const handleDesktopCtx = useCallback((e) => {
    e.preventDefault();
    if (!canEdit) return;
    const fp = reactFlow.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    setCtxMenu({ x: e.clientX, y: e.clientY, items: [
      { icon: "\u{1F9F5}", label: "New Thread", action: async () => {
        const t = await showPromptRef.current("Thread name:"); if (t?.trim()) { await api.createThread(projectId, t.trim()); reloadBoardRef.current(); }
      }},
      { icon: "\u{1F4DD}", label: "New Note", action: () => {
        setNodes(n => [...n, { id: `cnote-${Date.now()}`, type: "canvasNote", position: fp, style: { width: 200 },
          data: { content: "", color: "yellow", onUpdate: (...a) => handleCanvasNodeUpdateRef.current(...a), onDelete: (...a) => handleDeleteCanvasNodeRef.current(...a), onSave: () => debouncedSaveRef.current() } }]);
        setTimeout(() => debouncedSaveRef.current(), 0);
      }},
      { icon: "\u{1F4D0}", label: "New Area", action: () => {
        setNodes(n => [...n, { id: `folder-${Date.now()}`, type: "folder", position: fp, style: { width: 500, height: 300 },
          data: { title: "New Area", onUpdate: (...a) => handleCanvasNodeUpdateRef.current(...a), onDelete: (...a) => handleDeleteCanvasNodeRef.current(...a), onSave: () => debouncedSaveRef.current() } }]);
        setTimeout(() => debouncedSaveRef.current(), 0);
      }},
      { separator: true },
      { icon: "\u{1F4CF}", label: "Arrange Icons", action: () => {
        setNodes(nds => {
          const threads = nds.filter(n => n.type === "thread" && !n.parentId);
          const rest = nds.filter(n => n.type !== "thread" || n.parentId);
          return [...threads.map((n, i) => ({ ...n, position: { x: (i % COLS) * GAP_X + 20, y: Math.floor(i / COLS) * GAP_Y + 20 } })), ...rest];
        });
        setTimeout(() => debouncedSaveRef.current(), 0);
      }},
      { separator: true },
      { icon: showEdges ? "\u{1F441}" : "\u{1F517}", label: showEdges ? "Hide Links" : "Show Links", action: () => setShowEdges(s => !s) },
    ]});
  }, [canEdit, projectId, reactFlow, showEdges, setNodes]);

  /* ── Keyboard shortcuts ── */
  useEffect(() => {
    const handler = (e) => {
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT") return;
      if (e.key === "Escape") {
        if (ctxMenu) { setCtxMenu(null); return; }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key === "o") {
        e.preventDefault();
        const sel = reactFlow.getNodes().find(n => n.selected && n.type === "thread");
        if (sel) openThreadPage(sel.data.thread.id);
        return;
      }

      if (e.key === "Enter") {
        const sel = reactFlow.getNodes().find(n => n.selected && n.type === "thread");
        if (sel) {
          showPromptRef.current("Rename thread:", sel.data.thread.title).then(name => {
            if (name?.trim()) api.updateThread(sel.data.thread.id, { title: name.trim() }).then(() => reloadBoardRef.current());
          });
        }
        return;
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [ctxMenu, reactFlow, openThreadPage]);

  /* ── Focus mode bridge (Feed → Desktop) ── */
  const focusThread = useProjectStore((s) => s.focusThread);
  const clearFocusThread = useProjectStore((s) => s.clearFocusThread);

  useEffect(() => {
    if (!focusThread || loading) return;
    const { threadId, tab } = focusThread;
    clearFocusThread();

    // Find the node
    const allNodes = reactFlow.getNodes();
    const targetNode = allNodes.find(n => n.id === `thread-${threadId}`);
    if (!targetNode) return;

    // Center viewport on the node
    const nx = targetNode.position.x + (targetNode.measured?.width || 100) / 2;
    const ny = targetNode.position.y + (targetNode.measured?.height || 100) / 2;
    reactFlow.setCenter(nx, ny, { zoom: 1, duration: 400 });

    // Pulse animation on the icon
    const el = document.querySelector(`[data-id="thread-${threadId}"] .desktop-icon`);
    if (el) {
      el.classList.add("desktop-icon-pulse");
      setTimeout(() => el.classList.remove("desktop-icon-pulse"), 1500);
    }

    // Auto-open thread full page
    setTimeout(() => openThreadPage(threadId), 450);
  }, [focusThread, loading, reactFlow, clearFocusThread, openThreadPage]);

  /* ── Canvas save ── */
  const debouncedSave = useCallback(() => {
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      const cn = reactFlow.getNodes();
      const ce = reactFlow.getEdges();
      const vp = reactFlow.getViewport();
      api.saveCanvas(projectId, {
        nodes: cn.map(n => {
          const b = { id: n.id, type: n.type, position: n.position, width: n.style?.width || n.measured?.width, height: n.style?.height || n.measured?.height, parentId: n.parentId };
          if (n.type === "canvasNote") b.data = { content: n.data.content, color: n.data.color };
          else if (n.type === "folder") b.data = { title: n.data.title };
          return b;
        }),
        edges: ce.map(e => ({ id: e.id, source: e.source, target: e.target, label: e.label || "" })),
        viewport: vp,
      }).catch(console.error);
    }, 500);
  }, [projectId, reactFlow]);
  const debouncedSaveRef = useRef(debouncedSave);
  debouncedSaveRef.current = debouncedSave;

  const handleCanvasNodeUpdate = useCallback((nodeId, updates) => {
    setNodes(nds => nds.map(n => n.id === nodeId ? { ...n, data: { ...n.data, ...updates } } : n));
    setTimeout(() => debouncedSaveRef.current(), 0);
  }, [setNodes]);

  const handleDeleteCanvasNode = useCallback((nodeId) => {
    setNodes(nds => nds.filter(n => n.id !== nodeId));
    setEdges(eds => eds.filter(e => e.source !== nodeId && e.target !== nodeId));
    setTimeout(() => debouncedSaveRef.current(), 0);
  }, [setNodes, setEdges]);

  const handleCanvasNodeUpdateRef = useRef(handleCanvasNodeUpdate);
  const handleDeleteCanvasNodeRef = useRef(handleDeleteCanvasNode);
  handleCanvasNodeUpdateRef.current = handleCanvasNodeUpdate;
  handleDeleteCanvasNodeRef.current = handleDeleteCanvasNode;

  /* ── Reload board ── */
  const reloadBoard = useCallback(async () => {
    try {
      const board = await api.getBoard(projectId);
      setNodes(prev => {
        const map = {}; for (const n of prev) map[n.id] = n;
        const tNodes = board.threads.map((t, i) => {
          const ex = map[`thread-${t.id}`];
          return {
            id: `thread-${t.id}`, type: "thread",
            position: ex?.position || { x: (i % COLS) * GAP_X + 20, y: Math.floor(i / COLS) * GAP_Y + 20 },
            parentId: ex?.parentId,
            style: ex?.style,
            data: { thread: t, onDoubleClick: th => handleDblClickRef.current(th), onContextMenu: (e, th) => handleIconCtxRef.current(e, th), onSave: () => debouncedSaveRef.current() },
          };
        });
        const other = prev.filter(n => n.type !== "thread");
        return [...tNodes, ...other].sort((a, b) => (a.type === "folder" ? -1 : 0) - (b.type === "folder" ? -1 : 0));
      });
    } catch (err) { console.error(err); }
  }, [projectId, setNodes]);
  const reloadBoardRef = useRef(reloadBoard);
  reloadBoardRef.current = reloadBoard;

  /* ── Initial load ── */
  useEffect(() => {
    if (!projectId) return;
    setLoading(true);
    canvasInitRef.current = false;
    Promise.all([api.getBoard(projectId), api.getCanvas(projectId)]).then(([board, canvasRes]) => {
      const canvas = canvasRes?.canvas_data;
      const saved = {}, extra = [];
      if (canvas?.nodes) for (const n of canvas.nodes) { if (n.type === "thread") saved[n.id] = n; else extra.push(n); }

      const tNodes = board.threads.map((t, i) => {
        const s = saved[`thread-${t.id}`];
        const savedStyle = s?.width ? { width: s.width, height: s.height } : undefined;
        return {
          id: `thread-${t.id}`, type: "thread",
          position: s?.position || { x: (i % COLS) * GAP_X + 20, y: Math.floor(i / COLS) * GAP_Y + 20 },
          parentId: s?.parentId,
          style: savedStyle,
          data: { thread: t, onDoubleClick: th => handleDblClickRef.current(th), onContextMenu: (e, th) => handleIconCtxRef.current(e, th), onSave: () => debouncedSaveRef.current() },
        };
      });

      const eNodes = extra.map(n => ({
        id: n.id, type: n.type,
        position: n.position || { x: 0, y: 0 },
        style: { width: n.width || (n.type === "folder" ? 500 : 200), height: n.height || (n.type === "folder" ? 300 : undefined) },
        parentId: n.parentId,
        data: { ...(n.data || {}), onUpdate: (...a) => handleCanvasNodeUpdateRef.current(...a), onDelete: (...a) => handleDeleteCanvasNodeRef.current(...a), onSave: () => debouncedSaveRef.current() },
      }));

      setNodes([...tNodes, ...eNodes].sort((a, b) => (a.type === "folder" ? -1 : 0) - (b.type === "folder" ? -1 : 0)));
      setEdges((canvas?.edges || []).map(e => ({ id: e.id, source: e.source, target: e.target, label: e.label || "", type: "smoothstep", markerEnd: { type: MarkerType.ArrowClosed } })));

      if (canvas?.viewport) setTimeout(() => { reactFlow.setViewport(canvas.viewport); canvasInitRef.current = true; }, 100);
      else canvasInitRef.current = true;
    }).catch(console.error).finally(() => setLoading(false));
  }, [projectId]);

  const onConnect = useCallback((c) => {
    setEdges(eds => addEdge({ ...c, type: "smoothstep", markerEnd: { type: MarkerType.ArrowClosed } }, eds));
    setShowEdges(true);
    setTimeout(() => debouncedSaveRef.current(), 0);
  }, [setEdges]);

  const onNodeDragStop = useCallback((_, dn) => {
    if (dn.type === "folder") { debouncedSaveRef.current(); return; }
    const all = reactFlow.getNodes();
    const folders = all.filter(n => n.type === "folder" && n.id !== dn.id);
    let ax = dn.position.x, ay = dn.position.y;
    if (dn.parentId) { const p = all.find(n => n.id === dn.parentId); if (p) { ax += p.position.x; ay += p.position.y; } }
    const cx = ax + (dn.measured?.width || 100) / 2, cy = ay + (dn.measured?.height || 100) / 2;
    let np;
    for (const f of folders) {
      const fw = f.measured?.width || f.style?.width || 500, fh = f.measured?.height || f.style?.height || 300;
      if (cx >= f.position.x && cx <= f.position.x + fw && cy >= f.position.y && cy <= f.position.y + fh) { np = f.id; break; }
    }
    if (np !== dn.parentId) {
      setNodes(nds => nds.map(n => {
        if (n.id !== dn.id) return n;
        if (np) { const par = all.find(p => p.id === np); return { ...n, parentId: np, position: { x: ax - (par?.position.x || 0), y: ay - (par?.position.y || 0) } }; }
        return { ...n, parentId: undefined, position: { x: ax, y: ay } };
      }));
    }
    debouncedSaveRef.current();
  }, [reactFlow, setNodes]);

  const onEdgesDelete = useCallback(() => { setTimeout(() => debouncedSaveRef.current(), 0); }, []);

  /* ── Toolbar actions ── */
  const addThread = async () => { const t = await showPromptRef.current("Thread name:"); if (t?.trim()) { await api.createThread(projectId, t.trim()); reloadBoardRef.current(); } };
  const addNote = () => {
    const c = reactFlow.screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
    setNodes(n => [...n, { id: `cnote-${Date.now()}`, type: "canvasNote", position: c, style: { width: 200 },
      data: { content: "", color: "yellow", onUpdate: (...a) => handleCanvasNodeUpdateRef.current(...a), onDelete: (...a) => handleDeleteCanvasNodeRef.current(...a), onSave: () => debouncedSaveRef.current() } }]);
    setTimeout(() => debouncedSaveRef.current(), 0);
  };
  const addArea = () => {
    const c = reactFlow.screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
    setNodes(n => [...n, { id: `folder-${Date.now()}`, type: "folder", position: c, style: { width: 500, height: 300 },
      data: { title: "New Area", onUpdate: (...a) => handleCanvasNodeUpdateRef.current(...a), onDelete: (...a) => handleDeleteCanvasNodeRef.current(...a), onSave: () => debouncedSaveRef.current() } }]);
    setTimeout(() => debouncedSaveRef.current(), 0);
  };

  if (loading) return <div className="cb-loading">Loading workspace...</div>;

  return (
    <div className="cb" ref={boardRef}>
      {canEdit && (
        <div className="cb-toolbar">
          <button className="cb-toolbar-btn" onClick={addThread}>
            <Icon name="add" /><span>Thread</span>
          </button>
          <button className="cb-toolbar-btn" onClick={addNote}>
            <Icon name="sticky_note_2" /><span>Note</span>
          </button>
          <button className="cb-toolbar-btn" onClick={addArea}>
            <Icon name="dashboard" /><span>Area</span>
          </button>
          <div className="cb-toolbar-sep" />
          <button className={`cb-toolbar-btn ${showEdges ? "cb-toolbar-btn-active" : ""}`}
            onClick={() => setShowEdges(s => !s)}>
            <Icon name={showEdges ? "visibility_off" : "link"} />
            <span>{showEdges ? "Hide" : "Links"}</span>
          </button>
        </div>
      )}

      <ReactFlow
        nodes={nodes}
        edges={showEdges ? edges : []}
        onNodesChange={onNodesChange}
        onEdgesChange={showEdges ? onEdgesChange : undefined}
        onConnect={onConnect}
        onNodeDragStop={onNodeDragStop}
        onEdgesDelete={onEdgesDelete}
        nodeTypes={nodeTypes}
        defaultEdgeOptions={defaultEdgeOptions}
        fitView={!canvasInitRef.current}
        fitViewOptions={{ padding: 0.3 }}
        deleteKeyCode="Backspace"
        connectionLineStyle={{ strokeWidth: 2, stroke: "rgba(144,147,255,0.5)" }}
        connectionRadius={24}
        snapToGrid
        snapGrid={SNAP_GRID}
        minZoom={0.1}
        maxZoom={3}
        zoomOnScroll
        panOnScroll={false}
        panOnDrag
        selectionOnDrag={false}
        onPaneContextMenu={handleDesktopCtx}
        onPaneClick={() => { setCtxMenu(null); setQuickEditThread(null); }}
        onNodeClick={(e, node) => { if (node.type === "thread") setQuickEditThread(node.data.thread); }}
      >
        <Background variant="dots" gap={24} size={1.2} color="#47474e" />
        <Controls className="cb-controls" showInteractive={false} />
      </ReactFlow>

      {/* Quick Edit Panel */}
      {quickEditThread && (
        <QuickEditPanel
          thread={quickEditThread}
          canEdit={canEdit}
          onClose={() => setQuickEditThread(null)}
          onOpenFull={(thread) => { setQuickEditThread(null); openThreadPage(thread.id); }}
          onReload={() => reloadBoardRef.current()}
          showPrompt={showPrompt}
          showConfirm={showConfirm}
        />
      )}

      {/* FAB */}
      {canEdit && (
        <button className="cb-fab" onClick={addThread} title="New Thread">
          <Icon name="add" filled />
        </button>
      )}

      {/* Canvas Insight Widget */}
      <CanvasInsight
        threadCount={nodes.filter(n => n.type === "thread").length}
        noteCount={nodes.filter(n => n.type === "canvasNote").length}
        linkCount={edges.length}
        threads={nodes.filter(n => n.type === "thread").map(n => n.data?.thread).filter(Boolean)}
      />

      {/* Context Menu */}
      {ctxMenu && <ContextMenu x={ctxMenu.x} y={ctxMenu.y} items={ctxMenu.items} onClose={() => setCtxMenu(null)} />}

      {/* Prompt Dialog */}
      {promptModal && (
        <PromptDialog
          title={promptModal.title}
          defaultValue={promptModal.defaultValue}
          onConfirm={promptModal.onConfirm}
          onCancel={promptModal.onCancel}
        />
      )}

      {/* Confirm Dialog */}
      {confirmModal && (
        <ConfirmDialog
          message={confirmModal.message}
          onConfirm={confirmModal.onConfirm}
          onCancel={confirmModal.onCancel}
        />
      )}
    </div>
  );
}

export default function CanvasBoard(props) {
  return (
    <ReactFlowProvider>
      <CanvasBoardInner {...props} />
    </ReactFlowProvider>
  );
}
