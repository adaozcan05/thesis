import { useState, useEffect, useRef, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import { api } from "../api";
import { useToast } from "./Toast";
import { SkeletonMessages } from "./ui/Skeleton";
import EmptyState from "./ui/EmptyState";
import Icon from "./Icon";

const POLL_INTERVAL = 3000;
const PAGE_SIZE = 50;

export default function ChannelView({ channelId, channelType, projectRole, scrollToMessageId, onScrollComplete }) {
  const isViewer = projectRole === "viewer";
  const { confirm } = useToast();
  const [messages, setMessages] = useState([]);
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [streamingContent, setStreamingContent] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [editContent, setEditContent] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [uploading, setUploading] = useState(false);
  const bottomRef = useRef(null);
  const messageRefs = useRef({});
  const pollingRef = useRef(null);
  const lastMsgIdRef = useRef(null);
  const fileInputRef = useRef(null);
  const abortRef = useRef(null);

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
          if (toAdd.length === 0) return prev;
          return [...prev, ...toAdd];
        });
        lastMsgIdRef.current = { channelId: lastMsgIdRef.current.channelId, id: all[all.length - 1].id };
      }
    } catch {
      // silent — polling failures are not critical
    }
  }, []);

  useEffect(() => {
    if (!channelId) {
      setMessages([]);
      lastMsgIdRef.current = null;
      return;
    }
    setLoading(true);
    setError(null);
    setHasMore(false);
    api
      .listMessages(channelId, { limit: PAGE_SIZE })
      .then((msgs) => {
        setMessages(msgs);
        setHasMore(msgs.length === PAGE_SIZE);
        lastMsgIdRef.current = msgs.length > 0
          ? { channelId, id: msgs[msgs.length - 1].id }
          : { channelId, id: 0 };
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [channelId]);

  const loadMore = async () => {
    if (loadingMore || !hasMore || messages.length === 0) return;
    setLoadingMore(true);
    try {
      const older = await api.listMessages(channelId, { limit: PAGE_SIZE, before: messages[0].id });
      setHasMore(older.length === PAGE_SIZE);
      setMessages((prev) => [...older, ...prev]);
    } catch (err) {
      setError(err.message);
    }
    setLoadingMore(false);
  };

  useEffect(() => {
    if (!channelId) return;
    pollingRef.current = setInterval(pollForNew, POLL_INTERVAL);
    return () => clearInterval(pollingRef.current);
  }, [channelId, pollForNew]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingContent]);

  useEffect(() => {
    if (scrollToMessageId && messageRefs.current[scrollToMessageId]) {
      const el = messageRefs.current[scrollToMessageId];
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.add("cv-msg-highlight");
      setTimeout(() => el.classList.remove("cv-msg-highlight"), 2000);
      onScrollComplete?.();
    }
  }, [scrollToMessageId, messages, onScrollComplete]);

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      await api.uploadFile(channelId, file);
      const msgs = await api.listMessages(channelId, { limit: PAGE_SIZE });
      setMessages(msgs);
      if (msgs.length > 0) {
        lastMsgIdRef.current = { channelId, id: msgs[msgs.length - 1].id };
      }
    } catch (err) {
      setError(err.message);
    }
    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (!content.trim() || sending) return;
    const text = content.trim();
    setSending(true);
    setError(null);
    setContent("");

    const isAi = channelType === "ai_chat";

    if (isAi) {
      try {
        setStreamingContent("");
        const controller = new AbortController();
        abortRef.current = controller;
        const { userMsg, aiMsg } = await api.streamMessage(channelId, text, (chunk) => {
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
        if (lastMsg) {
          lastMsgIdRef.current = { channelId, id: lastMsg.id };
        }
      } catch (err) {
        abortRef.current = null;
        if (err.name === "AbortError") {
          setStreamingContent("");
        } else {
          setError(err.message);
          setStreamingContent("");
        }
      }
    } else {
      try {
        const newMessages = await api.createMessage(channelId, text);
        setMessages((prev) => {
          const existingIds = new Set(prev.map((m) => m.id));
          const toAdd = newMessages.filter((m) => !existingIds.has(m.id));
          return toAdd.length > 0 ? [...prev, ...toAdd] : prev;
        });
        if (newMessages.length > 0) {
          lastMsgIdRef.current = { channelId, id: newMessages[newMessages.length - 1].id };
        }
      } catch (err) {
        setError(err.message);
      }
    }
    setSending(false);
  };

  const handleEditSave = async (id) => {
    const original = messages.find((m) => m.id === id);
    if (!editContent.trim() || editContent.trim() === original?.content) {
      setEditingId(null);
      return;
    }
    try {
      const updated = await api.editMessage(id, editContent.trim());
      setMessages((prev) => prev.map((m) => m.id === id ? updated : m));
    } catch (err) {
      setError(err.message);
    }
    setEditingId(null);
  };

  const handleDelete = async (id) => {
    if (!(await confirm("Delete this message?"))) return;
    try {
      await api.deleteMessage(id);
      setMessages((prev) => prev.filter((m) => m.id !== id));
    } catch (err) {
      setError(err.message);
    }
  };

  if (!channelId)
    return (
      <div className="cv">
        <EmptyState
          icon={"\u{1F4AC}"}
          title="No channel selected"
          description="Select a thread and channel to start, or create a new one with the + button."
        />
      </div>
    );

  const isAiChat = channelType === "ai_chat";

  return (
    <div className="cv">
      <div className="cv-feed">
        {loading && <SkeletonMessages />}
        {error && <p className="cv-error">{error}</p>}
        {hasMore && (
          <div className="cv-load-more">
            <button className="cv-load-more-btn" onClick={loadMore} disabled={loadingMore}>
              {loadingMore ? "Loading..." : "Load older messages"}
            </button>
          </div>
        )}
        {!loading && messages.length === 0 && !streamingContent && (
          <EmptyState
            icon={isAiChat ? "\u{1F916}" : "\u{1F4DD}"}
            title={isAiChat ? "Start a conversation" : "Start taking notes"}
            description={isAiChat ? "Ask AI anything about your project. It has context from all channels in this thread." : "Add notes, links, or anything you want to remember."}
          />
        )}

        {messages.map((m) => {
          const isUser = m.role === "user";
          const isAssistant = m.role === "assistant";

          return (
            <div
              key={m.id}
              ref={(el) => (messageRefs.current[m.id] = el)}
              className={`cv-msg ${isAiChat && isUser ? "cv-msg-user" : ""} ${isAiChat && isAssistant ? "cv-msg-ai" : ""}`}
            >
              {/* Avatar */}
              {isAiChat && (
                <div className={`cv-msg-avatar ${isAssistant ? "cv-msg-avatar-ai" : ""}`}>
                  {isAssistant ? (
                    <Icon name="memory" className="cv-msg-avatar-icon" />
                  ) : (
                    <span>{(m.sender_email || "U")[0].toUpperCase()}</span>
                  )}
                </div>
              )}

              <div className="cv-msg-body">
                {/* Role label */}
                {isAiChat && (
                  <span className={`cv-msg-role ${isAssistant ? "cv-msg-role-ai" : ""}`}>
                    {isAssistant ? "Cortex AI" : "You"}
                  </span>
                )}

                {/* Content */}
                {editingId === m.id ? (
                  <div className="cv-msg-edit">
                    <input
                      className="cv-msg-edit-input"
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleEditSave(m.id);
                        if (e.key === "Escape") setEditingId(null);
                      }}
                      maxLength={10000}
                      autoFocus
                    />
                    <div className="cv-msg-edit-actions">
                      <button className="cv-msg-edit-save" onClick={() => handleEditSave(m.id)}>Save</button>
                      <button className="cv-msg-edit-cancel" onClick={() => setEditingId(null)}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className={`cv-msg-bubble ${isAssistant ? "cv-msg-bubble-ai" : ""}`}>
                      {isAiChat && isAssistant ? (
                        <ReactMarkdown>{m.content}</ReactMarkdown>
                      ) : (
                        <p>{m.content}</p>
                      )}
                    </div>

                    {m.attachments?.length > 0 && (
                      <div className="cv-msg-attachments">
                        {m.attachments.map((att) => (
                          <a
                            key={att.id}
                            href={api.getAttachmentUrl(att.id)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="cv-msg-att"
                          >
                            {att.content_type.startsWith("image/") ? (
                              <img src={api.getAttachmentUrl(att.id)} alt={att.filename} className="cv-msg-att-img" />
                            ) : (
                              <span className="cv-msg-att-file">
                                <Icon name="attach_file" />
                                {att.filename} ({(att.size / 1024).toFixed(1)}KB)
                              </span>
                            )}
                          </a>
                        ))}
                      </div>
                    )}

                    <div className="cv-msg-meta">
                      <span className="cv-msg-time">
                        {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </span>
                      <span className="cv-msg-actions">
                        {m.role === "user" && (
                          <button
                            className="cv-msg-action-btn"
                            onClick={() => { setEditingId(m.id); setEditContent(m.content); }}
                            title="Edit"
                          >
                            <Icon name="edit" />
                          </button>
                        )}
                        <button
                          className="cv-msg-action-btn cv-msg-action-del"
                          onClick={() => handleDelete(m.id)}
                          title="Delete"
                        >
                          <Icon name="delete" />
                        </button>
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>
          );
        })}

        {/* Streaming AI response */}
        {streamingContent && (
          <div className="cv-msg cv-msg-ai">
            <div className="cv-msg-avatar cv-msg-avatar-ai">
              <Icon name="memory" className="cv-msg-avatar-icon" />
            </div>
            <div className="cv-msg-body">
              <span className="cv-msg-role cv-msg-role-ai">Cortex AI</span>
              <div className="cv-msg-bubble cv-msg-bubble-ai">
                <ReactMarkdown>{streamingContent}</ReactMarkdown>
                <span className="cv-streaming-cursor" />
              </div>
            </div>
          </div>
        )}

        {/* Typing indicator */}
        {sending && isAiChat && !streamingContent && (
          <div className="cv-typing">
            <span /><span /><span />
          </div>
        )}

        {/* Stop button */}
        {sending && isAiChat && streamingContent && (
          <button className="cv-stop-btn" onClick={() => abortRef.current?.abort()}>
            <Icon name="stop_circle" />
            Stop generating
          </button>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input bar */}
      {isViewer ? (
        <div className="cv-input-bar cv-viewer">
          <span>You have view-only access to this project.</span>
        </div>
      ) : (
        <form onSubmit={handleSend} className="cv-input-bar">
          <input
            ref={fileInputRef}
            type="file"
            onChange={handleFileUpload}
            style={{ display: "none" }}
            accept="image/*,.pdf,.txt,.csv,.json,.zip"
          />
          <button
            type="button"
            className="cv-input-btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={sending || uploading}
            title="Attach file"
          >
            <Icon name="attach_file" />
          </button>
          <input
            className="cv-input-text"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={isAiChat ? "Message Cortex AI..." : "Add a note..."}
            maxLength={10000}
            disabled={sending}
          />
          <button type="submit" className="cv-input-send" disabled={sending || !content.trim()}>
            <Icon name="arrow_upward" />
          </button>
        </form>
      )}
    </div>
  );
}
