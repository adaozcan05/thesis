import { useState, useEffect, useRef } from "react";
import { api } from "../api";
import { useToast } from "./Toast";
import SearchBar from "./SearchBar";
import ReactMarkdown from "react-markdown";
import PermissionControl from "./PermissionControl";
import { SkeletonBoard } from "./ui/Skeleton";
import EmptyState from "./ui/EmptyState";

export default function ProjectBoard({
  projectId, projectName, projectRole, currentUserId,
  onOpenChat, onOpenDocument,
  onShowMembers, onShowActivity, onShowAI,
  hideHeader = false,
}) {
  const { confirm } = useToast();
  const canEdit = projectRole !== "viewer";
  const canAdmin = projectRole === "owner" || projectRole === "admin";
  const [threads, setThreads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newThreadTitle, setNewThreadTitle] = useState("");
  const [addingTo, setAddingTo] = useState(null);
  const [cardTitle, setCardTitle] = useState("");
  const [editingNote, setEditingNote] = useState(null);
  const [noteContent, setNoteContent] = useState("");
  const [members, setMembers] = useState([]);
  const [threadSummary, setThreadSummary] = useState(null); // { threadId, summary, loading }

  // Task editing
  const [editingTask, setEditingTask] = useState(null);
  const [taskDueDate, setTaskDueDate] = useState("");
  const [taskAssignee, setTaskAssignee] = useState("");

  // Drag and drop
  const [dragItem, setDragItem] = useState(null);
  const [dragOverThread, setDragOverThread] = useState(null);

  const loadBoard = async () => {
    try {
      const data = await api.getBoard(projectId);
      setThreads(data.threads);
    } catch (err) {
      console.error(err);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (projectId) {
      setLoading(true);
      loadBoard();
      api.listMembers(projectId).then(setMembers).catch(() => {});
    }
  }, [projectId]);

  const handleCreateThread = async (e) => {
    e.preventDefault();
    if (!newThreadTitle.trim()) return;
    await api.createThread(projectId, newThreadTitle.trim());
    setNewThreadTitle("");
    loadBoard();
  };

  const handleDeleteThread = async (e, threadId) => {
    e.stopPropagation();
    if (!(await confirm("Delete this thread and all its contents?"))) return;
    await api.deleteThread(threadId);
    loadBoard();
  };

  const startAddCard = (threadId, type) => {
    setAddingTo({ threadId, type });
    setCardTitle("");
  };

  const handleCreateCard = async () => {
    if (!addingTo) return;
    const { threadId, type } = addingTo;
    if (!cardTitle.trim() && type !== "sticky") return;

    try {
      if (type === "chat") {
        await api.createChannel(threadId, cardTitle.trim(), "ai_chat");
      } else if (type === "document") {
        await api.createDocument(threadId, cardTitle.trim());
      } else if (type === "sticky") {
        await api.createStickyNote(threadId, cardTitle.trim() || "New note");
      } else if (type === "task") {
        await api.createTask(threadId, cardTitle.trim());
      }
    } catch (err) {
      console.error(err);
    }
    setAddingTo(null);
    setCardTitle("");
    loadBoard();
  };

  const handleToggleTask = async (taskId, done) => {
    await api.updateTask(taskId, { done: !done });
    loadBoard();
  };

  const handleDeleteChat = async (e, id) => {
    e.stopPropagation();
    if (!(await confirm("Delete this chat and all messages?"))) return;
    await api.deleteChannel(id);
    loadBoard();
  };

  const handleDeleteDocument = async (e, id) => {
    e.stopPropagation();
    await api.deleteDocument(id);
    loadBoard();
  };

  const handleDeleteStickyNote = async (e, id) => {
    e.stopPropagation();
    await api.deleteStickyNote(id);
    loadBoard();
  };

  const handleDeleteTask = async (e, id) => {
    e.stopPropagation();
    await api.deleteTask(id);
    loadBoard();
  };

  const startEditNote = (note) => {
    setEditingNote(note.id);
    setNoteContent(note.content);
  };

  const saveNote = async (id) => {
    if (noteContent.trim() !== "") {
      await api.updateStickyNote(id, { content: noteContent.trim() });
    }
    setEditingNote(null);
    loadBoard();
  };

  // Task detail editing
  const openTaskEdit = (e, task) => {
    e.stopPropagation();
    setEditingTask(task.id);
    setTaskDueDate(task.due_date || "");
    setTaskAssignee(task.assignee_id || "");
  };

  const saveTaskDetails = async (taskId) => {
    const update = {};
    if (taskDueDate) update.due_date = taskDueDate;
    if (taskAssignee) update.assignee_id = parseInt(taskAssignee);
    if (Object.keys(update).length > 0) {
      await api.updateTask(taskId, update);
      loadBoard();
    }
    setEditingTask(null);
  };

  // Thread summarize
  const handleSummarize = async (threadId) => {
    setThreadSummary({ threadId, summary: "", loading: true });
    try {
      const res = await api.summarizeThread(threadId);
      setThreadSummary({ threadId, summary: res.summary, loading: false });
    } catch (err) {
      setThreadSummary({ threadId, summary: "Could not generate summary.", loading: false });
    }
  };

  // Drag and drop handlers
  const handleDragStart = (e, item) => {
    setDragItem(item);
    e.dataTransfer.effectAllowed = "move";
    e.currentTarget.classList.add("dragging");
  };

  const handleDragEnd = (e) => {
    e.currentTarget.classList.remove("dragging");
    setDragItem(null);
    setDragOverThread(null);
  };

  const handleDragOver = (e, threadId) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDragOverThread(threadId);
  };

  const handleDragLeave = () => {
    setDragOverThread(null);
  };

  const handleDrop = async (e, targetThreadId) => {
    e.preventDefault();
    setDragOverThread(null);
    if (!dragItem || dragItem.threadId === targetThreadId) return;

    try {
      if (dragItem.type === "chat") {
        // Re-create channel in new thread (no move endpoint, delete + create)
        // For simplicity, we show a note that cross-thread moves aren't supported for chats
      } else if (dragItem.type === "sticky") {
        await api.deleteStickyNote(dragItem.id);
        await api.createStickyNote(targetThreadId, dragItem.content, dragItem.color);
      } else if (dragItem.type === "task") {
        await api.deleteTask(dragItem.id);
        await api.createTask(targetThreadId, dragItem.title);
      }
      loadBoard();
    } catch (err) {
      console.error(err);
    }
    setDragItem(null);
  };

  if (loading) {
    return (
      <div className="board">
        {!hideHeader && (
          <div className="board-header">
            <div className="board-header-left">
              <h2 className="board-title">{projectName}</h2>
            </div>
          </div>
        )}
        <SkeletonBoard />
      </div>
    );
  }

  return (
    <div className="board">
      {!hideHeader && (
        <div className="board-header">
          <div className="board-header-left">
            <h2 className="board-title">{projectName}</h2>
          </div>
          <div className="board-header-right">
            <SearchBar projectId={projectId} onResultClick={() => {}} />
            <button className="board-action-btn" onClick={onShowActivity}>Activity</button>
            <button className="board-action-btn" onClick={onShowMembers}>Members</button>
            <button className="board-action-btn board-ai-btn" onClick={onShowAI}>AI</button>
            <button className="board-action-btn" onClick={() => api.exportProject(projectId)}>Export</button>
          </div>
        </div>
      )}

      <div className="board-columns">
        {threads.length === 0 && !loading && (
          <EmptyState
            icon={"\u{1F4CB}"}
            title="No threads yet"
            description="Create your first thread to organize chats, documents, notes, and tasks."
          />
        )}
        {threads.map((thread) => (
          <div
            key={thread.id}
            className={`board-column ${dragOverThread === thread.id ? "column-drag-over" : ""}`}
            onDragOver={(e) => handleDragOver(e, thread.id)}
            onDragLeave={handleDragLeave}
            onDrop={(e) => handleDrop(e, thread.id)}
          >
            <div className="column-header">
              <h3 className="column-title">{thread.title}</h3>
              <button
                className="column-summarize"
                onClick={() => handleSummarize(thread.id)}
                title="AI Summary"
              >
                &#9733;
              </button>
              {canAdmin && <button className="column-delete" onClick={(e) => handleDeleteThread(e, thread.id)}>&times;</button>}
            </div>

            {threadSummary?.threadId === thread.id && (
              <div className="thread-summary">
                {threadSummary.loading ? (
                  <div className="loading-dots"><span></span><span></span><span></span></div>
                ) : (
                  <>
                    <ReactMarkdown>{threadSummary.summary}</ReactMarkdown>
                    <button className="thread-summary-close" onClick={() => setThreadSummary(null)}>&times;</button>
                  </>
                )}
              </div>
            )}

            <div className="column-cards">
              {thread.chats?.map((ch) => (
                <div
                  key={`ch-${ch.id}`}
                  className={`board-card card-chat ${ch.visibility !== "all" ? "card-private" : ""}`}
                  onClick={() => onOpenChat(ch.id, thread.id, ch.name)}
                  draggable
                  onDragStart={(e) => handleDragStart(e, { type: "chat", id: ch.id, threadId: thread.id })}
                  onDragEnd={handleDragEnd}
                >
                  <div className="card-type-badge badge-chat">
                    <PermissionControl itemId={ch.id} itemType="chat" visibility={ch.visibility} editPermission={ch.edit_permission} compact />
                    {ch.type === "ai_chat" ? "AI Chat" : "Note"}
                  </div>
                  <div className="card-title">{ch.name}</div>
                  <div className="card-meta">{ch.message_count} messages</div>
                  {canEdit && (
                    <PermissionControl itemId={ch.id} itemType="chat" visibility={ch.visibility} editPermission={ch.edit_permission} onChanged={() => loadBoard()} />
                  )}
                  {canEdit && <button className="card-delete" onClick={(e) => handleDeleteChat(e, ch.id)}>&times;</button>}
                </div>
              ))}

              {thread.documents?.map((doc) => (
                <div
                  key={`doc-${doc.id}`}
                  className={`board-card card-document ${doc.visibility !== "all" ? "card-private" : ""}`}
                  onClick={() => onOpenDocument(doc.id, thread.id)}
                >
                  <div className="card-type-badge badge-doc">
                    <PermissionControl itemId={doc.id} itemType="document" visibility={doc.visibility} editPermission={doc.edit_permission} compact />
                    Document
                  </div>
                  <div className="card-title">{doc.title}</div>
                  {canEdit && (
                    <PermissionControl itemId={doc.id} itemType="document" visibility={doc.visibility} editPermission={doc.edit_permission} onChanged={() => loadBoard()} />
                  )}
                  {canEdit && <button className="card-delete" onClick={(e) => handleDeleteDocument(e, doc.id)}>&times;</button>}
                </div>
              ))}

              {thread.sticky_notes?.map((note) => (
                <div
                  key={`sn-${note.id}`}
                  className={`board-card card-sticky card-sticky-${note.color} ${note.visibility !== "all" ? "card-private" : ""}`}
                  onClick={() => startEditNote(note)}
                  draggable
                  onDragStart={(e) => handleDragStart(e, { type: "sticky", id: note.id, threadId: thread.id, content: note.content, color: note.color })}
                  onDragEnd={handleDragEnd}
                >
                  {note.visibility !== "all" && <span className="private-icon card-private-badge"><PermissionControl itemId={note.id} itemType="sticky" visibility={note.visibility} editPermission={note.edit_permission} compact /></span>}
                  {editingNote === note.id ? (
                    <textarea
                      className="sticky-edit"
                      value={noteContent}
                      onChange={(e) => setNoteContent(e.target.value)}
                      onBlur={() => saveNote(note.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); saveNote(note.id); }
                        if (e.key === "Escape") setEditingNote(null);
                      }}
                      onClick={(e) => e.stopPropagation()}
                      autoFocus
                    />
                  ) : (
                    <div className="sticky-content">{note.content}</div>
                  )}
                  {canEdit && (
                    <PermissionControl itemId={note.id} itemType="sticky" visibility={note.visibility} editPermission={note.edit_permission} onChanged={() => loadBoard()} />
                  )}
                  {canEdit && <button className="card-delete" onClick={(e) => handleDeleteStickyNote(e, note.id)}>&times;</button>}
                </div>
              ))}

              {thread.tasks?.map((task) => (
                <div
                  key={`task-${task.id}`}
                  className={`board-card card-task ${task.done ? "task-done" : ""} ${task.visibility !== "all" ? "card-private" : ""}`}
                  draggable
                  onDragStart={(e) => handleDragStart(e, { type: "task", id: task.id, threadId: thread.id, title: task.title })}
                  onDragEnd={handleDragEnd}
                >
                  <label className="task-checkbox" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={task.done}
                      onChange={() => handleToggleTask(task.id, task.done)}
                    />
                    <span className={`task-title ${task.done ? "task-title-done" : ""}`}>{task.title}</span>
                  </label>
                  <div className="task-meta">
                    {task.due_date && (
                      <span className={`task-due ${new Date(task.due_date) < new Date() && !task.done ? "task-overdue" : ""}`}>
                        {new Date(task.due_date).toLocaleDateString()}
                      </span>
                    )}
                    {task.assignee_email && (
                      <span className="task-assignee" title={task.assignee_email}>
                        {task.assignee_email.split("@")[0]}
                      </span>
                    )}
                    <button className="task-edit-btn" onClick={(e) => openTaskEdit(e, task)} title="Edit details">&#9998;</button>
                  </div>
                  {editingTask === task.id && (
                    <div className="task-detail-edit" onClick={(e) => e.stopPropagation()}>
                      <div className="task-detail-row">
                        <label>Due:</label>
                        <input
                          type="date"
                          value={taskDueDate}
                          onChange={(e) => setTaskDueDate(e.target.value)}
                        />
                      </div>
                      <div className="task-detail-row">
                        <label>Assign:</label>
                        <select value={taskAssignee} onChange={(e) => setTaskAssignee(e.target.value)}>
                          <option value="">Unassigned</option>
                          {members.map((m) => (
                            <option key={m.user_id} value={m.user_id}>{m.email}</option>
                          ))}
                        </select>
                      </div>
                      <div className="task-detail-actions">
                        <button onClick={() => saveTaskDetails(task.id)}>Save</button>
                        <button onClick={() => setEditingTask(null)}>Cancel</button>
                      </div>
                    </div>
                  )}
                  {canEdit && task.created_by_id === currentUserId && (
                    <PermissionControl itemId={task.id} itemType="task" visibility={task.visibility} editPermission={task.edit_permission} onChanged={() => loadBoard()} />
                  )}
                  {canEdit && <button className="card-delete" onClick={(e) => handleDeleteTask(e, task.id)}>&times;</button>}
                </div>
              ))}
            </div>

            {canEdit && (addingTo?.threadId === thread.id ? (
              <div className="add-card-form">
                <input
                  value={cardTitle}
                  onChange={(e) => setCardTitle(e.target.value)}
                  placeholder={addingTo.type === "sticky" ? "Note text..." : `${addingTo.type} name...`}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleCreateCard();
                    if (e.key === "Escape") setAddingTo(null);
                  }}
                  autoFocus
                />
                <div className="add-card-actions">
                  <button className="add-card-confirm" onClick={handleCreateCard}>Add</button>
                  <button className="add-card-cancel" onClick={() => setAddingTo(null)}>Cancel</button>
                </div>
              </div>
            ) : (
              <div className="add-card-buttons">
                <button className="add-card-btn" onClick={() => startAddCard(thread.id, "chat")}>+ Chat</button>
                <button className="add-card-btn" onClick={() => startAddCard(thread.id, "document")}>+ Doc</button>
                <button className="add-card-btn" onClick={() => startAddCard(thread.id, "sticky")}>+ Note</button>
                <button className="add-card-btn" onClick={() => startAddCard(thread.id, "task")}>+ Task</button>
              </div>
            ))}
          </div>
        ))}

        {canEdit && (
          <div className="board-column board-column-add">
            <form onSubmit={handleCreateThread} className="add-thread-form">
              <input
                value={newThreadTitle}
                onChange={(e) => setNewThreadTitle(e.target.value)}
                placeholder="+ Add thread..."
                maxLength={200}
              />
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
