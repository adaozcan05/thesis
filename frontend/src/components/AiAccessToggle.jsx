import { useState } from "react";
import { api } from "../api";
import Icon from "./Icon";

const ITEM_TYPE_SLUGS = {
  chat: "channels",
  channel: "channels",
  document: "documents",
  sticky: "sticky-notes",
  task: "tasks",
  thread: "threads",
};

export default function AiAccessToggle({ itemId, itemType, aiAccess = true, onChanged, compact = false }) {
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState(aiAccess);

  const slug = ITEM_TYPE_SLUGS[itemType];

  const handleToggle = async (e) => {
    e.stopPropagation();
    if (busy) return;
    setBusy(true);
    try {
      await api.setAiAccess(slug, itemId, !current);
      setCurrent(!current);
      onChanged?.({ ai_access: !current });
    } catch (err) {
      console.error("Failed to toggle AI access:", err);
    }
    setBusy(false);
  };

  if (compact) {
    if (current) return null; // don't show badge when AI has access (default)
    return (
      <span className="ai-toggle ai-toggle-off" title="AI cannot see this item" onClick={handleToggle}>
        <Icon name="visibility_off" />
      </span>
    );
  }

  return (
    <button
      className={`ai-toggle-btn ${current ? "ai-toggle-on" : "ai-toggle-off"}`}
      onClick={handleToggle}
      disabled={busy}
      title={current ? "AI can see this item — click to hide from AI" : "AI cannot see this item — click to allow"}
    >
      <Icon name={current ? "visibility" : "visibility_off"} />
      <span className="ai-toggle-label">{current ? "AI Visible" : "AI Hidden"}</span>
    </button>
  );
}
