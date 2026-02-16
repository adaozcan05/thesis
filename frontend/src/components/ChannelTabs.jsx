import { useState, useEffect } from "react";
import { api } from "../api";
import { useToast } from "./Toast";

function getSeenCounts() {
  try {
    return JSON.parse(localStorage.getItem("seen_counts") || "{}");
  } catch {
    return {};
  }
}

function markSeen(channelId, count) {
  const seen = getSeenCounts();
  seen[channelId] = count;
  localStorage.setItem("seen_counts", JSON.stringify(seen));
}

export default function ChannelTabs({ threadId, selected, onSelect, onChannelsLoaded }) {
  const { confirm } = useToast();
  const [channels, setChannels] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState("ai_chat");
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState("");

  useEffect(() => {
    if (!threadId) {
      setChannels([]);
      return;
    }
    api.listChannels(threadId).then((chs) => {
      setChannels(chs);
      onChannelsLoaded?.(chs);
      if (chs.length > 0 && !selected) onSelect(chs[0].id);
    }).catch(console.error);
  }, [threadId]);

  // Mark the selected channel as seen
  useEffect(() => {
    if (!selected) return;
    const ch = channels.find((c) => c.id === selected);
    if (ch) markSeen(selected, ch.message_count);
  }, [selected, channels]);

  const getUnread = (ch) => {
    const seen = getSeenCounts();
    const seenCount = seen[ch.id] || 0;
    return Math.max(0, ch.message_count - seenCount);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    const ch = await api.createChannel(threadId, name.trim(), type);
    const updated = [...channels, { ...ch, message_count: 0, last_message: null }];
    setChannels(updated);
    onChannelsLoaded?.(updated);
    setName("");
    setShowCreate(false);
    onSelect(ch.id);
  };

  const handleDelete = async (e, id) => {
    e.stopPropagation();
    if (!(await confirm("Delete this channel and all its messages?"))) return;
    try {
      await api.deleteChannel(id);
      const updated = channels.filter((c) => c.id !== id);
      setChannels(updated);
      onChannelsLoaded?.(updated);
      if (selected === id) {
        onSelect(updated.length > 0 ? updated[0].id : null);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const startRename = (e, ch) => {
    e.stopPropagation();
    setEditingId(ch.id);
    setEditName(ch.name);
  };

  const handleRename = async (id) => {
    if (!editName.trim() || editName.trim() === channels.find((c) => c.id === id)?.name) {
      setEditingId(null);
      return;
    }
    try {
      await api.renameChannel(id, editName.trim());
      const updated = channels.map((c) => c.id === id ? { ...c, name: editName.trim() } : c);
      setChannels(updated);
      onChannelsLoaded?.(updated);
    } catch (err) {
      console.error(err);
    }
    setEditingId(null);
  };

  if (!threadId) return null;

  return (
    <div className="channel-tabs">
      <div className="tabs-row">
        {channels.map((ch) => {
          const unread = getUnread(ch);
          return (
            <button
              key={ch.id}
              className={`tab ${ch.id === selected ? "tab-active" : ""}`}
              onClick={() => onSelect(ch.id)}
            >
              <span className="tab-icon">{ch.type === "ai_chat" ? "AI" : "N"}</span>
              {editingId === ch.id ? (
                <input
                  className="rename-input tab-rename"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  onBlur={() => handleRename(ch.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleRename(ch.id);
                    if (e.key === "Escape") setEditingId(null);
                  }}
                  onClick={(e) => e.stopPropagation()}
                  maxLength={200}
                  autoFocus
                />
              ) : (
                <span onDoubleClick={(e) => startRename(e, ch)}>{ch.name}</span>
              )}
              <span className="tab-count">{ch.message_count}</span>
              {unread > 0 && ch.id !== selected && (
                <span className="unread-badge">{unread}</span>
              )}
              <span
                className="tab-delete"
                onClick={(e) => handleDelete(e, ch.id)}
                title="Delete channel"
              >
                x
              </span>
            </button>
          );
        })}
        <button className="tab tab-add" onClick={() => setShowCreate(!showCreate)}>+</button>
      </div>
      {showCreate && (
        <form onSubmit={handleCreate} className="channel-create-form">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Channel name"
            maxLength={200}
            autoFocus
          />
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="ai_chat">AI Chat</option>
            <option value="note">Note</option>
          </select>
          <button type="submit">Create</button>
        </form>
      )}
    </div>
  );
}
