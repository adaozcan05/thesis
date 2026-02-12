import { useState, useEffect, useRef } from "react";
import ReactMarkdown from "react-markdown";
import { api } from "../api";

export default function ChannelView({ channelId, channelType, scrollToMessageId, onScrollComplete }) {
  const [messages, setMessages] = useState([]);
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const bottomRef = useRef(null);
  const messageRefs = useRef({});

  useEffect(() => {
    if (!channelId) {
      setMessages([]);
      return;
    }
    setLoading(true);
    setError(null);
    api
      .listMessages(channelId)
      .then(setMessages)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [channelId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (scrollToMessageId && messageRefs.current[scrollToMessageId]) {
      const el = messageRefs.current[scrollToMessageId];
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.add("message-highlight");
      setTimeout(() => el.classList.remove("message-highlight"), 2000);
      onScrollComplete?.();
    }
  }, [scrollToMessageId, messages, onScrollComplete]);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!content.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      const newMessages = await api.createMessage(channelId, content.trim());
      setMessages((prev) => [...prev, ...newMessages]);
      setContent("");
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  if (!channelId)
    return (
      <div className="channel-content">
        <div className="empty-state">
          <div className="empty-icon">💬</div>
          <h3>No channel selected</h3>
          <p>Select a thread and channel to start, or create a new one with the + button.</p>
        </div>
      </div>
    );

  const isAiChat = channelType === "ai_chat";

  return (
    <div className="channel-content">
      <div className="messages">
        {loading && (
          <div className="loading-dots">
            <span></span><span></span><span></span>
          </div>
        )}
        {error && <p className="panel-error">{error}</p>}
        {!loading && messages.length === 0 && (
          <div className="empty-state">
            <div className="empty-icon">{isAiChat ? "🤖" : "📝"}</div>
            <h3>{isAiChat ? "Start a conversation" : "Start taking notes"}</h3>
            <p>{isAiChat ? "Ask AI anything about your project. It has context from all channels in this thread." : "Add notes, links, or anything you want to remember."}</p>
          </div>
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
            <span className="message-content">
              {isAiChat && m.role === "assistant" ? (
                <ReactMarkdown>{m.content}</ReactMarkdown>
              ) : (
                m.content
              )}
            </span>
            <span className="message-meta">
              <span className="message-id">#{m.id}</span>
              <span className="message-time">
                {new Date(m.created_at).toLocaleTimeString()}
              </span>
            </span>
          </div>
        ))}
        {sending && isAiChat && (
          <div className="typing-indicator">
            <span></span><span></span><span></span>
          </div>
        )}
        <div ref={bottomRef} />
      </div>
      <form onSubmit={handleSend} className="message-form">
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
    </div>
  );
}
