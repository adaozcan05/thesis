import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Panel,
  Handle,
  Position,
  useNodesState,
  useEdgesState,
  addEdge,
  useReactFlow,
  ReactFlowProvider,
  NodeResizer,
  MarkerType,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { api } from "../api";

const COLS = 3;
const GAP_X = 380;
const GAP_Y = 420;
const DEFAULT_THREAD_WIDTH = 300;

/* ─── ThreadNode ─── */
function ThreadNode({ id, data, selected }) {
  const { thread, canEdit, canAdmin, onOpenChat, onOpenDocument, onReload, onSave } = data;
  const [addingType, setAddingType] = useState(null);
  const [cardTitle, setCardTitle] = useState("");

  const handleCreateCard = async () => {
    if (!addingType) return;
    if (!cardTitle.trim() && addingType !== "sticky") return;
    try {
      if (addingType === "chat") await api.createChannel(thread.id, cardTitle.trim(), "ai_chat");
      else if (addingType === "document") await api.createDocument(thread.id, cardTitle.trim());
      else if (addingType === "sticky") await api.createStickyNote(thread.id, cardTitle.trim() || "New note");
      else if (addingType === "task") await api.createTask(thread.id, cardTitle.trim());
    } catch (err) { console.error(err); }
    setAddingType(null);
    setCardTitle("");
    onReload();
  };

  const handleDeleteThread = async (e) => {
    e.stopPropagation();
    if (!window.confirm("Delete this thread and all its contents?")) return;
    await api.deleteThread(thread.id);
    onReload();
  };

  const handleToggleTask = async (e, taskId, done) => {
    e.stopPropagation();
    await api.updateTask(taskId, { done: !done });
    onReload();
  };

  const handleDeleteItem = async (e, type, itemId) => {
    e.stopPropagation();
    try {
      if (type === "chat") await api.deleteChannel(itemId);
      else if (type === "document") await api.deleteDocument(itemId);
      else if (type === "sticky") await api.deleteStickyNote(itemId);
      else if (type === "task") await api.deleteTask(itemId);
    } catch (err) { console.error(err); }
    onReload();
  };

  return (
    <>
      <NodeResizer isVisible={selected} minWidth={220} minHeight={100} onResizeEnd={onSave} />
      <Handle type="target" position={Position.Top} id="top" />
      <Handle type="target" position={Position.Left} id="left" />
      <Handle type="source" position={Position.Bottom} id="bottom" />
      <Handle type="source" position={Position.Right} id="right" />

      <div className="thread-node">
        <div className="thread-node-header">
          <span className="thread-node-title">{thread.title}</span>
          <div className="thread-node-actions">
            {canAdmin && (
              <button className="thread-node-btn" onClick={handleDeleteThread} title="Delete thread">&times;</button>
            )}
          </div>
        </div>

        <div className="thread-node-items">
          {thread.chats?.map((ch) => (
            <div
              key={`ch-${ch.id}`}
              className="thread-node-item item-chat"
              onClick={() => onOpenChat(ch.id, thread.id, ch.name)}
            >
              <span className="item-icon">{ch.type === "ai_chat" ? "💬" : "📝"}</span>
              <span className="item-name">{ch.name}</span>
              <span className="item-meta">{ch.message_count}</span>
              {canEdit && (
                <button className="item-delete" onClick={(e) => handleDeleteItem(e, "chat", ch.id)}>&times;</button>
              )}
            </div>
          ))}

          {thread.documents?.map((doc) => (
            <div
              key={`doc-${doc.id}`}
              className="thread-node-item item-doc"
              onClick={() => onOpenDocument(doc.id, thread.id)}
            >
              <span className="item-icon">📄</span>
              <span className="item-name">{doc.title}</span>
              {canEdit && (
                <button className="item-delete" onClick={(e) => handleDeleteItem(e, "document", doc.id)}>&times;</button>
              )}
            </div>
          ))}

          {thread.sticky_notes?.map((note) => (
            <div key={`sn-${note.id}`} className={`thread-node-item item-sticky item-sticky-${note.color}`}>
              <span className="item-icon">📌</span>
              <span className="item-name">
                {note.content.length > 50 ? note.content.slice(0, 50) + "..." : note.content}
              </span>
              {canEdit && (
                <button className="item-delete" onClick={(e) => handleDeleteItem(e, "sticky", note.id)}>&times;</button>
              )}
            </div>
          ))}

          {thread.tasks?.map((task) => (
            <div key={`task-${task.id}`} className={`thread-node-item item-task ${task.done ? "item-task-done" : ""}`}>
              <label className="item-task-check" onClick={(e) => e.stopPropagation()}>
                <input
                  type="checkbox"
                  checked={task.done}
                  onChange={(e) => handleToggleTask(e, task.id, task.done)}
                />
              </label>
              <span className={`item-name ${task.done ? "item-name-done" : ""}`}>{task.title}</span>
              {canEdit && (
                <button className="item-delete" onClick={(e) => handleDeleteItem(e, "task", task.id)}>&times;</button>
              )}
            </div>
          ))}

          {(!thread.chats?.length && !thread.documents?.length &&
            !thread.sticky_notes?.length && !thread.tasks?.length) && (
            <div className="thread-node-empty">No items yet</div>
          )}
        </div>

        {canEdit && (
          <div className="thread-node-footer">
            {addingType ? (
              <div className="thread-node-add-form">
                <input
                  value={cardTitle}
                  onChange={(e) => setCardTitle(e.target.value)}
                  placeholder={addingType === "sticky" ? "Note text..." : `${addingType} name...`}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleCreateCard();
                    if (e.key === "Escape") setAddingType(null);
                  }}
                  autoFocus
                />
                <div className="thread-node-add-actions">
                  <button onClick={handleCreateCard}>Add</button>
                  <button onClick={() => setAddingType(null)}>&times;</button>
                </div>
              </div>
            ) : (
              <div className="thread-node-add-btns">
                <button onClick={() => setAddingType("chat")}>+ Chat</button>
                <button onClick={() => setAddingType("document")}>+ Doc</button>
                <button onClick={() => setAddingType("sticky")}>+ Note</button>
                <button onClick={() => setAddingType("task")}>+ Task</button>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}

/* ─── StickyNode ─── */
function StickyNode({ id, data, selected }) {
  const { content, color, onUpdate, onDelete, onSave } = data;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(content || "");

  useEffect(() => { setText(content || ""); }, [content]);

  const handleSave = () => {
    setEditing(false);
    if (text !== content) onUpdate(id, { content: text });
  };

  return (
    <>
      <NodeResizer isVisible={selected} minWidth={120} minHeight={80} onResizeEnd={onSave} />
      <Handle type="target" position={Position.Top} id="top" />
      <Handle type="target" position={Position.Left} id="left" />
      <Handle type="source" position={Position.Bottom} id="bottom" />
      <Handle type="source" position={Position.Right} id="right" />

      <div className={`canvas-sticky canvas-sticky-${color || "yellow"}`}>
        <button className="canvas-sticky-delete" onClick={() => onDelete(id)}>&times;</button>
        {editing ? (
          <textarea
            className="canvas-sticky-edit"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={handleSave}
            onKeyDown={(e) => {
              if (e.key === "Escape") handleSave();
            }}
            autoFocus
          />
        ) : (
          <div className="canvas-sticky-content" onDoubleClick={() => setEditing(true)}>
            {content || "Double-click to edit..."}
          </div>
        )}
      </div>
    </>
  );
}

/* ─── FolderNode ─── */
function FolderNode({ id, data, selected }) {
  const { title, onUpdate, onDelete, onSave } = data;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(title || "");

  useEffect(() => { setName(title || ""); }, [title]);

  const handleSave = () => {
    setEditing(false);
    if (name !== title) onUpdate(id, { title: name });
  };

  return (
    <>
      <NodeResizer isVisible={selected} minWidth={300} minHeight={200} onResizeEnd={onSave} />

      <div className="folder-node">
        <div className="folder-node-header">
          {editing ? (
            <input
              className="folder-node-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={handleSave}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSave();
                if (e.key === "Escape") { setName(title || ""); setEditing(false); }
              }}
              autoFocus
            />
          ) : (
            <span className="folder-node-title" onDoubleClick={() => setEditing(true)}>
              {title || "Untitled Folder"}
            </span>
          )}
          <button className="folder-node-delete" onClick={() => onDelete(id)}>&times;</button>
        </div>
      </div>
    </>
  );
}

/* ─── Main Canvas ─── */
function CanvasBoardInner({ projectId, projectRole, currentUserId, onOpenChat, onOpenDocument }) {
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [loading, setLoading] = useState(true);
  const reactFlow = useReactFlow();
  const saveTimerRef = useRef(null);
  const canvasInitRef = useRef(false);

  const canEdit = projectRole !== "viewer";
  const canAdmin = projectRole === "owner" || projectRole === "admin";

  // Stable refs for callbacks
  const onOpenChatRef = useRef(onOpenChat);
  const onOpenDocumentRef = useRef(onOpenDocument);
  onOpenChatRef.current = onOpenChat;
  onOpenDocumentRef.current = onOpenDocument;

  const nodeTypes = useMemo(() => ({
    thread: ThreadNode,
    canvasNote: StickyNode,
    folder: FolderNode,
  }), []);

  const defaultEdgeOptions = useMemo(() => ({
    type: "smoothstep",
    markerEnd: { type: MarkerType.ArrowClosed },
    style: { strokeWidth: 2 },
  }), []);

  // Debounced save
  const debouncedSave = useCallback(() => {
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      const currentNodes = reactFlow.getNodes();
      const currentEdges = reactFlow.getEdges();
      const viewport = reactFlow.getViewport();
      const canvasData = {
        nodes: currentNodes.map((n) => {
          const base = {
            id: n.id,
            type: n.type,
            position: n.position,
            width: n.style?.width || n.measured?.width || undefined,
            height: n.style?.height || n.measured?.height || undefined,
            parentId: n.parentId || undefined,
          };
          if (n.type === "canvasNote") {
            base.data = { content: n.data.content, color: n.data.color };
          } else if (n.type === "folder") {
            base.data = { title: n.data.title };
          }
          return base;
        }),
        edges: currentEdges.map((e) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          label: e.label || "",
        })),
        viewport,
      };
      api.saveCanvas(projectId, canvasData).catch(console.error);
    }, 500);
  }, [projectId, reactFlow]);

  // Stable save ref
  const debouncedSaveRef = useRef(debouncedSave);
  debouncedSaveRef.current = debouncedSave;

  // Canvas node callbacks (stable via ref)
  const handleCanvasNodeUpdate = useCallback((nodeId, updates) => {
    setNodes((nds) =>
      nds.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, ...updates } } : n))
    );
    setTimeout(() => debouncedSaveRef.current(), 0);
  }, [setNodes]);

  const handleDeleteCanvasNode = useCallback((nodeId) => {
    setNodes((nds) => nds.filter((n) => n.id !== nodeId));
    setEdges((eds) => eds.filter((e) => e.source !== nodeId && e.target !== nodeId));
    setTimeout(() => debouncedSaveRef.current(), 0);
  }, [setNodes, setEdges]);

  // Refs for stable callbacks in node data
  const handleCanvasNodeUpdateRef = useRef(handleCanvasNodeUpdate);
  const handleDeleteCanvasNodeRef = useRef(handleDeleteCanvasNode);
  handleCanvasNodeUpdateRef.current = handleCanvasNodeUpdate;
  handleDeleteCanvasNodeRef.current = handleDeleteCanvasNode;

  // Reload board data (after item CRUD) — preserves positions
  const reloadBoard = useCallback(async () => {
    try {
      const board = await api.getBoard(projectId);
      setNodes((prevNodes) => {
        const nodeMap = {};
        for (const n of prevNodes) {
          nodeMap[n.id] = n;
        }

        const threadNodes = board.threads.map((t, i) => {
          const existing = nodeMap[`thread-${t.id}`];
          return {
            id: `thread-${t.id}`,
            type: "thread",
            position: existing?.position || {
              x: (i % COLS) * GAP_X,
              y: Math.floor(i / COLS) * GAP_Y,
            },
            style: existing?.style || { width: DEFAULT_THREAD_WIDTH },
            parentId: existing?.parentId || undefined,
            data: {
              thread: t,
              canEdit,
              canAdmin,
              currentUserId,
              onOpenChat: (...args) => onOpenChatRef.current(...args),
              onOpenDocument: (...args) => onOpenDocumentRef.current(...args),
              onReload: () => reloadBoardRef.current(),
              onSave: () => debouncedSaveRef.current(),
            },
          };
        });

        const otherNodes = prevNodes.filter((n) => n.type !== "thread");
        // Keep folders before children
        const allNodes = [...threadNodes, ...otherNodes];
        allNodes.sort((a, b) => {
          if (a.type === "folder" && b.type !== "folder") return -1;
          if (a.type !== "folder" && b.type === "folder") return 1;
          return 0;
        });
        return allNodes;
      });
    } catch (err) {
      console.error(err);
    }
  }, [projectId, canEdit, canAdmin, currentUserId, setNodes]);

  const reloadBoardRef = useRef(reloadBoard);
  reloadBoardRef.current = reloadBoard;

  // Initial load
  useEffect(() => {
    if (!projectId) return;
    setLoading(true);
    canvasInitRef.current = false;

    Promise.all([
      api.getBoard(projectId),
      api.getCanvas(projectId),
    ]).then(([board, canvasRes]) => {
      const canvas = canvasRes?.canvas_data;
      const savedPositions = {};
      const canvasExtraNodes = [];

      if (canvas?.nodes) {
        for (const n of canvas.nodes) {
          if (n.type === "thread") {
            savedPositions[n.id] = n;
          } else {
            canvasExtraNodes.push(n);
          }
        }
      }

      // Thread nodes
      const threadNodes = board.threads.map((t, i) => {
        const saved = savedPositions[`thread-${t.id}`];
        return {
          id: `thread-${t.id}`,
          type: "thread",
          position: saved?.position || {
            x: (i % COLS) * GAP_X,
            y: Math.floor(i / COLS) * GAP_Y,
          },
          style: saved?.width ? { width: saved.width } : { width: DEFAULT_THREAD_WIDTH },
          parentId: saved?.parentId || undefined,
          data: {
            thread: t,
            canEdit,
            canAdmin,
            currentUserId,
            onOpenChat: (...args) => onOpenChatRef.current(...args),
            onOpenDocument: (...args) => onOpenDocumentRef.current(...args),
            onReload: () => reloadBoardRef.current(),
            onSave: () => debouncedSaveRef.current(),
          },
        };
      });

      // Canvas notes and folders
      const extraNodes = canvasExtraNodes.map((n) => ({
        id: n.id,
        type: n.type,
        position: n.position || { x: 0, y: 0 },
        style: {
          width: n.width || (n.type === "folder" ? 500 : 200),
          height: n.height || (n.type === "folder" ? 300 : undefined),
        },
        parentId: n.parentId || undefined,
        data: {
          ...(n.data || {}),
          onUpdate: (...args) => handleCanvasNodeUpdateRef.current(...args),
          onDelete: (...args) => handleDeleteCanvasNodeRef.current(...args),
          onSave: () => debouncedSaveRef.current(),
        },
      }));

      // React Flow requires parent nodes before children in the array
      const allNodes = [...threadNodes, ...extraNodes];
      allNodes.sort((a, b) => {
        if (a.type === "folder" && b.type !== "folder") return -1;
        if (a.type !== "folder" && b.type === "folder") return 1;
        return 0;
      });

      setNodes(allNodes);

      // Edges
      const savedEdges = (canvas?.edges || []).map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        label: e.label || "",
        type: "smoothstep",
        markerEnd: { type: MarkerType.ArrowClosed },
      }));
      setEdges(savedEdges);

      // Restore viewport
      if (canvas?.viewport) {
        setTimeout(() => {
          reactFlow.setViewport(canvas.viewport);
          canvasInitRef.current = true;
        }, 100);
      } else {
        canvasInitRef.current = true;
      }
    }).catch(console.error)
      .finally(() => setLoading(false));
  }, [projectId]);

  // Connect handler
  const onConnect = useCallback((connection) => {
    setEdges((eds) =>
      addEdge(
        { ...connection, type: "smoothstep", markerEnd: { type: MarkerType.ArrowClosed } },
        eds
      )
    );
    setTimeout(() => debouncedSaveRef.current(), 0);
  }, [setEdges]);

  // Grouping: detect if a node was dropped inside a folder
  const onNodeDragStop = useCallback((event, draggedNode) => {
    // Don't reparent folders themselves
    if (draggedNode.type === "folder") {
      debouncedSaveRef.current();
      return;
    }

    const allNodes = reactFlow.getNodes();
    const folders = allNodes.filter((n) => n.type === "folder" && n.id !== draggedNode.id);

    // Compute absolute position of the dragged node's center
    let absX = draggedNode.position.x;
    let absY = draggedNode.position.y;
    if (draggedNode.parentId) {
      const oldParent = allNodes.find((n) => n.id === draggedNode.parentId);
      if (oldParent) {
        absX += oldParent.position.x;
        absY += oldParent.position.y;
      }
    }
    const nodeW = draggedNode.measured?.width || 200;
    const nodeH = draggedNode.measured?.height || 100;
    const centerX = absX + nodeW / 2;
    const centerY = absY + nodeH / 2;

    // Find which folder (if any) the center falls inside
    let newParentId = undefined;
    for (const folder of folders) {
      const fw = folder.measured?.width || folder.style?.width || 500;
      const fh = folder.measured?.height || folder.style?.height || 300;
      if (
        centerX >= folder.position.x &&
        centerX <= folder.position.x + fw &&
        centerY >= folder.position.y &&
        centerY <= folder.position.y + fh
      ) {
        newParentId = folder.id;
        break;
      }
    }

    const currentParentId = draggedNode.parentId;
    if (newParentId !== currentParentId) {
      setNodes((nds) =>
        nds.map((n) => {
          if (n.id !== draggedNode.id) return n;

          if (newParentId) {
            // Assign to folder — convert to relative position
            const parent = allNodes.find((p) => p.id === newParentId);
            return {
              ...n,
              parentId: newParentId,
              position: {
                x: absX - (parent?.position.x || 0),
                y: absY - (parent?.position.y || 0),
              },
            };
          } else {
            // Remove from folder — convert to absolute position
            return {
              ...n,
              parentId: undefined,
              position: { x: absX, y: absY },
            };
          }
        })
      );
    }

    debouncedSaveRef.current();
  }, [reactFlow, setNodes]);

  const onEdgesDelete = useCallback(() => {
    setTimeout(() => debouncedSaveRef.current(), 0);
  }, []);

  // Toolbar: add thread
  const handleAddThread = async () => {
    const title = prompt("Thread name:");
    if (!title?.trim()) return;
    await api.createThread(projectId, title.trim());
    reloadBoardRef.current();
  };

  // Toolbar: add canvas note
  const handleAddNote = () => {
    const center = reactFlow.screenToFlowPosition({
      x: window.innerWidth / 2,
      y: window.innerHeight / 2,
    });
    const newId = `cnote-${Date.now()}`;
    setNodes((nds) => [
      ...nds,
      {
        id: newId,
        type: "canvasNote",
        position: center,
        style: { width: 200 },
        data: {
          content: "",
          color: "yellow",
          onUpdate: (...args) => handleCanvasNodeUpdateRef.current(...args),
          onDelete: (...args) => handleDeleteCanvasNodeRef.current(...args),
          onSave: () => debouncedSaveRef.current(),
        },
      },
    ]);
    setTimeout(() => debouncedSaveRef.current(), 0);
  };

  // Toolbar: add folder
  const handleAddFolder = () => {
    const center = reactFlow.screenToFlowPosition({
      x: window.innerWidth / 2,
      y: window.innerHeight / 2,
    });
    const newId = `folder-${Date.now()}`;
    setNodes((nds) => [
      ...nds,
      {
        id: newId,
        type: "folder",
        position: center,
        style: { width: 500, height: 300 },
        data: {
          title: "New Folder",
          onUpdate: (...args) => handleCanvasNodeUpdateRef.current(...args),
          onDelete: (...args) => handleDeleteCanvasNodeRef.current(...args),
          onSave: () => debouncedSaveRef.current(),
        },
      },
    ]);
    setTimeout(() => debouncedSaveRef.current(), 0);
  };

  if (loading) {
    return <div className="canvas-board-loading">Loading canvas...</div>;
  }

  return (
    <div className="canvas-board">
      <div className="canvas-flow-wrapper">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeDragStop={onNodeDragStop}
        onEdgesDelete={onEdgesDelete}
        nodeTypes={nodeTypes}
        defaultEdgeOptions={defaultEdgeOptions}
        fitView={!canvasInitRef.current}
        fitViewOptions={{ padding: 0.2 }}
        deleteKeyCode="Backspace"
        connectionLineStyle={{ strokeWidth: 2 }}
        snapToGrid
        snapGrid={[20, 20]}
      >
        <Background gap={20} size={1} />
        <Controls />
        <MiniMap
          nodeStrokeWidth={3}
          zoomable
          pannable
        />
        {canEdit && (
          <Panel position="top-center" className="canvas-toolbar">
            <button className="canvas-toolbar-btn" onClick={handleAddThread}>+ Thread</button>
            <button className="canvas-toolbar-btn" onClick={handleAddNote}>+ Note</button>
            <button className="canvas-toolbar-btn" onClick={handleAddFolder}>+ Folder</button>
          </Panel>
        )}
      </ReactFlow>
      </div>
    </div>
  );
}

export default function CanvasBoard(props) {
  return (
    <ReactFlowProvider>
      <CanvasBoardInner {...props} />
    </ReactFlowProvider>
  );
}
