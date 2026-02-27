import { useState } from "react";
import { api } from "../api";

const TOGGLE_MAP = {
  chat: api.toggleChannelPrivacy,
  document: api.toggleDocumentPrivacy,
  sticky: api.toggleStickyNotePrivacy,
  task: api.toggleTaskPrivacy,
};

export default function PrivacyToggle({ itemId, itemType, isPrivate, onToggled }) {
  const [busy, setBusy] = useState(false);

  const handleToggle = async (e) => {
    e.stopPropagation();
    const toggleFn = TOGGLE_MAP[itemType];
    if (!toggleFn || busy) return;
    setBusy(true);
    try {
      await toggleFn(itemId, !isPrivate);
      onToggled?.(!isPrivate);
    } catch (err) {
      console.error(err);
    }
    setBusy(false);
  };

  return (
    <button
      className={`privacy-toggle ${isPrivate ? "privacy-locked" : "privacy-unlocked"}`}
      onClick={handleToggle}
      title={isPrivate ? "Private — click to make visible to all" : "Visible to all — click to make private"}
      disabled={busy}
    >
      {isPrivate ? "\uD83D\uDD12" : "\uD83D\uDD13"}
    </button>
  );
}
