import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import Icon from "./Icon";

const VISIBILITY = [
  { value: "all", label: "Everyone in the fund", short: "Everyone", icon: "public" },
  { value: "editors", label: "Editors and above", short: "Editors", icon: "edit" },
  { value: "admins", label: "Admins only", short: "Admins", icon: "shield" },
  { value: "private", label: "Private: the author and admins", short: "Private", icon: "lock" },
];

const EDITING = [
  { value: "editors", label: "Editors can edit" },
  { value: "admins", label: "Admins only" },
  { value: "owner_only", label: "Only the author and admins" },
];

/** Who can see and who can edit an item. itemType is the API's URL segment, e.g. "documents". */
export default function PermissionControl({ itemId, itemType, visibility = "all", editPermission = "editors", onChanged }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const set = async (nextVisibility, nextEdit) => {
    setBusy(true);
    setError(null);
    try {
      await api.setPermissions(itemType, itemId, nextVisibility, nextEdit);
      onChanged?.({ visibility: nextVisibility, edit_permission: nextEdit });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const current = VISIBILITY.find((o) => o.value === visibility) || VISIBILITY[0];

  return (
    <div className="menu-anchor" ref={ref}>
      <button className="btn btn-sm" onClick={() => setOpen((o) => !o)} disabled={busy} aria-expanded={open} aria-haspopup="true">
        <Icon name={current.icon} /> {current.short}
      </button>
      {open && (
        <div className="menu" role="group" aria-label="Sharing">
          <p className="menu-label">Who can see</p>
          {VISIBILITY.map((o) => (
            <button key={o.value} className="menu-item" aria-pressed={visibility === o.value}
              onClick={() => o.value !== visibility && set(o.value, editPermission)}>
              <Icon name={o.icon} /> {o.label}
            </button>
          ))}
          <p className="menu-label">Who can edit</p>
          {EDITING.map((o) => (
            <button key={o.value} className="menu-item" aria-pressed={editPermission === o.value}
              onClick={() => o.value !== editPermission && set(visibility, o.value)}>
              {o.label}
            </button>
          ))}
          {error && <p className="form-error">{error}</p>}
        </div>
      )}
    </div>
  );
}
