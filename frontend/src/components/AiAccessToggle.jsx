import { useState } from "react";
import { api } from "../api";
import Icon from "./Icon";

/**
 * Whether the AI may read an item. itemType is the API's URL segment
 * (threads, documents, sticky-notes, tasks, channels). The compact form only
 * appears on items hidden from the AI, as a marker that turns access back on.
 */
export default function AiAccessToggle({ itemId, itemType, aiAccess = true, onChanged, compact = false }) {
  const [allowed, setAllowed] = useState(aiAccess);
  const [busy, setBusy] = useState(false);

  const toggle = async (e) => {
    e.stopPropagation();
    setBusy(true);
    try {
      await api.setAiAccess(itemType, itemId, !allowed);
      setAllowed(!allowed);
      onChanged?.();
    } finally {
      setBusy(false);
    }
  };

  if (compact) {
    if (allowed) return null;
    return (
      <button className="icon-btn" onClick={toggle} disabled={busy} title="Hidden from the AI. Click to let it read this."
        aria-label="Hidden from the AI. Let the AI read this">
        <Icon name="visibility_off" />
      </button>
    );
  }

  return (
    <button className={`ai-access ${allowed ? "" : "is-off"}`} onClick={toggle} disabled={busy} aria-pressed={allowed}
      title={allowed ? "The AI reads this pitch's research. Click to hide it." : "Hidden from the AI. Click to allow."}>
      <Icon name={allowed ? "visibility" : "visibility_off"} />
      {allowed ? "AI can read" : "Hidden from AI"}
    </button>
  );
}
