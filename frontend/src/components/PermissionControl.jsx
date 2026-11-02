import { useState, useRef, useEffect } from "react";
import { api } from "../api";

const VISIBILITY_OPTIONS = [
  { value: "all", label: "Everyone", icon: "globe" },
  { value: "editors", label: "Editors+", icon: "pencil" },
  { value: "admins", label: "Admins+", icon: "shield" },
  { value: "private", label: "Private", icon: "lock" },
];

const EDIT_OPTIONS = [
  { value: "editors", label: "Editors can edit" },
  { value: "admins", label: "Admins only" },
  { value: "owner_only", label: "Owner only" },
];

const ICON_MAP = {
  globe: "\u{1F310}",
  pencil: "\u270F\uFE0F",
  shield: "\u{1F6E1}\uFE0F",
  lock: "\u{1F512}",
};

const ITEM_TYPE_SLUGS = {
  chat: "channels",
  channel: "channels",
  document: "documents",
  sticky: "sticky-notes",
  task: "tasks",
  thread: "threads",
};

export default function PermissionControl({ itemId, itemType, visibility = "all", editPermission = "editors", onChanged, compact = false }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [currentVis, setCurrentVis] = useState(visibility);
  const [currentEdit, setCurrentEdit] = useState(editPermission);
  const ref = useRef(null);

  useEffect(() => {
    setCurrentVis(visibility);
    setCurrentEdit(editPermission);
  }, [visibility, editPermission]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    if (open) document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  const slug = ITEM_TYPE_SLUGS[itemType];
  const visOption = VISIBILITY_OPTIONS.find((o) => o.value === currentVis) || VISIBILITY_OPTIONS[0];

  const handleVisChange = async (val) => {
    if (busy || val === currentVis) return;
    setBusy(true);
    try {
      await api.setItemPermissions(slug, itemId, val, currentEdit);
      setCurrentVis(val);
      onChanged?.({ visibility: val, edit_permission: currentEdit });
    } catch (err) {
      console.error("Failed to update visibility:", err);
    }
    setBusy(false);
  };

  const handleEditChange = async (val) => {
    if (busy || val === currentEdit) return;
    setBusy(true);
    try {
      await api.setItemPermissions(slug, itemId, currentVis, val);
      setCurrentEdit(val);
      onChanged?.({ visibility: currentVis, edit_permission: val });
    } catch (err) {
      console.error("Failed to update edit permission:", err);
    }
    setBusy(false);
  };

  const handleToggle = (e) => {
    e.stopPropagation();
    setOpen(!open);
  };

  if (compact) {
    return (
      <span
        className={`perm-badge perm-${currentVis}`}
        title={`Visible to: ${visOption.label}`}
      >
        {ICON_MAP[visOption.icon]}
      </span>
    );
  }

  return (
    <div className="permission-control" ref={ref} onClick={(e) => e.stopPropagation()}>
      <button
        className={`perm-trigger perm-${currentVis}`}
        onClick={handleToggle}
        disabled={busy}
        title="Change permissions"
      >
        {ICON_MAP[visOption.icon]}
        <span className="perm-trigger-label">{visOption.label}</span>
      </button>

      {open && (
        <div className="perm-dropdown">
          <div className="perm-section">
            <div className="perm-section-title">Who can see</div>
            {VISIBILITY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                className={`perm-option ${currentVis === opt.value ? "perm-active" : ""}`}
                onClick={() => handleVisChange(opt.value)}
              >
                <span className="perm-option-icon">{ICON_MAP[opt.icon]}</span>
                {opt.label}
              </button>
            ))}
          </div>
          <div className="perm-divider" />
          <div className="perm-section">
            <div className="perm-section-title">Who can edit</div>
            {EDIT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                className={`perm-option ${currentEdit === opt.value ? "perm-active" : ""}`}
                onClick={() => handleEditChange(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
