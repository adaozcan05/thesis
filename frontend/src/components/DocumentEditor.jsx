import { useState, useEffect, useRef } from "react";
import { api } from "../api";
import PermissionControl from "./PermissionControl";

export default function DocumentEditor({ documentId, projectRole, currentUserId, onBack }) {
  const isViewer = projectRole === "viewer";
  const [doc, setDoc] = useState(null);
  const [content, setContent] = useState("");
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState(null);
  const saveTimerRef = useRef(null);

  useEffect(() => {
    if (!documentId) return;
    api.getDocument(documentId).then((d) => {
      setDoc(d);
      setContent(d.content);
      setTitle(d.title);
    }).catch(console.error);
  }, [documentId]);

  const saveContent = async (newContent) => {
    setSaving(true);
    try {
      await api.updateDocument(documentId, { content: newContent });
      setLastSaved(new Date());
    } catch (err) {
      console.error(err);
    }
    setSaving(false);
  };

  const handleContentChange = (e) => {
    const val = e.target.value;
    setContent(val);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => saveContent(val), 1000);
  };

  const handleTitleBlur = async () => {
    if (title.trim() && title.trim() !== doc?.title) {
      await api.updateDocument(documentId, { title: title.trim() });
      setDoc((prev) => ({ ...prev, title: title.trim() }));
    }
  };

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  if (!doc) {
    return (
      <div className="doc-editor-loading">
        <div className="loading-dots"><span></span><span></span><span></span></div>
      </div>
    );
  }

  return (
    <div className="doc-editor">
      <div className="doc-editor-header">
        <button className="doc-back-btn" onClick={onBack}>&larr; Board</button>
        <input
          className="doc-title-input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={handleTitleBlur}
          onKeyDown={(e) => e.key === "Enter" && e.target.blur()}
          maxLength={200}
          placeholder="Document title..."
          readOnly={isViewer}
        />
        {!isViewer && (
          <PermissionControl
            itemId={documentId}
            itemType="document"
            visibility={doc.visibility || "all"}
            editPermission={doc.edit_permission || "editors"}
            onChanged={(perms) => setDoc((prev) => ({ ...prev, ...perms }))}
          />
        )}
        <div className="doc-save-status">
          {isViewer ? "View only" : saving ? "Saving..." : lastSaved ? `Saved ${lastSaved.toLocaleTimeString()}` : ""}
        </div>
      </div>
      <textarea
        className="doc-content"
        value={content}
        onChange={isViewer ? undefined : handleContentChange}
        placeholder={isViewer ? "" : "Start writing..."}
        readOnly={isViewer}
      />
    </div>
  );
}
