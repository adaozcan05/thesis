import { useState, useEffect } from "react";
import { api } from "../api";

export default function ChannelTabs({ threadId, selected, onSelect, onChannelsLoaded }) {
  const [channels, setChannels] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState("ai_chat");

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
    if (!confirm("Delete this channel and all its messages?")) return;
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

  if (!threadId) return null;

  return (
    <div className="channel-tabs">
      <div className="tabs-row">
        {channels.map((ch) => (
          <button
            key={ch.id}
            className={`tab ${ch.id === selected ? "tab-active" : ""}`}
            onClick={() => onSelect(ch.id)}
          >
            <span className="tab-icon">{ch.type === "ai_chat" ? "AI" : "N"}</span>
            {ch.name}
            <span className="tab-count">{ch.message_count}</span>
            <span
              className="tab-delete"
              onClick={(e) => handleDelete(e, ch.id)}
              title="Delete channel"
            >
              x
            </span>
          </button>
        ))}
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
