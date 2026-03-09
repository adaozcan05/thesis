import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  Handle,
  Position,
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

/* ─── Constants ─── */
const COLS = 8;
const GAP_X = 110;
const GAP_Y = 110;
const SNAP_GRID = [96, 96];

/* ─── Helpers ─── */
function getThreadIcon(thread) {
  const s = thread.status || "active";
  if (s === "blocked") return "\u{1F6AB}";
  if (s === "done") return "\u2705";
  if (thread.tasks?.length && !thread.chats?.length && !thread.documents?.length) return "\u2611\uFE0F";
  if (thread.documents?.length && !thread.chats?.length) return "\u{1F4C4}";
  if (thread.chats?.length) return "\u{1F4AC}";
  return "\u{1F4C1}";
}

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

function getWinStore(pid) {
  try { return JSON.parse(localStorage.getItem(`pb-wins-${pid}`) || "{}"); }
  catch { return {}; }
}
function saveWinStore(pid, key, pos, size) {
  const s = getWinStore(pid);
  s[key] = { pos, size };
  localStorage.setItem(`pb-wins-${pid}`, JSON.stringify(s));
}

/* ═══════════════════════════════════════════
   ThreadNode — Desktop Icon
   ═══════════════════════════════════════════ */
function ThreadNode({ data }) {
  const { thread, onDoubleClick, onContextMenu } = data;
  const status = thread.status || "active";
  const tooltip = [
    status.charAt(0).toUpperCase() + status.slice(1),
    thread.owner_email ? thread.owner_email.split("@")[0] : "Unassigned",
    thread.last_activity ? timeAgo(thread.last_activity) : "",
  ].filter(Boolean).join(" \u00B7 ");

  return (
    <>
      <Handle type="target" position={Position.Top} id="top" />
      <Handle type="target" position={Position.Left} id="left" />
      <Handle type="source" position={Position.Bottom} id="bottom" />
      <Handle type="source" position={Position.Right} id="right" />
      <div
        className={`desktop-icon ${status === "done" ? "desktop-icon-done" : ""}`}
        onDoubleClick={(e) => { e.stopPropagation(); onDoubleClick(thread); }}
        onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); onContextMenu(e, thread); }}
      >
        <div className="desktop-icon-graphic">
          <span className="desktop-icon-emoji">{getThreadIcon(thread)}</span>
          <span className="desktop-icon-dot" style={{ background: getStatusDotColor(thread) }} />
        </div>
        <span className="desktop-icon-label">{thread.title}</span>
        <div className="desktop-icon-tooltip">{tooltip}</div>
      </div>
    </>
  );
}

/* ═══════════════════════════════════════════
   StickyNode — Canvas Note
   ═══════════════════════════════════════════ */
function StickyNode({ id, data }) {
  const { content, color, onUpdate, onDelete } = data;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(content || "");
  useEffect(() => { setText(content || ""); }, [content]);
  const save = () => { setEditing(false); if (text !== content) onUpdate(id, { content: text }); };

  return (
    <>
      <Handle type="target" position={Position.Top} id="top" />
      <Handle type="target" position={Position.Left} id="left" />
      <Handle type="source" position={Position.Bottom} id="bottom" />
      <Handle type="source" position={Position.Right} id="right" />
      <div className={`desktop-note desktop-note-${color || "yellow"}`} onDoubleClick={() => !editing && setEditing(true)}>
        <button className="desktop-note-delete" onClick={() => onDelete(id)}>&times;</button>
        {editing ? (
          <textarea className="desktop-note-edit" value={text} onChange={(e) => setText(e.target.value)}
            onBlur={save} onKeyDown={(e) => { if (e.key === "Escape") save(); }} autoFocus />
        ) : (
          <div className="desktop-note-content">{content || "Double-click to edit..."}</div>
        )}
      </div>
    </>
  );
}

/* ═══════════════════════════════════════════
   AreaNode — Grouping Zone (renamed from Folder)
   ═══════════════════════════════════════════ */
