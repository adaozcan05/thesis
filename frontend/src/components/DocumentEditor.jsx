import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import Icon from "./Icon";
import PermissionControl from "./PermissionControl";

const AUTOSAVE_MS = 1000;

export default function DocumentEditor({ documentId, projectRole, onBack }) {
  const readOnly = projectRole === "viewer";
  const [doc, setDoc] = useState(null);
  const [content, setContent] = useState("");
  const [title, setTitle] = useState("");
  const [status, setStatus] = useState(readOnly ? "View only" : "");
  const timerRef = useRef(null);

  useEffect(() => {
    api.getDocument(documentId).then((d) => {
      setDoc(d);
      setContent(d.content);
      setTitle(d.title);
    }).catch((err) => setStatus(err.message));
    return () => clearTimeout(timerRef.current);
  }, [documentId]);

  const save = async (fields) => {
    setStatus("Saving…");
    try {
      await api.updateDocument(documentId, fields);
      setStatus(`Saved ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`);
    } catch (err) {
      setStatus(`Not saved: ${err.message}`);
    }
  };

  const onChange = (e) => {
    setContent(e.target.value);
    clearTimeout(timerRef.current);
    const next = e.target.value;
    timerRef.current = setTimeout(() => save({ content: next }), AUTOSAVE_MS);
  };

  const saveTitle = () => {
    const next = title.trim();
    if (next && next !== doc.title) {
      setDoc((d) => ({ ...d, title: next }));
      save({ title: next });
    }
  };

  if (!doc) return <div className="page"><p className="loading">{status || "Loading document…"}</p></div>;

  return (
    <div className="page doc">
      <div className="doc-bar">
        <button className="back-link" onClick={onBack}><Icon name="arrow_back" /> Back to the pitch</button>
        <span className="muted" aria-live="polite">{status}</span>
        {!readOnly && (
          <PermissionControl itemType="documents" itemId={documentId}
            visibility={doc.visibility || "all"} editPermission={doc.edit_permission || "editors"}
            onChanged={(perms) => setDoc((d) => ({ ...d, ...perms }))} />
        )}
      </div>
      <input className="doc-title" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={saveTitle}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} maxLength={200} readOnly={readOnly} aria-label="Title" />
      <textarea className="doc-body" value={content} onChange={readOnly ? undefined : onChange} readOnly={readOnly}
        placeholder={readOnly ? "" : "Start writing. Markdown is fine."} aria-label="Document" />
    </div>
  );
}
