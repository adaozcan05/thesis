import { useState, useEffect, useRef } from "react";
import { api } from "../api";
import useProjectStore from "../stores/projectStore";

function getStatusDot(status) {
  const s = status || "active";
  if (s === "blocked") return "#ef4444";
  if (s === "done") return "#22c55e";
  return "#3b82f6";
}

export default function ThreadDetailPanel({ thread, canEdit, canAdmin, onClose, onReload }) {
  const openChat = useProjectStore((s) => s.openChat);
  const openDocument = useProjectStore((s) => s.openDocument);

  const [activeTab, setActiveTab] = useState("chat");
  const [addMenu, setAddMenu] = useState(false);
  const [addingType, setAddingType] = useState(null);
  const [cardTitle, setCardTitle] = useState("");
  const [status, setStatus] = useState(thread.status || "active");
  const [editingNext, setEditingNext] = useState(false);
  const [nextStep, setNextStep] = useState(thread.next_step || "");
  const addRef = useRef(null);
  const panelRef = useRef(null);

  useEffect(() => { setStatus(thread.status || "active"); }, [thread.status]);
  useEffect(() => { setNextStep(thread.next_step || ""); }, [thread.next_step]);

  // Close add menu on outside click
  useEffect(() => {
    if (!addMenu) return;
    const h = (e) => { if (addRef.current && !addRef.current.contains(e.target)) setAddMenu(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [addMenu]);

  // Escape to close
  useEffect(() => {
    const h = (e) => {
      if (e.key === "Escape" && !editingNext && !addingType) onClose();
    };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [onClose, editingNext, addingType]);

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

  const tabs = [
    { id: "chat", label: "Chat", count: thread.chats?.length || 0 },
    { id: "tasks", label: "Tasks", count: thread.tasks?.length || 0 },
    { id: "docs", label: "Docs", count: thread.documents?.length || 0 },
    { id: "notes", label: "Notes", count: thread.sticky_notes?.length || 0 },
  ];
  const tasksDone = thread.tasks?.filter(t => t.done).length || 0;
  const tasksTotal = thread.tasks?.length || 0;

  return (
    <>
      {/* Backdrop */}
      <div className="tdp-backdrop" onClick={onClose} />

      {/* Panel */}
      <div className="tdp" ref={panelRef}>
        {/* Header */}
        <div className="tdp-header">
          <div className="tdp-header-top">
            <div className="tdp-title-row">
              <span className="tdp-status-dot" style={{ background: getStatusDot(status) }} />
              <h3 className="tdp-title">{thread.title}</h3>
            </div>
            <button className="tdp-close" onClick={onClose}>&times;</button>
          </div>

          {/* Status + owner */}
          <div className="tdp-meta">
            {canEdit ? (
              <select className="tdp-status-select" value={status} onChange={(e) => changeStatus(e.target.value)}>
                <option value="active">Active</option>
                <option value="blocked">Blocked</option>
                <option value="done">Done</option>
              </select>
            ) : (
              <span className="tdp-status-label">{status}</span>
            )}
            {thread.owner_email && (
              <span className="tdp-owner">{thread.owner_email.split("@")[0]}</span>
            )}
            {canAdmin && (
              <button className="tdp-delete-btn" onClick={deleteThread} title="Delete thread">Delete</button>
            )}
          </div>
        </div>

        {/* Next step */}
        <div className="tdp-nextstep">
          {editingNext ? (
            <input className="tdp-nextstep-input" value={nextStep}
              onChange={(e) => setNextStep(e.target.value)} onBlur={saveNext}
              onKeyDown={(e) => { if (e.key === "Enter") saveNext(); if (e.key === "Escape") { setNextStep(thread.next_step || ""); setEditingNext(false); } }}
              placeholder="What's the next step?" autoFocus />
          ) : (
            <div className="tdp-nextstep-display" onClick={() => canEdit && setEditingNext(true)}>
              <span className="tdp-nextstep-label">Next step</span>
              <span className={nextStep ? "tdp-nextstep-value" : "tdp-nextstep-empty"}>
                {nextStep || (canEdit ? "Click to set..." : "\u2014")}
              </span>
            </div>
          )}
          {status === "blocked" && thread.blocker_reason && (
            <div className="tdp-blocker">Blocked: {thread.blocker_reason}</div>
          )}
        </div>

        {/* Tabs */}
        <div className="tdp-tabs">
          {tabs.map((t) => (
            <button key={t.id} className={`tdp-tab ${activeTab === t.id ? "tdp-tab-active" : ""}`}
              onClick={() => setActiveTab(t.id)}>
              {t.label}
              {t.count > 0 && (
                <span className="tdp-tab-count">
                  {t.id === "tasks" ? `${tasksDone}/${tasksTotal}` : t.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="tdp-body">
          {activeTab === "chat" && (
            <div className="tdp-list">
              {thread.chats?.map((ch) => (
                <div key={ch.id} className="tdp-item tdp-item-clickable"
                  onClick={() => openChat(ch.id, thread.id, ch.name)}>
                  <span className="tdp-item-name">{ch.name}</span>
                  <span className="tdp-item-meta">{ch.message_count} msgs</span>
                  {canEdit && <button className="tdp-item-delete"
                    onClick={(e) => { e.stopPropagation(); deleteItem("chat", ch.id); }}>&times;</button>}
                </div>
              ))}
              {!thread.chats?.length && <div className="tdp-empty">No chats yet</div>}
            </div>
          )}

          {activeTab === "tasks" && (
            <div className="tdp-list">
              {thread.tasks?.map((task) => (
                <div key={task.id} className={`tdp-item ${task.done ? "tdp-item-done" : ""}`}>
                  <label className="tdp-task-check">
                    <input type="checkbox" checked={task.done} onChange={() => toggleTask(task.id, task.done)} />
                  </label>
                  <span className={`tdp-item-name ${task.done ? "tdp-name-done" : ""}`}>{task.title}</span>
                  {task.due_date && <span className="tdp-item-meta">{new Date(task.due_date).toLocaleDateString()}</span>}
                  {canEdit && <button className="tdp-item-delete" onClick={() => deleteItem("task", task.id)}>&times;</button>}
                </div>
              ))}
              {!thread.tasks?.length && <div className="tdp-empty">No tasks yet</div>}
            </div>
          )}

          {activeTab === "docs" && (
            <div className="tdp-list">
              {thread.documents?.map((doc) => (
                <div key={doc.id} className="tdp-item tdp-item-clickable"
                  onClick={() => openDocument(doc.id, thread.id)}>
                  <span className="tdp-item-name">{doc.title}</span>
                  {canEdit && <button className="tdp-item-delete"
                    onClick={(e) => { e.stopPropagation(); deleteItem("document", doc.id); }}>&times;</button>}
                </div>
              ))}
              {!thread.documents?.length && <div className="tdp-empty">No documents yet</div>}
            </div>
          )}

          {activeTab === "notes" && (
            <div className="tdp-list">
              {thread.sticky_notes?.map((note) => (
                <div key={note.id} className="tdp-item">
                  <span className="tdp-item-name">{note.content}</span>
                  {canEdit && <button className="tdp-item-delete" onClick={() => deleteItem("sticky", note.id)}>&times;</button>}
                </div>
              ))}
              {!thread.sticky_notes?.length && <div className="tdp-empty">No notes yet</div>}
            </div>
          )}
        </div>

        {/* Footer: + New */}
        {canEdit && (
          <div className="tdp-footer">
            {addingType ? (
              <div className="tdp-add-form">
                <input value={cardTitle} onChange={(e) => setCardTitle(e.target.value)}
                  placeholder={addingType === "sticky" ? "Note text..." : `${addingType} name...`}
                  onKeyDown={(e) => { if (e.key === "Enter") createCard(); if (e.key === "Escape") setAddingType(null); }}
                  autoFocus />
                <button className="tdp-add-confirm" onClick={createCard}>Add</button>
                <button className="tdp-add-cancel" onClick={() => setAddingType(null)}>&times;</button>
              </div>
            ) : (
              <div className="tdp-add-wrap" ref={addRef}>
                <button className="tdp-add-trigger" onClick={() => setAddMenu(!addMenu)}>+ New</button>
                {addMenu && (
                  <div className="tdp-add-dropdown">
                    <button onClick={() => { setAddingType("chat"); setAddMenu(false); }}>Chat</button>
                    <button onClick={() => { setAddingType("task"); setAddMenu(false); }}>Task</button>
                    <button onClick={() => { setAddingType("document"); setAddMenu(false); }}>Document</button>
                    <button onClick={() => { setAddingType("sticky"); setAddMenu(false); }}>Note</button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