function AreaNode({ id, data }) {
  const { title, onUpdate, onDelete } = data;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(title || "");
  useEffect(() => { setName(title || ""); }, [title]);
  const save = () => { setEditing(false); if (name !== title) onUpdate(id, { title: name }); };

  return (
    <div className="desktop-area-zone" style={{ width: "100%", height: "100%" }}>
      <div className="desktop-area-header">
        {editing ? (
          <input className="desktop-area-input" value={name} onChange={(e) => setName(e.target.value)}
            onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") { setName(title || ""); setEditing(false); } }} autoFocus />
        ) : (
          <span className="desktop-area-title" onDoubleClick={() => setEditing(true)}>{title || "Untitled Area"}</span>
        )}
        <button className="desktop-area-delete" onClick={() => onDelete(id)}>&times;</button>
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
    <div className="ctx-menu" style={{ left: x, top: y }} ref={ref}>
      {items.map((item, i) =>
        item.separator ? <div key={i} className="ctx-menu-sep" /> : (
          <button key={i} className={`ctx-menu-item ${item.danger ? "ctx-menu-danger" : ""}`}
            onClick={() => { item.action(); onClose(); }}>
            {item.icon && <span className="ctx-menu-icon">{item.icon}</span>}
            {item.label}
          </button>
        )
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════
   FloatingWindow — Thread detail (multi-instance)
   ═══════════════════════════════════════════ */
function FloatingWindow({
  thread, canEdit, canAdmin, pos, size, zIndex, minimized, maximized,
  initialTab, onClose, onFocus, onMinimize, onMaximize, onReload,
  onOpenChat, onOpenDocument, onPosChange, onSizeChange,
}) {
  const [activeTab, setActiveTab] = useState(initialTab || "chat");
  useEffect(() => { if (initialTab) setActiveTab(initialTab); }, [initialTab]);
  const [addMenu, setAddMenu] = useState(false);
  const [addingType, setAddingType] = useState(null);
  const [cardTitle, setCardTitle] = useState("");
  const [status, setStatus] = useState(thread.status || "active");
  const [editingNext, setEditingNext] = useState(false);
  const [nextStep, setNextStep] = useState(thread.next_step || "");
  const addRef = useRef(null);

  useEffect(() => { setStatus(thread.status || "active"); }, [thread.status]);
  useEffect(() => { setNextStep(thread.next_step || ""); }, [thread.next_step]);

  useEffect(() => {
    if (!addMenu) return;
    const h = (e) => { if (addRef.current && !addRef.current.contains(e.target)) setAddMenu(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [addMenu]);

  const handleDrag = (e) => {
    if (maximized) return;
    if (e.target.closest("button") || e.target.closest("select") || e.target.closest("input")) return;
    e.preventDefault();
    const sx = e.clientX - pos.x, sy = e.clientY - pos.y;
    const move = (ev) => onPosChange({ x: ev.clientX - sx, y: ev.clientY - sy });
    const up = () => { document.removeEventListener("mousemove", move); document.removeEventListener("mouseup", up); };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  };

  const handleResize = (e) => {
    if (maximized) return;
    e.preventDefault(); e.stopPropagation();
    const sx = e.clientX, sy = e.clientY, sw = size.w, sh = size.h;
    const move = (ev) => onSizeChange({ w: Math.max(360, sw + ev.clientX - sx), h: Math.max(300, sh + ev.clientY - sy) });
    const up = () => { document.removeEventListener("mousemove", move); document.removeEventListener("mouseup", up); };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  };

  const createCard = async () => {
    if (!addingType || (!cardTitle.trim() && addingType !== "sticky")) return;
    try {
      if (addingType === "chat") await api.createChannel(thread.id, cardTitle.trim(), "ai_chat");
      else if (addingType === "document") await api.createDocument(thread.id, cardTitle.trim());
      else if (addingType === "sticky") await api.createStickyNote(thread.id, cardTitle.trim() || "New note");
      else if (addingType === "task") await api.createTask(thread.id, cardTitle.trim());
    } catch (err) { console.error(err); }
    setAddingType(null); setCardTitle(""); onReload();
  };

  const changeStatus = async (s) => {
    const update = { status: s };
    if (s === "blocked") { const r = prompt("Why is this blocked?"); if (!r) return; update.blocker_reason = r; }
    await api.updateThread(thread.id, update); setStatus(s); onReload();
  };

  const saveNext = async () => {
    setEditingNext(false);
    if (nextStep !== (thread.next_step || "")) {
      await api.updateThread(thread.id, { next_step: nextStep || null }); onReload();
    }
  };

  const deleteThread = async () => {
    if (!confirm(`Delete "${thread.title}" and all contents?`)) return;
    await api.deleteThread(thread.id); onClose(); onReload();
  };

  const toggleTask = async (id, done) => { await api.updateTask(id, { done: !done }); onReload(); };

  const deleteItem = async (type, id) => {
    try {
      if (type === "chat") await api.deleteChannel(id);
      else if (type === "document") await api.deleteDocument(id);
      else if (type === "sticky") await api.deleteStickyNote(id);
      else if (type === "task") await api.deleteTask(id);
    } catch (err) { console.error(err); }
    onReload();
  };

  if (minimized) return null;

  const tabs = [
    { id: "chat", label: "Chat", count: thread.chats?.length || 0 },
    { id: "tasks", label: "Tasks", count: thread.tasks?.length || 0 },
    { id: "docs", label: "Docs", count: thread.documents?.length || 0 },
    { id: "notes", label: "Notes", count: thread.sticky_notes?.length || 0 },
  ];
  const tasksDone = thread.tasks?.filter(t => t.done).length || 0;
  const tasksTotal = thread.tasks?.length || 0;

  const style = maximized
    ? { left: 0, top: 0, width: "100%", height: "100%", zIndex, borderRadius: 0 }
    : { left: pos.x, top: pos.y, width: size.w, height: size.h, zIndex };

  return (
    <div className="float-win" style={style} onMouseDown={onFocus}>
      {/* Title bar */}
      <div className="float-win-titlebar" onMouseDown={handleDrag}>
        <div className="float-win-titlebar-left">
          <span className="float-win-icon">{getThreadIcon(thread)}</span>
          <span className="float-win-title">{thread.title}</span>
        </div>
        <div className="float-win-titlebar-right">
          {canEdit && (
            <select className="float-win-status-select" value={status} onChange={(e) => changeStatus(e.target.value)}>
              <option value="active">Active</option>
              <option value="blocked">Blocked</option>
              <option value="done">Done</option>
            </select>
          )}
          <button className="float-win-btn" onClick={onMinimize} title="Minimize">&ndash;</button>
          <button className="float-win-btn" onClick={onMaximize} title={maximized ? "Restore" : "Maximize"}>
            {maximized ? "\u229F" : "\u25A1"}
          </button>
          <button className="float-win-close" onClick={onClose} title="Close">&times;</button>
        </div>
      </div>

      {/* Next step + blocker */}
      <div className="float-win-nextstep">
        {editingNext ? (
          <input className="float-win-nextstep-input" value={nextStep}
            onChange={(e) => setNextStep(e.target.value)} onBlur={saveNext}
            onKeyDown={(e) => { if (e.key === "Enter") saveNext(); if (e.key === "Escape") { setNextStep(thread.next_step || ""); setEditingNext(false); } }}
            placeholder="What's the next step?" autoFocus />
        ) : (
          <div className="float-win-nextstep-display" onClick={() => canEdit && setEditingNext(true)}>
            <span className="float-win-nextstep-label">Next:</span>
            <span className={nextStep ? "" : "float-win-nextstep-empty"}>
              {nextStep || (canEdit ? "Click to set..." : "\u2014")}
            </span>
          </div>
        )}
        {status === "blocked" && thread.blocker_reason && (
          <div className="float-win-blocker">{"\u{1F6AB}"} {thread.blocker_reason}</div>
        )}
      </div>

      {/* Info bar */}
      <div className="float-win-info">
        <span className={`float-win-status-dot float-win-status-${status}`} />
        <span className="float-win-status-label">{status}</span>
        {thread.owner_email && (
          <span className="float-win-owner">{thread.owner_email.split("@")[0]}</span>
        )}
      </div>

      {/* Tabs */}
      <div className="float-win-tabs">
        {tabs.map((t) => (
          <button key={t.id} className={`float-win-tab ${activeTab === t.id ? "float-win-tab-active" : ""}`}
            onClick={() => setActiveTab(t.id)}>
            {t.label}
            {t.count > 0 && <span className="float-win-tab-count">{t.id === "tasks" ? `${tasksDone}/${tasksTotal}` : t.count}</span>}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="float-win-body">
        {activeTab === "chat" && (
          <div className="float-win-list">
            {thread.chats?.map((ch) => (
              <div key={ch.id} className="float-win-item float-win-item-clickable"
                onClick={() => onOpenChat(ch.id, thread.id, ch.name)}>
                <span className="float-win-item-icon">{ch.type === "ai_chat" ? "\u{1F4AC}" : "\u{1F4DD}"}</span>
                <span className="float-win-item-name">{ch.name}</span>
                <span className="float-win-item-meta">{ch.message_count} msgs</span>
                {canEdit && <button className="float-win-item-delete"
                  onClick={(e) => { e.stopPropagation(); deleteItem("chat", ch.id); }}>&times;</button>}
              </div>
            ))}
            {!thread.chats?.length && <div className="float-win-empty">No chats yet</div>}
          </div>
        )}

        {activeTab === "tasks" && (
          <div className="float-win-list">
            {thread.tasks?.map((task) => (
              <div key={task.id} className={`float-win-item ${task.done ? "float-win-item-done" : ""}`}>
                <label className="float-win-task-check">
                  <input type="checkbox" checked={task.done} onChange={() => toggleTask(task.id, task.done)} />
                </label>
                <span className={`float-win-item-name ${task.done ? "float-win-name-done" : ""}`}>{task.title}</span>
                {task.due_date && <span className="float-win-item-meta">{new Date(task.due_date).toLocaleDateString()}</span>}
                {canEdit && <button className="float-win-item-delete" onClick={() => deleteItem("task", task.id)}>&times;</button>}
              </div>
            ))}
            {!thread.tasks?.length && <div className="float-win-empty">No tasks yet</div>}
          </div>
        )}

        {activeTab === "docs" && (
          <div className="float-win-list">
            {thread.documents?.map((doc) => (
              <div key={doc.id} className="float-win-item float-win-item-clickable"
                onClick={() => onOpenDocument(doc.id, thread.id)}>
                <span className="float-win-item-icon">{"\u{1F4C4}"}</span>
                <span className="float-win-item-name">{doc.title}</span>
                {canEdit && <button className="float-win-item-delete"
                  onClick={(e) => { e.stopPropagation(); deleteItem("document", doc.id); }}>&times;</button>}
              </div>
            ))}
            {!thread.documents?.length && <div className="float-win-empty">No documents yet</div>}
          </div>
        )}

        {activeTab === "notes" && (
          <div className="float-win-list">
            {thread.sticky_notes?.map((note) => (
              <div key={note.id} className="float-win-item">
                <span className="float-win-item-icon">{"\u{1F4CC}"}</span>
                <span className="float-win-item-name">{note.content}</span>
                {canEdit && <button className="float-win-item-delete" onClick={() => deleteItem("sticky", note.id)}>&times;</button>}
              </div>
            ))}
            {!thread.sticky_notes?.length && <div className="float-win-empty">No notes yet</div>}
          </div>
        )}
      </div>

      {/* Footer: + New dropdown */}
      {canEdit && (
        <div className="float-win-footer">
          {addingType ? (
            <div className="float-win-add-form">
              <input value={cardTitle} onChange={(e) => setCardTitle(e.target.value)}
                placeholder={addingType === "sticky" ? "Note text..." : `${addingType} name...`}
                onKeyDown={(e) => { if (e.key === "Enter") createCard(); if (e.key === "Escape") setAddingType(null); }}
                autoFocus />
              <button className="float-win-add-confirm" onClick={createCard}>Add</button>
              <button className="float-win-add-cancel" onClick={() => setAddingType(null)}>&times;</button>
            </div>
          ) : (
            <div className="float-win-add-wrap" ref={addRef}>
              <button className="float-win-add-trigger" onClick={() => setAddMenu(!addMenu)}>+ New</button>
              {addMenu && (
                <div className="float-win-add-dropdown">
                  <button onClick={() => { setAddingType("chat"); setAddMenu(false); }}>{"\u{1F4AC}"} Chat</button>
                  <button onClick={() => { setAddingType("task"); setAddMenu(false); }}>{"\u2611\uFE0F"} Task</button>
                  <button onClick={() => { setAddingType("document"); setAddMenu(false); }}>{"\u{1F4C4}"} Document</button>
                  <button onClick={() => { setAddingType("sticky"); setAddMenu(false); }}>{"\u{1F4CC}"} Note</button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {!maximized && <div className="float-win-resize" onMouseDown={handleResize} />}
      {canAdmin && <button className="float-win-delete-btn" onClick={deleteThread} title="Delete thread">{"\u{1F5D1}"}</button>}
    </div>
  );
}

/* ═══════════════════════════════════════════
   CanvasBoardInner — Main workspace
   ═══════════════════════════════════════════ */
function CanvasBoardInner({ projectId, projectRole, currentUserId, onOpenChat, onOpenDocument }) {
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [loading, setLoading] = useState(true);
  const [showEdges, setShowEdges] = useState(false);
  const [windows, setWindows] = useState({});
  const [topZ, setTopZ] = useState(100);
  const [ctxMenu, setCtxMenu] = useState(null);
  const reactFlow = useReactFlow();
  const saveTimerRef = useRef(null);
  const canvasInitRef = useRef(false);
  const boardRef = useRef(null);

  const canEdit = projectRole !== "viewer";
  const canAdmin = projectRole === "owner" || projectRole === "admin";

  const onOpenChatRef = useRef(onOpenChat);
  const onOpenDocumentRef = useRef(onOpenDocument);
  onOpenChatRef.current = onOpenChat;
  onOpenDocumentRef.current = onOpenDocument;

  const nodeTypes = useMemo(() => ({ thread: ThreadNode, canvasNote: StickyNode, folder: AreaNode }), []);
  const defaultEdgeOptions = useMemo(() => ({ type: "smoothstep", markerEnd: { type: MarkerType.ArrowClosed }, style: { strokeWidth: 2 } }), []);

  /* ── Window management ── */
  const openWindow = useCallback((thread, tab) => {
    const key = `thread-${thread.id}`;
    setTopZ(z => {
      setWindows(prev => {
        if (prev[key]) {
          return { ...prev, [key]: { ...prev[key], minimized: false, zIndex: z + 1, activeTab: tab || prev[key].activeTab || "chat" } };
        }
        const saved = getWinStore(projectId)[key];
        const off = Object.keys(prev).length * 30;
        return { ...prev, [key]: {
          type: "thread", data: thread,
          pos: saved?.pos || { x: 200 + off, y: 80 + off },
          size: saved?.size || { w: 480, h: 520 },
          minimized: false, maximized: false, zIndex: z + 1, activeTab: tab || "chat",
        }};
      });
      return z + 1;
    });
  }, [projectId]);

  const closeWindow = useCallback((key) => {
    setWindows(prev => {
      const w = prev[key];
      if (w) saveWinStore(projectId, key, w.pos, w.size);
      const { [key]: _, ...rest } = prev;
      return rest;
    });
  }, [projectId]);

  const focusWindow = useCallback((key) => {
    setTopZ(z => { setWindows(p => ({ ...p, [key]: { ...p[key], zIndex: z + 1 } })); return z + 1; });
  }, []);

  const minimizeWindow = useCallback((key) => {
    setWindows(p => ({ ...p, [key]: { ...p[key], minimized: true } }));
  }, []);

  const maximizeWindow = useCallback((key) => {
    setWindows(p => ({ ...p, [key]: { ...p[key], maximized: !p[key].maximized } }));
  }, []);

  const updateWinPos = useCallback((key, pos) => {
    setWindows(p => ({ ...p, [key]: { ...p[key], pos } }));
  }, []);

  const updateWinSize = useCallback((key, size) => {
    setWindows(p => ({ ...p, [key]: { ...p[key], size } }));
  }, []);

  const openWindowRef = useRef(openWindow);
  openWindowRef.current = openWindow;

  /* ── Double-click opens window ── */
  const handleDblClick = useCallback((thread) => { openWindowRef.current(thread); }, []);
  const handleDblClickRef = useRef(handleDblClick);
  handleDblClickRef.current = handleDblClick;

  /* ── Icon context menu ── */
  const handleIconCtx = useCallback((e, thread) => {
    setCtxMenu({ x: e.clientX, y: e.clientY, items: [
      { icon: "\u{1F4C2}", label: "Open", action: () => openWindowRef.current(thread) },
      { icon: "\u270F\uFE0F", label: "Rename", action: async () => {
        const n = prompt("Rename thread:", thread.title);
        if (n?.trim()) { await api.updateThread(thread.id, { title: n.trim() }); reloadBoardRef.current(); }
      }},
      { separator: true },
      { icon: "\u{1F7E2}", label: "Set Active", action: async () => { await api.updateThread(thread.id, { status: "active" }); reloadBoardRef.current(); }},
      { icon: "\u{1F534}", label: "Set Blocked", action: async () => {
        const r = prompt("Why is this blocked?");
        if (r) { await api.updateThread(thread.id, { status: "blocked", blocker_reason: r }); reloadBoardRef.current(); }
      }},
      { icon: "\u2705", label: "Set Done", action: async () => { await api.updateThread(thread.id, { status: "done" }); reloadBoardRef.current(); }},
      { separator: true },
      { icon: "\u{1F5D1}", label: "Delete", danger: true, action: async () => {
        if (confirm(`Delete "${thread.title}"?`)) { await api.deleteThread(thread.id); closeWindow(`thread-${thread.id}`); reloadBoardRef.current(); }
      }},
    ]});
  }, [closeWindow]);
  const handleIconCtxRef = useRef(handleIconCtx);
  handleIconCtxRef.current = handleIconCtx;

  /* ── Desktop context menu ── */
  const handleDesktopCtx = useCallback((e) => {
    e.preventDefault();
    if (!canEdit) return;
    const fp = reactFlow.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    setCtxMenu({ x: e.clientX, y: e.clientY, items: [
      { icon: "\u{1F9F5}", label: "New Thread", action: async () => {
        const t = prompt("Thread name:"); if (t?.trim()) { await api.createThread(projectId, t.trim()); reloadBoardRef.current(); }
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
        const open = Object.entries(windows).filter(([, w]) => !w.minimized);
        if (open.length) { const top = open.sort((a, b) => b[1].zIndex - a[1].zIndex)[0]; closeWindow(top[0]); }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key === "o") {
        e.preventDefault();
        const sel = reactFlow.getNodes().find(n => n.selected && n.type === "thread");
        if (sel) openWindowRef.current(sel.data.thread);
        return;
      }

      if (e.key === "Enter") {
        const sel = reactFlow.getNodes().find(n => n.selected && n.type === "thread");
        if (sel) {
          const name = prompt("Rename thread:", sel.data.thread.title);
          if (name?.trim()) api.updateThread(sel.data.thread.id, { title: name.trim() }).then(() => reloadBoardRef.current());
        }
        return;
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [windows, ctxMenu, closeWindow, reactFlow]);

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

    // Auto-open the floating window
    const thread = targetNode.data?.thread;
    if (thread) {
      setTimeout(() => openWindowRef.current(thread, tab), 450);
    }
  }, [focusThread, loading, reactFlow, clearFocusThread]);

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
            data: { thread: t, onDoubleClick: th => handleDblClickRef.current(th), onContextMenu: (e, th) => handleIconCtxRef.current(e, th) },
          };
        });
        setWindows(p => {
          const u = { ...p };
          for (const k in u) if (u[k].type === "thread") {
            const fresh = board.threads.find(t => `thread-${t.id}` === k);
            if (fresh) u[k] = { ...u[k], data: fresh };
          }
          return u;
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
        return {
          id: `thread-${t.id}`, type: "thread",
          position: s?.position || { x: (i % COLS) * GAP_X + 20, y: Math.floor(i / COLS) * GAP_Y + 20 },
          parentId: s?.parentId,
          data: { thread: t, onDoubleClick: th => handleDblClickRef.current(th), onContextMenu: (e, th) => handleIconCtxRef.current(e, th) },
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
  const addThread = async () => { const t = prompt("Thread name:"); if (t?.trim()) { await api.createThread(projectId, t.trim()); reloadBoardRef.current(); } };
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

  const minimizedWins = Object.entries(windows).filter(([, w]) => w.minimized);

  if (loading) return <div className="canvas-board-loading">Loading workspace...</div>;

  return (
    <div className="canvas-board" ref={boardRef}>
      {canEdit && (
        <div className="canvas-toolbar">
          <button className="canvas-toolbar-btn" onClick={addThread}>+ Thread</button>
          <button className="canvas-toolbar-btn" onClick={addNote}>+ Note</button>
          <button className="canvas-toolbar-btn" onClick={addArea}>+ Area</button>
          <div className="canvas-toolbar-sep" />
          <button className={`canvas-toolbar-btn ${showEdges ? "canvas-toolbar-btn-active" : ""}`}
            onClick={() => setShowEdges(s => !s)}>
            {showEdges ? "Hide Links" : "Links"}
          </button>
        </div>
      )}

      <ReactFlow
        nodes={nodes}
        edges={showEdges ? edges : []}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={showEdges ? onConnect : undefined}
        onNodeDragStop={onNodeDragStop}
        onEdgesDelete={onEdgesDelete}
        nodeTypes={nodeTypes}
        defaultEdgeOptions={defaultEdgeOptions}
        fitView={!canvasInitRef.current}
        fitViewOptions={{ padding: 0.3 }}
        deleteKeyCode="Backspace"
        connectionLineStyle={{ strokeWidth: 2 }}
        snapToGrid
        snapGrid={SNAP_GRID}
        onPaneContextMenu={handleDesktopCtx}
        onPaneClick={() => setCtxMenu(null)}
      >
        <Background gap={SNAP_GRID[0]} size={1} />
        <Controls />
      </ReactFlow>

      {/* Floating Windows */}
      {Object.entries(windows).map(([key, win]) => (
        <FloatingWindow
          key={key} thread={win.data} canEdit={canEdit} canAdmin={canAdmin}
          pos={win.pos} size={win.size} zIndex={win.zIndex}
          minimized={win.minimized} maximized={win.maximized}
          initialTab={win.activeTab}
          onClose={() => closeWindow(key)} onFocus={() => focusWindow(key)}
          onMinimize={() => minimizeWindow(key)} onMaximize={() => maximizeWindow(key)}
          onReload={() => reloadBoardRef.current()}
          onOpenChat={(...a) => onOpenChatRef.current(...a)}
          onOpenDocument={(...a) => onOpenDocumentRef.current(...a)}
          onPosChange={(p) => updateWinPos(key, p)} onSizeChange={(s) => updateWinSize(key, s)}
        />
      ))}

      {/* Dock strip for minimized windows */}
      {minimizedWins.length > 0 && (
        <div className="win-dock">
          {minimizedWins.map(([key, win]) => (
            <button key={key} className="win-dock-chip"
              onClick={() => { setTopZ(z => { setWindows(p => ({ ...p, [key]: { ...p[key], minimized: false, zIndex: z + 1 } })); return z + 1; }); }}>
              <span className="win-dock-icon">{getThreadIcon(win.data)}</span>
              <span className="win-dock-label">{win.data.title}</span>
            </button>
          ))}
        </div>
      )}

      {/* Context Menu */}
      {ctxMenu && <ContextMenu x={ctxMenu.x} y={ctxMenu.y} items={ctxMenu.items} onClose={() => setCtxMenu(null)} />}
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
