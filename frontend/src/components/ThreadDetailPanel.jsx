import { useState, useEffect, useRef, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import { api } from "../api";
import useProjectStore from "../stores/projectStore";
import Icon from "./Icon";
import PermissionControl from "./PermissionControl";
import AiAccessToggle from "./AiAccessToggle";

const POLL_INTERVAL = 3000;

function getStatusDot(status) {
  if (status === "blocked") return "var(--tc-error)";
  if (status === "done") return "var(--tc-outline)";
  return "var(--tc-tertiary)";
}

function getStatusText(status) {
  if (status === "blocked") return "Blocked";
  if (status === "done") return "Completed";
  return "In Progress";
}

function formatTime(dateStr) {
  if (!dateStr) return "";
  return new Date(dateStr).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatSystemDate(dateStr) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  return d.toLocaleDateString([], { hour: "2-digit", minute: "2-digit", month: "short", day: "numeric" });
}

export default function ThreadDetailPanel({ thread, canEdit, canAdmin, onClose, onReload }) {
  const openChat = useProjectStore((s) => s.openChat);
  const openDocument = useProjectStore((s) => s.openDocument);

  const [activeTab, setActiveTab] = useState("chat");
  const [addingType, setAddingType] = useState(null);
  const [cardTitle, setCardTitle] = useState("");
  const [status, setStatus] = useState(thread.status || "active");
  const [editingNext, setEditingNext] = useState(false);
  const [nextStep, setNextStep] = useState(thread.next_step || "");
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Chat state
  const [activeChannelId, setActiveChannelId] = useState(null);
  const [activeChannelType, setActiveChannelType] = useState(null);
  const [messages, setMessages] = useState([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatContent, setChatContent] = useState("");
  const [sending, setSending] = useState(false);
  const [streamingContent, setStreamingContent] = useState("");
  const [aiSummary, setAiSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const bottomRef = useRef(null);
  const pollingRef = useRef(null);
  const lastMsgIdRef = useRef(null);
  const abortRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => { setStatus(thread.status || "active"); }, [thread.status]);
  useEffect(() => { setNextStep(thread.next_step || ""); }, [thread.next_step]);

  // Auto-select first channel
  useEffect(() => {
    const chats = thread.chats;
    if (chats?.length > 0 && !activeChannelId) {
      setActiveChannelId(chats[0].id);
      setActiveChannelType(chats[0].type);
    }
  }, [thread.chats, activeChannelId]);

  // Load messages when channel changes
  useEffect(() => {
    if (!activeChannelId) { setMessages([]); return; }
    setChatLoading(true);
    api.listMessages(activeChannelId, { limit: 50 })
      .then((msgs) => {
        setMessages(msgs);
        lastMsgIdRef.current = msgs.length > 0
          ? { channelId: activeChannelId, id: msgs[msgs.length - 1].id }
          : { channelId: activeChannelId, id: 0 };
      })
      .catch(() => {})
      .finally(() => setChatLoading(false));
  }, [activeChannelId]);

  // Poll for new messages
  const pollForNew = useCallback(async () => {
    if (!lastMsgIdRef.current) return;
    try {
      const all = await api.listMessages(lastMsgIdRef.current.channelId);
      const knownId = lastMsgIdRef.current.id;
      const newMsgs = all.filter((m) => m.id > knownId);
      if (newMsgs.length > 0) {
        setMessages((prev) => {
          const existingIds = new Set(prev.map((m) => m.id));
          const toAdd = newMsgs.filter((m) => !existingIds.has(m.id));
          return toAdd.length > 0 ? [...prev, ...toAdd] : prev;
        });
        lastMsgIdRef.current = { channelId: lastMsgIdRef.current.channelId, id: all[all.length - 1].id };
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!activeChannelId || activeTab !== "chat") return;
    pollingRef.current = setInterval(pollForNew, POLL_INTERVAL);
    return () => clearInterval(pollingRef.current);
  }, [activeChannelId, activeTab, pollForNew]);

  // Auto-scroll on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingContent]);

  // Load AI summary
  useEffect(() => {
    if (!thread.id) return;
    setSummaryLoading(true);
    api.getThreadSnapshot(thread.id)
      .then((data) => setAiSummary(data?.snapshot || data?.summary || null))
      .catch(() => setAiSummary(null))
      .finally(() => setSummaryLoading(false));
  }, [thread.id]);

  useEffect(() => {
    const h = (e) => {
      if (e.key === "Escape" && !editingNext && !addingType) onClose();
    };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [onClose, editingNext, addingType]);

  // ─── Handlers ───

  const handleSendMessage = async (e) => {
    e?.preventDefault();
    if (!chatContent.trim() || sending || !activeChannelId) return;
    const text = chatContent.trim();
    setSending(true);
    setChatContent("");

    const isAi = activeChannelType === "ai_chat";
    if (isAi) {
      try {
        setStreamingContent("");
        const controller = new AbortController();
        abortRef.current = controller;
        const { userMsg, aiMsg } = await api.streamMessage(activeChannelId, text, (chunk) => {
          setStreamingContent((prev) => prev + chunk);
        }, { signal: controller.signal });
        abortRef.current = null;
        setStreamingContent("");
        setMessages((prev) => {
          const existingIds = new Set(prev.map((m) => m.id));
          const toAdd = [userMsg, aiMsg].filter((m) => m && !existingIds.has(m.id));
          return toAdd.length > 0 ? [...prev, ...toAdd] : prev;
        });
        const lastMsg = aiMsg || userMsg;
        if (lastMsg) lastMsgIdRef.current = { channelId: activeChannelId, id: lastMsg.id };
      } catch (err) {
        abortRef.current = null;
        setStreamingContent("");
      }
    } else {
      try {
        const newMessages = await api.createMessage(activeChannelId, text);
        setMessages((prev) => {
          const existingIds = new Set(prev.map((m) => m.id));
          const toAdd = newMessages.filter((m) => !existingIds.has(m.id));
          return toAdd.length > 0 ? [...prev, ...toAdd] : prev;
        });
        if (newMessages.length > 0) {
          lastMsgIdRef.current = { channelId: activeChannelId, id: newMessages[newMessages.length - 1].id };
        }
      } catch {}
    }
    setSending(false);
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !activeChannelId) return;
    try {
      await api.uploadFile(activeChannelId, file);
      const msgs = await api.listMessages(activeChannelId, { limit: 50 });
      setMessages(msgs);
      if (msgs.length > 0) lastMsgIdRef.current = { channelId: activeChannelId, id: msgs[msgs.length - 1].id };
    } catch {}
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const createCard = async () => {
    if (!addingType || (!cardTitle.trim() && addingType !== "sticky")) return;
    try {
      if (addingType === "chat") {
        const ch = await api.createChannel(thread.id, cardTitle.trim(), "ai_chat");
        setActiveChannelId(ch.id);
        setActiveChannelType(ch.type || "ai_chat");
      }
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

  const deleteThread = () => setConfirmDelete(true);
  const doDelete = async () => {
    setConfirmDelete(false);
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

  const tasksDone = thread.tasks?.filter(t => t.done).length || 0;
  const tasksTotal = thread.tasks?.length || 0;
  const taskPct = tasksTotal > 0 ? Math.round((tasksDone / tasksTotal) * 100) : 0;
  const owner = thread.owner_email?.split("@")[0];
  const dotColor = getStatusDot(status);

  const tabs = [
    { id: "chat", label: "Chat" },
    { id: "tasks", label: "Tasks" },
    { id: "docs", label: "Docs" },
    { id: "notes", label: "Notes" },
  ];

  const addTypeForTab = { chat: "chat", tasks: "task", docs: "document", notes: "sticky" };

  return (
    <>
      <div className="tdp-backdrop" onClick={onClose} />

      <div className="tdp">
        {/* ── Header ── */}
        <div className="tdp-header">
          <div className="tdp-header-left">
            <button className="tdp-header-back" onClick={onClose}>
              <Icon name="arrow_back_ios_new" />
            </button>
            <div className="tdp-header-info">
              <h2 className="tdp-title">{thread.title}</h2>
              <div className="tdp-header-status">
                <div className="tdp-header-dot" style={{ background: dotColor }} />
                <span className="tdp-header-status-text">{getStatusText(status)}</span>
              </div>
            </div>
          </div>
          <div className="tdp-header-right">
            {canEdit && (
              <>
                <AiAccessToggle
                  itemId={thread.id}
                  itemType="thread"
                  aiAccess={thread.ai_access !== false}
                  onChanged={() => onReload()}
                />
                <PermissionControl
                  itemId={thread.id}
                  itemType="thread"
                  visibility={thread.visibility || "all"}
                  editPermission={thread.edit_permission || "editors"}
                  onChanged={() => onReload()}
                />
              </>
            )}
            {owner && (
              <div className="tdp-avatar-wrap">
                <div className="tdp-header-avatar">{owner[0]?.toUpperCase()}</div>
                <div className="tdp-avatar-online" />
              </div>
            )}
          </div>
        </div>

        {/* ── AI Summary ── */}
        <div className="tdp-snapshot">
          <div className="tdp-snapshot-sparkle">
            <Icon name="auto_awesome" />
          </div>
          <h4 className="tdp-snapshot-label">Terminal Intelligence Summary</h4>
          {summaryLoading ? (
            <p className="tdp-snapshot-text tdp-snapshot-loading">Generating summary...</p>
          ) : aiSummary ? (
            <p className="tdp-snapshot-text">{aiSummary}</p>
          ) : (
            <p className="tdp-snapshot-text tdp-snapshot-empty">
              {thread.next_step || "No AI summary available yet. Activity in this thread will generate insights."}
            </p>
          )}
        </div>

        {/* ── Tabs ── */}
        <div className="tdp-tabs">
          {tabs.map((t) => (
            <button key={t.id}
              className={`tdp-tab ${activeTab === t.id ? "tdp-tab-active" : ""}`}
              onClick={() => setActiveTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>

        {/* ── Tab Content ── */}
        <div className="tdp-body">

          {/* Chat Tab — inline messages */}
          {activeTab === "chat" && (
            <div className="tdp-chat-view">
              {/* Channel selector if multiple */}
              {thread.chats?.length > 1 && (
                <div className="tdp-channel-bar">
                  {thread.chats.map((ch) => (
                    <button key={ch.id}
                      className={`tdp-channel-btn ${ch.id === activeChannelId ? "tdp-channel-active" : ""}`}
                      onClick={() => { setActiveChannelId(ch.id); setActiveChannelType(ch.type); }}>
                      {ch.name}
                      {ch.ai_access === false && (
                        <AiAccessToggle itemId={ch.id} itemType="channel" aiAccess={false} onChanged={() => onReload()} compact />
                      )}
                      {ch.visibility && ch.visibility !== "all" && (
                        <PermissionControl itemId={ch.id} itemType="channel" visibility={ch.visibility} editPermission={ch.edit_permission || "editors"} onChanged={() => onReload()} compact />
                      )}
                    </button>
                  ))}
                </div>
              )}

              {/* Messages */}
              <div className="tdp-messages">
                {chatLoading && (
                  <div className="tdp-msg-loading">
                    <div className="tdp-msg-loading-dot" />
                    <span>Loading messages...</span>
                  </div>
                )}

                {!chatLoading && messages.length === 0 && !streamingContent && (
                  <div className="tdp-msg-empty">
                    <div className="tdp-msg-empty-line" />
                    <span className="tdp-msg-empty-text">
                      {activeChannelType === "ai_chat"
                        ? "Start a conversation with AI"
                        : "No messages yet"}
                    </span>
                  </div>
                )}

                {/* System init message */}
                {messages.length > 0 && (
                  <div className="tdp-msg-system">
                    <div className="tdp-msg-system-line" />
                    <span>Thread initialized — {formatSystemDate(messages[0]?.created_at)}</span>
                  </div>
                )}

                {messages.map((m) => {
                  const isAi = m.role === "assistant";
                  const senderName = isAi ? "Cortex Assistant" : (owner || "You");
                  return (
                    <div key={m.id} className={`tdp-msg ${isAi ? "tdp-msg-ai" : "tdp-msg-user"}`}>
                      <div className="tdp-msg-avatar-col">
                        {isAi ? (
                          <div className="tdp-msg-ai-avatar">
                            <Icon name="auto_awesome" filled />
                          </div>
                        ) : (
                          <div className="tdp-msg-user-avatar">
                            {senderName[0]?.toUpperCase()}
                          </div>
                        )}
                      </div>
                      <div className={`tdp-msg-content-col ${isAi ? "tdp-msg-content-ai" : ""}`}>
                        <div className={`tdp-msg-header ${isAi ? "tdp-msg-header-ai" : ""}`}>
                          <span className={`tdp-msg-sender ${isAi ? "tdp-msg-sender-ai" : ""}`}>
                            {senderName}
                          </span>
                          <span className="tdp-msg-time">{formatTime(m.created_at)}</span>
                        </div>
                        <div className={`tdp-msg-bubble ${isAi ? "tdp-msg-bubble-ai" : ""}`}>
                          {m.attachments?.length > 0 && (
                            <div className="tdp-msg-attachments">
                              {m.attachments.map((att) => (
                                <a key={att.id} href={api.getAttachmentUrl(att.id)} target="_blank" rel="noopener noreferrer" className="tdp-msg-attachment">
                                  <Icon name="description" className="tdp-msg-att-icon" />
                                  <span className="tdp-msg-att-name">{att.filename}</span>
                                  <span className="tdp-msg-att-size">{(att.size / 1024).toFixed(0)}KB</span>
                                </a>
                              ))}
                            </div>
                          )}
                          <p className={`tdp-msg-text ${isAi ? "tdp-msg-text-ai" : ""}`}>
                            {isAi ? <ReactMarkdown>{m.content}</ReactMarkdown> : m.content}
                          </p>
                        </div>
                        <div className="tdp-msg-actions">
                          <button className="tdp-msg-action"><Icon name="reply" /></button>
                          <button className="tdp-msg-action"><Icon name="more_horiz" /></button>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Streaming */}
                {streamingContent && (
                  <div className="tdp-msg tdp-msg-ai">
                    <div className="tdp-msg-avatar-col">
                      <div className="tdp-msg-ai-avatar">
                        <Icon name="auto_awesome" filled />
                      </div>
                    </div>
                    <div className="tdp-msg-content-col tdp-msg-content-ai">
                      <div className="tdp-msg-header tdp-msg-header-ai">
                        <span className="tdp-msg-sender tdp-msg-sender-ai">Cortex Assistant</span>
                      </div>
                      <div className="tdp-msg-bubble tdp-msg-bubble-ai">
                        <p className="tdp-msg-text tdp-msg-text-ai">
                          <ReactMarkdown>{streamingContent}</ReactMarkdown>
                          <span className="tdp-streaming-cursor" />
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {sending && activeChannelType === "ai_chat" && !streamingContent && (
                  <div className="tdp-typing">
                    <div className="tdp-typing-dot" />
                    <span>Cortex is thinking...</span>
                  </div>
                )}

                <div ref={bottomRef} />
              </div>
            </div>
          )}

          {/* Tasks Tab */}
          {activeTab === "tasks" && (
            <div className="tdp-tab-content">
              {tasksTotal > 0 && (
                <div className="tdp-tasks-progress">
                  <div className="tdp-tasks-progress-top">
                    <span className="tdp-tasks-progress-label">{tasksDone}/{tasksTotal} completed</span>
                    <span className="tdp-tasks-progress-pct">{taskPct}%</span>
                  </div>
                  <div className="tdp-tasks-progress-bar">
                    <div className="tdp-tasks-progress-fill" style={{ width: `${taskPct}%` }} />
                  </div>
                </div>
              )}
              {thread.tasks?.map((task) => (
                <div key={task.id} className={`tdp-task ${task.done ? "tdp-task-done" : ""}`}>
                  <button className="tdp-task-check" onClick={() => toggleTask(task.id, task.done)}>
                    <Icon name={task.done ? "check_box" : "check_box_outline_blank"} filled={task.done}
                      className={task.done ? "tdp-icon-tertiary" : "tdp-icon-outline"} />
                  </button>
                  <span className={`tdp-task-text ${task.done ? "tdp-task-text-done" : ""}`}>{task.title}</span>
                  {task.ai_access === false && (
                    <AiAccessToggle itemId={task.id} itemType="task" aiAccess={false} onChanged={() => onReload()} compact />
                  )}
                  {task.visibility && task.visibility !== "all" && (
                    <PermissionControl itemId={task.id} itemType="task" visibility={task.visibility} editPermission={task.edit_permission || "editors"} onChanged={() => onReload()} compact />
                  )}
                  {canEdit && (
                    <button className="tdp-task-delete" onClick={() => deleteItem("task", task.id)}>
                      <Icon name="close" />
                    </button>
                  )}
                </div>
              ))}
              {tasksTotal === 0 && (
                <div className="tdp-tab-empty">
                  <Icon name="check_circle" className="tdp-tab-empty-icon" />
                  <p>No tasks yet</p>
                </div>
              )}
            </div>
          )}

          {/* Docs Tab */}
          {activeTab === "docs" && (
            <div className="tdp-tab-content">
              {thread.documents?.map((doc) => (
                <div key={doc.id} className="tdp-doc-item" onClick={() => openDocument(doc.id, thread.id)}>
                  <Icon name="description" className="tdp-doc-icon" />
                  <span className="tdp-doc-name">{doc.title}</span>
                  {doc.ai_access === false && (
                    <AiAccessToggle itemId={doc.id} itemType="document" aiAccess={false} onChanged={() => onReload()} compact />
                  )}
                  {doc.visibility && doc.visibility !== "all" && (
                    <PermissionControl itemId={doc.id} itemType="document" visibility={doc.visibility} editPermission={doc.edit_permission || "editors"} onChanged={() => onReload()} compact />
                  )}
                  {canEdit && (
                    <button className="tdp-doc-delete" onClick={(e) => { e.stopPropagation(); deleteItem("document", doc.id); }}>
                      <Icon name="close" />
                    </button>
                  )}
                </div>
              ))}
              {!thread.documents?.length && (
                <div className="tdp-tab-empty">
                  <Icon name="description" className="tdp-tab-empty-icon" />
                  <p>No documents yet</p>
                </div>
              )}
            </div>
          )}

          {/* Notes Tab */}
          {activeTab === "notes" && (
            <div className="tdp-tab-content">
              {thread.sticky_notes?.map((note) => (
                <div key={note.id} className="tdp-note-item">
                  <Icon name="sticky_note_2" className="tdp-note-icon" />
                  <span className="tdp-note-text">{note.content}</span>
                  {note.ai_access === false && (
                    <AiAccessToggle itemId={note.id} itemType="sticky" aiAccess={false} onChanged={() => onReload()} compact />
                  )}
                  {note.visibility && note.visibility !== "all" && (
                    <PermissionControl itemId={note.id} itemType="sticky" visibility={note.visibility} editPermission={note.edit_permission || "editors"} onChanged={() => onReload()} compact />
                  )}
                  {canEdit && (
                    <button className="tdp-note-delete" onClick={() => deleteItem("sticky", note.id)}>
                      <Icon name="close" />
                    </button>
                  )}
                </div>
              ))}
              {!thread.sticky_notes?.length && (
                <div className="tdp-tab-empty">
                  <Icon name="sticky_note_2" className="tdp-tab-empty-icon" />
                  <p>No notes yet</p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── Footer / Message Input ── */}
        <div className="tdp-footer">
          {activeTab === "chat" && activeChannelId ? (
            /* Rich message input for chat */
            <form className="tdp-msg-input-wrap" onSubmit={handleSendMessage}>
              <div className="tdp-msg-input-box">
                <textarea
                  className="tdp-msg-textarea"
                  value={chatContent}
                  onChange={(e) => setChatContent(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSendMessage(); } }}
                  placeholder={activeChannelType === "ai_chat" ? "Type a message or use '/' for AI commands..." : "Type a message..."}
                  rows={1}
                  disabled={sending}
                />
                <div className="tdp-msg-input-toolbar">
                  <div className="tdp-msg-input-left">
                    <input ref={fileInputRef} type="file" onChange={handleFileUpload} style={{ display: "none" }} accept="image/*,.pdf,.txt,.csv,.json,.zip" />
                    <button type="button" className="tdp-msg-tool-btn" onClick={() => fileInputRef.current?.click()} title="Attach file">
                      <Icon name="attach_file" />
                    </button>
                    {activeChannelType === "ai_chat" && (
                      <>
                        <div className="tdp-msg-input-divider" />
                        <button type="button" className="tdp-msg-ai-btn">
                          <Icon name="auto_awesome" />
                          <span>AI Command</span>
                        </button>
                      </>
                    )}
                  </div>
                  <button type="submit" className="tdp-msg-send-btn" disabled={sending || !chatContent.trim()}>
                    <Icon name="send" filled />
                  </button>
                </div>
              </div>
              {sending && activeChannelType === "ai_chat" && streamingContent && (
                <button type="button" className="tdp-stop-btn" onClick={() => abortRef.current?.abort()}>
                  Stop generating
                </button>
              )}
              <div className="tdp-msg-input-hints">
                <span className="tdp-msg-input-hint-text">Markdown supported</span>
              </div>
            </form>
          ) : addingType ? (
            /* Create mode for non-chat tabs */
            <div className="tdp-add-wrap">
              <div className="tdp-add-input-wrap">
                <input className="tdp-add-input" value={cardTitle} onChange={(e) => setCardTitle(e.target.value)}
                  placeholder={addingType === "sticky" ? "Note text..." : `${addingType} name...`}
                  onKeyDown={(e) => { if (e.key === "Enter") createCard(); if (e.key === "Escape") setAddingType(null); }}
                  autoFocus />
                <div className="tdp-add-actions">
                  <button className="tdp-add-cancel" onClick={() => setAddingType(null)}>
                    <Icon name="close" />
                  </button>
                  <button className="tdp-add-send" onClick={createCard}>
                    <Icon name="send" filled />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Default: add to current tab */
            <div className="tdp-input-wrap">
              <div className="tdp-input-area">
                <input className="tdp-input" placeholder={`Add to ${activeTab}...`}
                  onFocus={() => { if (canEdit) { setAddingType(addTypeForTab[activeTab]); } }}
                  readOnly={!canEdit} />
                <div className="tdp-input-actions">
                  {canEdit && (
                    <button className="tdp-input-send" onClick={() => setAddingType(addTypeForTab[activeTab])}>
                      <Icon name="add" />
                    </button>
                  )}
                </div>
              </div>
              <div className="tdp-input-hint">
                <span className="tdp-input-hint-key">Enter</span>
                <span>to create</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {confirmDelete && (
        <div className="cb-prompt-backdrop" onClick={() => setConfirmDelete(false)}>
          <div className="cb-prompt" onClick={(e) => e.stopPropagation()}>
            <p className="cb-prompt-title">Delete "{thread.title}" and all contents?</p>
            <div className="cb-prompt-actions">
              <button className="cb-prompt-cancel" onClick={() => setConfirmDelete(false)}>Cancel</button>
              <button className="cb-prompt-ok cb-prompt-danger" onClick={doDelete}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
