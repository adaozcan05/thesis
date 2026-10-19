import { useState, useEffect, useRef, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import { api } from "../api";
import useProjectStore from "../stores/projectStore";
import Icon from "./Icon";
import PermissionControl from "./PermissionControl";
import AiAccessToggle from "./AiAccessToggle";

const POLL_INTERVAL = 3000;

function formatTime(dateStr) {
  if (!dateStr) return "";
  return new Date(dateStr).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatSystemDate(dateStr) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  return d.toLocaleDateString([], { hour: "2-digit", minute: "2-digit", month: "short", day: "numeric" });
}

export default function ThreadWindowContent({ thread, canEdit, canAdmin, onReload, initialTab = "chat" }) {
  const openDocument = useProjectStore((s) => s.openDocument);

  const [activeTab, setActiveTab] = useState(initialTab);
  const [addingType, setAddingType] = useState(null);
  const [cardTitle, setCardTitle] = useState("");

  // Chat state
  const [activeChannelId, setActiveChannelId] = useState(null);
  const [activeChannelType, setActiveChannelType] = useState(null);
  const [messages, setMessages] = useState([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatContent, setChatContent] = useState("");
  const [sending, setSending] = useState(false);
  const [streamingContent, setStreamingContent] = useState("");
  const [toolActivity, setToolActivity] = useState(null);
  const bottomRef = useRef(null);
  const pollingRef = useRef(null);
  const lastMsgIdRef = useRef(null);
  const abortRef = useRef(null);
  const fileInputRef = useRef(null);

  // Auto-select first channel
  useEffect(() => {
    const chats = thread.chats;
    if (chats?.length > 0 && !activeChannelId) {
      setActiveChannelId(chats[0].id);
      setActiveChannelType(chats[0].type);
    }
  }, [thread.chats, activeChannelId]);

  // Load messages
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

  // Auto-scroll
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingContent]);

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
        setToolActivity(null);
        const controller = new AbortController();
        abortRef.current = controller;
        const { userMsg, aiMsg, toolResults } = await api.streamMessage(activeChannelId, text, (chunk) => {
          setToolActivity(null);
          setStreamingContent((prev) => prev + chunk);
        }, {
          signal: controller.signal,
          onToolStart: (tools) => {
            const counts = {};
            tools.forEach((t) => {
              const label = t.tool.replace(/_/g, " ").replace("create ", "");
              counts[label] = (counts[label] || 0) + 1;
            });
            const parts = Object.entries(counts).map(([name, count]) =>
              count > 1 ? `${count} ${name}s` : name
            );
            setToolActivity(`Creating ${parts.join(", ")}...`);
          },
          onToolResult: () => {},
          onToolError: () => setToolActivity(null),
        });
        abortRef.current = null;
        setStreamingContent("");
        setToolActivity(null);
        setMessages((prev) => {
          const existingIds = new Set(prev.map((m) => m.id));
          const toAdd = [userMsg, aiMsg].filter((m) => m && !existingIds.has(m.id));
          return toAdd.length > 0 ? [...prev, ...toAdd] : prev;
        });
        const lastMsg = aiMsg || userMsg;
        if (lastMsg) lastMsgIdRef.current = { channelId: activeChannelId, id: lastMsg.id };
        if (toolResults?.length > 0) onReload();
      } catch {
        abortRef.current = null;
        setStreamingContent("");
        setToolActivity(null);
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

  const tabs = [
    { id: "chat", label: "Chat" },
    { id: "tasks", label: "Tasks" },
    { id: "docs", label: "Docs" },
    { id: "notes", label: "Notes" },
  ];

  const addTypeForTab = { chat: "chat", tasks: "task", docs: "document", notes: "sticky" };

  return (
    <div className="twc">
      {/* Tabs */}
      <div className="twc-tabs">
        {tabs.map((t) => (
          <button key={t.id}
            className={`twc-tab ${activeTab === t.id ? "twc-tab-active" : ""}`}
            onClick={() => setActiveTab(t.id)}>
            {t.label}
          </button>
        ))}
        {canEdit && (
          <div className="twc-tabs-right">
            <AiAccessToggle itemId={thread.id} itemType="thread" aiAccess={thread.ai_access !== false} onChanged={() => onReload()} compact />
          </div>
        )}
      </div>

      {/* Tab body */}
      <div className="twc-body">

        {/* Chat */}
        {activeTab === "chat" && (
          <div className="twc-chat">
            {thread.chats?.length > 1 && (
              <div className="twc-channel-bar">
                {thread.chats.map((ch) => (
                  <button key={ch.id}
                    className={`twc-channel-btn ${ch.id === activeChannelId ? "twc-channel-active" : ""}`}
                    onClick={() => { setActiveChannelId(ch.id); setActiveChannelType(ch.type); }}>
                    {ch.name}
                  </button>
                ))}
              </div>
            )}

            <div className="twc-messages">
              {chatLoading && (
                <div className="twc-msg-status">Loading messages...</div>
              )}

              {!chatLoading && messages.length === 0 && !streamingContent && (
                <div className="twc-msg-empty">
                  {activeChannelType === "ai_chat" ? "Ask the AI about this company or your research" : "No messages yet"}
                </div>
              )}

              {messages.map((m) => {
                const isAi = m.role === "assistant";
                return (
                  <div key={m.id} className={`twc-msg ${isAi ? "twc-msg-ai" : "twc-msg-user"}`}>
                    {isAi && <div className="twc-msg-accent" />}
                    <div className="twc-msg-body">
                      <span className={`twc-msg-sender ${isAi ? "twc-msg-sender-ai" : ""}`}>
                        {isAi ? "AI analyst" : "You"}
                      </span>
                      <div className="twc-msg-text">
                        {m.attachments?.length > 0 && (
                          <div className="twc-msg-attachments">
                            {m.attachments.map((att) => (
                              <a key={att.id} href={api.getAttachmentUrl(att.id)} target="_blank" rel="noopener noreferrer" className="twc-msg-attachment">
                                <Icon name="description" /> {att.filename}
                              </a>
                            ))}
                          </div>
                        )}
                        {isAi ? <ReactMarkdown>{m.content}</ReactMarkdown> : <p>{m.content}</p>}
                      </div>
                    </div>
                  </div>
                );
              })}

              {streamingContent && (
                <div className="twc-msg twc-msg-ai">
                  <div className="twc-msg-accent" />
                  <div className="twc-msg-body">
                    <span className="twc-msg-sender twc-msg-sender-ai">AI analyst</span>
                    <div className="twc-msg-text">
                      <ReactMarkdown>{streamingContent}</ReactMarkdown>
                      <span className="twc-streaming-cursor" />
                    </div>
                  </div>
                </div>
              )}

              {toolActivity && (
                <div className="twc-msg-status twc-tool-activity">
                  <Icon name="build" /> {toolActivity}
                </div>
              )}

              {sending && activeChannelType === "ai_chat" && !streamingContent && !toolActivity && (
                <div className="twc-msg-status twc-typing">Processing...</div>
              )}

              <div ref={bottomRef} />
            </div>
          </div>
        )}

        {/* Tasks */}
        {activeTab === "tasks" && (
          <div className="twc-list">
            {tasksTotal > 0 && (
              <div className="twc-progress">
                <div className="twc-progress-bar">
                  <div className="twc-progress-fill" style={{ width: `${taskPct}%` }} />
                </div>
                <span className="twc-progress-text">{tasksDone}/{tasksTotal}</span>
              </div>
            )}
            {thread.tasks?.map((task) => (
              <div key={task.id} className={`twc-item ${task.done ? "twc-item-done" : ""}`}>
                <button className="twc-item-check" onClick={() => toggleTask(task.id, task.done)}>
                  <Icon name={task.done ? "check_box" : "check_box_outline_blank"} filled={task.done} />
                </button>
                <span className="twc-item-text">{task.title}</span>
                {task.ai_access === false && <AiAccessToggle itemId={task.id} itemType="task" aiAccess={false} onChanged={() => onReload()} compact />}
                {canEdit && (
                  <button className="twc-item-delete" onClick={() => deleteItem("task", task.id)}>
                    <Icon name="close" />
                  </button>
                )}
              </div>
            ))}
            {tasksTotal === 0 && <div className="twc-empty">No tasks yet. Split up the research: who builds the model, who reads the 10-K?</div>}
          </div>
        )}

        {/* Docs */}
        {activeTab === "docs" && (
          <div className="twc-list">
            {thread.documents?.map((doc) => (
              <div key={doc.id} className="twc-item twc-item-clickable" onClick={() => openDocument(doc.id, thread.id)}>
                <Icon name="description" className="twc-item-icon" />
                <span className="twc-item-text">{doc.title}</span>
                {doc.ai_access === false && <AiAccessToggle itemId={doc.id} itemType="document" aiAccess={false} onChanged={() => onReload()} compact />}
                {canEdit && (
                  <button className="twc-item-delete" onClick={(e) => { e.stopPropagation(); deleteItem("document", doc.id); }}>
                    <Icon name="close" />
                  </button>
                )}
              </div>
            ))}
            {!thread.documents?.length && <div className="twc-empty">No documents yet. Add earnings notes, a valuation write-up or industry research.</div>}
          </div>
        )}

        {/* Notes */}
        {activeTab === "notes" && (
          <div className="twc-list">
            {thread.sticky_notes?.map((note) => (
              <div key={note.id} className="twc-item">
                <Icon name="sticky_note_2" className="twc-item-icon" />
                <span className="twc-item-text">{note.content}</span>
                {note.ai_access === false && <AiAccessToggle itemId={note.id} itemType="sticky" aiAccess={false} onChanged={() => onReload()} compact />}
                {canEdit && (
                  <button className="twc-item-delete" onClick={() => deleteItem("sticky", note.id)}>
                    <Icon name="close" />
                  </button>
                )}
              </div>
            ))}
            {!thread.sticky_notes?.length && <div className="twc-empty">No notes yet. Jot down quick observations and data points.</div>}
          </div>
        )}
      </div>

      {/* Footer / Input */}
      <div className="twc-footer">
        {activeTab === "chat" && activeChannelId ? (
          <form className="twc-input-form" onSubmit={handleSendMessage}>
            <div className="twc-input-row">
              <input ref={fileInputRef} type="file" onChange={handleFileUpload} style={{ display: "none" }} accept="image/*,.pdf,.txt,.csv,.json,.zip" />
              <input
                className="twc-input"
                value={chatContent}
                onChange={(e) => setChatContent(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSendMessage(); } }}
                placeholder={activeChannelType === "ai_chat" ? "Ask the AI analyst…" : "Write a message…"}
                disabled={sending}
              />
              {activeChannelType === "ai_chat" && (
                <button type="submit" className="twc-send-ai" disabled={sending || !chatContent.trim()}>
                  <Icon name="auto_awesome" filled />
                </button>
              )}
              {activeChannelType !== "ai_chat" && (
                <button type="submit" className="twc-send" disabled={sending || !chatContent.trim()}>
                  <Icon name="send" filled />
                </button>
              )}
            </div>
            {sending && streamingContent && (
              <button type="button" className="twc-stop" onClick={() => abortRef.current?.abort()}>
                Stop generating
              </button>
            )}
          </form>
        ) : addingType ? (
          <div className="twc-input-row">
            <input className="twc-input" value={cardTitle} onChange={(e) => setCardTitle(e.target.value)}
              placeholder={addingType === "sticky" ? "Note text..." : `${addingType} name...`}
              onKeyDown={(e) => { if (e.key === "Enter") createCard(); if (e.key === "Escape") setAddingType(null); }}
              autoFocus />
            <button className="twc-send" onClick={createCard}>
              <Icon name="send" filled />
            </button>
          </div>
        ) : canEdit ? (
          <div className="twc-input-row">
            <input className="twc-input" placeholder={`Add to ${activeTab}...`}
              onFocus={() => setAddingType(addTypeForTab[activeTab])}
              readOnly />
            <button className="twc-add-btn" onClick={() => setAddingType(addTypeForTab[activeTab])}>
              <Icon name="add" />
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
