import { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { api } from "../api";
import useProjectStore from "../stores/projectStore";
import Icon from "./Icon";
import AiAccessToggle from "./AiAccessToggle";

const POLL_MS = 3000;

const TABS = [
  { id: "docs", label: "Docs", adds: "document", placeholder: "New document title" },
  { id: "notes", label: "Notes", adds: "note", placeholder: "Write a quick note" },
  { id: "tasks", label: "Tasks", adds: "task", placeholder: "New task, e.g. read the latest 10-K" },
  { id: "chat", label: "Chat", adds: "chat", placeholder: "Name a new AI chat" },
];

const EMPTY = {
  docs: "No documents yet. Add earnings notes, a valuation write-up or industry research.",
  notes: "No notes yet. Jot down quick observations and data points.",
  tasks: "No tasks yet. Split up the research: who builds the model, who reads the 10-K?",
  chat: "No chats yet. Start one to ask the AI analyst about this company and your research.",
};

function appendNew(prev, incoming) {
  const known = new Set(prev.map((m) => m.id));
  const fresh = incoming.filter((m) => m && !known.has(m.id));
  return fresh.length ? [...prev, ...fresh] : prev;
}

function describeTools(tools) {
  const counts = {};
  for (const t of tools) {
    const label = t.tool.replace(/_/g, " ").replace("create ", "");
    counts[label] = (counts[label] || 0) + 1;
  }
  return `Creating ${Object.entries(counts).map(([name, n]) => (n > 1 ? `${n} ${name}s` : name)).join(", ")}…`;
}

function Chat({ channel, onToolsUsed }) {
  const [messages, setMessages] = useState(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [streaming, setStreaming] = useState("");
  const [toolActivity, setToolActivity] = useState(null);
  const [error, setError] = useState(null);
  const lastIdRef = useRef(0);
  const abortRef = useRef(null);
  const fileRef = useRef(null);
  const bottomRef = useRef(null);
  const isAi = channel.type === "ai_chat";

  const receive = useCallback((incoming) => {
    if (!incoming.length) return;
    setMessages((prev) => appendNew(prev || [], incoming));
    lastIdRef.current = Math.max(lastIdRef.current, ...incoming.filter(Boolean).map((m) => m.id));
  }, []);

  useEffect(() => {
    api.listMessages(channel.id, { limit: 50 }).then((msgs) => { setMessages([]); receive(msgs); }).catch(() => setMessages([]));
    // Other members' messages arrive by polling
    const timer = setInterval(() => {
      api.listMessages(channel.id).then((all) => receive(all.filter((m) => m.id > lastIdRef.current))).catch(() => {});
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [channel.id, receive]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages, streaming]);

  const send = async (e) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setDraft("");
    setError(null);
    try {
      if (isAi) {
        abortRef.current = new AbortController();
        const { userMsg, aiMsg, toolResults } = await api.streamMessage(channel.id, text, {
          signal: abortRef.current.signal,
          onChunk: (chunk) => { setToolActivity(null); setStreaming((s) => s + chunk); },
          onToolStart: (tools) => setToolActivity(describeTools(tools)),
          onToolError: () => setToolActivity(null),
        });
        receive([userMsg, aiMsg]);
        if (toolResults.length) onToolsUsed();
      } else {
        receive(await api.createMessage(channel.id, text));
      }
    } catch (err) {
      if (err.name !== "AbortError") setError(err.message);
    } finally {
      abortRef.current = null;
      setStreaming("");
      setToolActivity(null);
      setSending(false);
    }
  };

  const upload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      await api.uploadFile(channel.id, file);
      receive(await api.listMessages(channel.id, { limit: 50 }));
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="chat">
      <div className="chat-log" aria-live="polite">
        {messages === null && <p className="muted">Loading messages…</p>}
        {messages?.length === 0 && !streaming && (
          <p className="muted">{isAi ? "Ask the AI analyst about this company or your research." : "No messages yet."}</p>
        )}
        {messages?.map((m) => (
          <div key={m.id} className={`chat-msg ${m.role === "assistant" ? "is-ai" : ""}`}>
            <span className="chat-author">{m.role === "assistant" ? "AI analyst" : "Team"}</span>
            {m.attachments?.map((a) => (
              <a key={a.id} className="chat-file" href={api.attachmentUrl(a.id)} target="_blank" rel="noopener noreferrer">
                <Icon name="attach_file" /> {a.filename}
              </a>
            ))}
            {m.role === "assistant" ? <div className="prose"><ReactMarkdown>{m.content}</ReactMarkdown></div> : <p>{m.content}</p>}
          </div>
        ))}
        {streaming && (
          <div className="chat-msg is-ai">
            <span className="chat-author">AI analyst</span>
            <div className="prose"><ReactMarkdown>{streaming}</ReactMarkdown></div>
          </div>
        )}
        {toolActivity && <p className="muted">{toolActivity}</p>}
        {sending && isAi && !streaming && !toolActivity && <p className="muted">Thinking…</p>}
        <div ref={bottomRef} />
      </div>
      {error && <p className="form-error">{error}</p>}
      <form className="research-input" onSubmit={send}>
        <input ref={fileRef} type="file" hidden onChange={upload} accept="image/*,.pdf,.txt,.csv,.json,.zip" />
        <button type="button" className="icon-btn" onClick={() => fileRef.current?.click()} aria-label="Attach a file" title="Attach a file">
          <Icon name="attach_file" />
        </button>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} disabled={sending}
          placeholder={isAi ? "Ask the AI analyst…" : "Write a message…"} aria-label="Message" />
        {sending && streaming ? (
          <button type="button" className="btn btn-sm" onClick={() => abortRef.current?.abort()}>Stop</button>
        ) : (
          <button type="submit" className="btn btn-sm btn-primary" disabled={sending || !draft.trim()}>Send</button>
        )}
      </form>
    </div>
  );
}

/** Everything the team has gathered on a pitch: documents, notes, tasks and chats. The AI reads all of it. */
export default function ResearchPanel({ pitch, canEdit, onReload }) {
  const openDocument = useProjectStore((s) => s.openDocument);
  // Open on the first kind of research the pitch actually has
  const [tab, setTab] = useState(() => {
    const filled = { docs: pitch.documents, notes: pitch.sticky_notes, tasks: pitch.tasks, chat: pitch.chats };
    return TABS.find((t) => filled[t.id]?.length)?.id || "docs";
  });
  const [channelId, setChannelId] = useState(null);
  const [newItem, setNewItem] = useState("");
  const [error, setError] = useState(null);

  const chats = pitch.chats || [];
  const channel = chats.find((c) => c.id === channelId) || chats[0];
  const current = TABS.find((t) => t.id === tab);

  const run = async (action) => {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err.message);
    }
    onReload();
  };

  const add = (e) => {
    e.preventDefault();
    const text = newItem.trim();
    if (!text) return;
    setNewItem("");
    run(async () => {
      if (current.adds === "document") await api.createDocument(pitch.id, text);
      else if (current.adds === "note") await api.createStickyNote(pitch.id, text);
      else if (current.adds === "task") await api.createTask(pitch.id, text);
      else setChannelId((await api.createChannel(pitch.id, text, "ai_chat")).id);
    });
  };

  const remove = (kind, id) => run(() => ({
    document: api.deleteDocument, note: api.deleteStickyNote, task: api.deleteTask, chat: api.deleteChannel,
  })[kind](id));

  const tasksDone = pitch.tasks?.filter((t) => t.done).length || 0;
  const counts = { docs: pitch.documents?.length, notes: pitch.sticky_notes?.length, tasks: pitch.tasks?.length, chat: chats.length };

  const deleteButton = (kind, id, label) => canEdit && (
    <button className="icon-btn research-delete" onClick={(e) => { e.stopPropagation(); remove(kind, id); }} aria-label={`Delete ${label}`} title="Delete">
      <Icon name="close" />
    </button>
  );

  return (
    <div className="research">
      <div className="research-head">
        <h2 className="section-title">Research</h2>
        {canEdit && <AiAccessToggle itemType="threads" itemId={pitch.id} aiAccess={pitch.ai_access !== false} onChanged={onReload} />}
      </div>
      <div className="tabs" role="tablist" aria-label="Research">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className="tab" onClick={() => setTab(t.id)}>
            {t.label} {counts[t.id] > 0 && <span className="tab-count num">{counts[t.id]}</span>}
          </button>
        ))}
      </div>

      <div className="research-body">
        {tab === "docs" && (pitch.documents?.length ? (
          <ul className="research-list">
            {pitch.documents.map((d) => (
              <li key={d.id}>
                <button className="research-item" onClick={() => openDocument(d.id)}>
                  <Icon name="article" /> <span>{d.title}</span>
                  {d.ai_access === false && <AiAccessToggle itemType="documents" itemId={d.id} aiAccess={false} onChanged={onReload} compact />}
                </button>
                {deleteButton("document", d.id, d.title)}
              </li>
            ))}
          </ul>
        ) : <p className="muted">{EMPTY.docs}</p>)}

        {tab === "notes" && (pitch.sticky_notes?.length ? (
          <ul className="research-list">
            {pitch.sticky_notes.map((n) => (
              <li key={n.id}>
                <p className="research-note">{n.content}</p>
                {n.ai_access === false && <AiAccessToggle itemType="sticky-notes" itemId={n.id} aiAccess={false} onChanged={onReload} compact />}
                {deleteButton("note", n.id, "note")}
              </li>
            ))}
          </ul>
        ) : <p className="muted">{EMPTY.notes}</p>)}

        {tab === "tasks" && (pitch.tasks?.length ? (
          <>
            <p className="research-progress num">{tasksDone} of {pitch.tasks.length} done</p>
            <ul className="research-list">
              {pitch.tasks.map((t) => (
                <li key={t.id} className={t.done ? "is-done" : ""}>
                  <label className="research-task">
                    <input type="checkbox" checked={t.done} disabled={!canEdit}
                      onChange={() => run(() => api.updateTask(t.id, { done: !t.done }))} />
                    <span>{t.title}</span>
                  </label>
                  {t.ai_access === false && <AiAccessToggle itemType="tasks" itemId={t.id} aiAccess={false} onChanged={onReload} compact />}
                  {deleteButton("task", t.id, t.title)}
                </li>
              ))}
            </ul>
          </>
        ) : <p className="muted">{EMPTY.tasks}</p>)}

        {tab === "chat" && (channel ? (
          <>
            {chats.length > 1 && (
              <div className="segmented segmented-sm chat-picker" role="group" aria-label="Chat">
                {chats.map((c) => (
                  <button key={c.id} aria-pressed={c.id === channel.id} onClick={() => setChannelId(c.id)}>{c.name}</button>
                ))}
              </div>
            )}
            <Chat key={channel.id} channel={channel} onToolsUsed={onReload} />
          </>
        ) : <p className="muted">{EMPTY.chat}</p>)}
      </div>

      {error && <p className="form-error">{error}</p>}
      {canEdit && (tab !== "chat" || !channel) && (
        <form className="research-input" onSubmit={add}>
          <input value={newItem} onChange={(e) => setNewItem(e.target.value)} placeholder={current.placeholder} aria-label={current.placeholder} />
          <button type="submit" className="btn btn-sm" disabled={!newItem.trim()}>Add</button>
        </form>
      )}
    </div>
  );
}
