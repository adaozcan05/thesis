import { useState, useEffect, useRef, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import { api } from "../api";
import { useToast } from "./Toast";
import { SkeletonMessages } from "./ui/Skeleton";
import EmptyState from "./ui/EmptyState";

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

  // Polling interval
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
      el.classList.add("message-highlight");
      setTimeout(() => el.classList.remove("message-highlight"), 2000);
      onScrollComplete?.();
    }
  }, [scrollToMessageId, messages, onScrollComplete]);

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const attachment = await api.uploadFile(channelId, file);
      // Reload messages to get the new message with attachment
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
          // Stream was stopped by user — keep partial content as a message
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
      <div className="channel-content">
        <EmptyState
          icon={"\u{1F4AC}"}
          title="No channel selected"
          description="Select a thread and channel to start, or create a new one with the + button."
        />
      </div>
    );

  const isAiChat = channelType === "ai_chat";

  return (
    <div className="channel-content">
      <div className="messages">
        {loading && <SkeletonMessages />}
        {error && <p className="panel-error">{error}</p>}
        {hasMore && (
          <div className="load-more">
            <button className="load-more-btn" onClick={loadMore} disabled={loadingMore}>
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
        {messages.map((m) => (
          <div
            key={m.id}
            ref={(el) => (messageRefs.current[m.id] = el)}
            className={`message ${isAiChat ? `message-${m.role}` : ""}`}
          >
            {isAiChat && (
              <span className="message-role">
                {m.role === "assistant" ? "AI" : "You"}
              </span>
            )}
            {editingId === m.id ? (
              <div className="message-edit-form">
                <input
                  className="message-edit-input"
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleEditSave(m.id);
                    if (e.key === "Escape") setEditingId(null);
                  }}
                  maxLength={10000}
                  autoFocus
                />
                <div className="message-edit-actions">
                  <button className="msg-edit-save" onClick={() => handleEditSave(m.id)}>Save</button>
                  <button className="msg-edit-cancel" onClick={() => setEditingId(null)}>Cancel</button>
                </div>
              </div>
            ) : (
              <>
                <span className="message-content">
                  {isAiChat && m.role === "assistant" ? (
                    <ReactMarkdown>{m.content}</ReactMarkdown>
                  ) : (
                    m.content
                  )}
                </span>
                {m.attachments?.length > 0 && (
                  <div className="message-attachments">
                    {m.attachments.map((att) => (
                      <a
                        key={att.id}
                        href={api.getAttachmentUrl(att.id)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="attachment-link"
                      >
                        {att.content_type.startsWith("image/") ? (
                          <img
                            src={api.getAttachmentUrl(att.id)}
                            alt={att.filename}
                            className="attachment-image"
                          />
                        ) : (
                          <span className="attachment-file">
                            {att.filename} ({(att.size / 1024).toFixed(1)}KB)
                          </span>
                        )}
                      </a>
                    ))}
                  </div>
                )}
                <span className="message-meta">
                  <span className="message-id">#{m.id}</span>
                  <span className="message-time">
                    {new Date(m.created_at).toLocaleTimeString()}
                  </span>
                  <span className="message-actions">
                    {m.role === "user" && (
                      <button
                        className="msg-action-btn"
                        onClick={() => { setEditingId(m.id); setEditContent(m.content); }}
                        title="Edit"
                      >
                        edit
                      </button>
                    )}
                    <button
                      className="msg-action-btn msg-action-delete"
                      onClick={() => handleDelete(m.id)}
                      title="Delete"
                    >
                      del
                    </button>
                  </span>
                </span>
              </>
            )}
          </div>
        ))}
        {streamingContent && (
          <div className="message message-assistant">
            <span className="message-role">AI</span>
            <span className="message-content">
              <ReactMarkdown>{streamingContent}</ReactMarkdown>
              <span className="streaming-cursor" />
            </span>
          </div>
        )}
        {sending && isAiChat && !streamingContent && (
          <div className="typing-indicator">
            <span></span><span></span><span></span>
          </div>
        )}
        {sending && isAiChat && streamingContent && (
          <button
            className="stop-generating-btn"
            onClick={() => abortRef.current?.abort()}
          >
            Stop generating
          </button>
        )}
        <div ref={bottomRef} />
      </div>
      {isViewer ? (
        <div className="message-form viewer-notice">
          <span>You have view-only access to this project.</span>
        </div>
      ) : (
        <form onSubmit={handleSend} className="message-form">
          <input
            ref={fileInputRef}
            type="file"
            onChange={handleFileUpload}
            style={{ display: "none" }}
            accept="image/*,.pdf,.txt,.csv,.json,.zip"
          />
          <button
            type="button"
            className="attach-btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={sending || uploading}
            title="Attach file"
          >
            {uploading ? "..." : "\uD83D\uDCCE"}
          </button>
          <input
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={isAiChat ? "Message AI..." : "Add a note..."}
            maxLength={10000}
            disabled={sending}
          />
          <button type="submit" disabled={sending}>
            {sending ? "..." : "\u2191"}
          </button>
        </form>
      )}
    </div>
  );
}
