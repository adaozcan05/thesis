export const BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

let _token = localStorage.getItem("token");
let _onAuthError = null;

export function setAuthErrorHandler(handler) {
  _onAuthError = handler;
}

async function request(path, options = {}) {
  const headers = { "Content-Type": "application/json" };
  if (_token) {
    headers["Authorization"] = `Bearer ${_token}`;
  }
  const res = await fetch(`${BASE}${path}`, {
    headers,
    ...options,
  });
  if (res.status === 401) {
    _token = null;
    localStorage.removeItem("token");
    _onAuthError?.();
    throw new Error("Session expired. Please log in again.");
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Request failed" }));
    // FastAPI validation errors (422) come back as a list of {loc, msg}
    const detail = Array.isArray(err.detail) ? err.detail.map((d) => d.msg).join("; ") : err.detail;
    throw new Error(detail || `HTTP ${res.status}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

export const api = {
  // Auth
  register: async (email, password, displayName) => {
    const data = await request("/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, display_name: displayName || undefined }),
    });
    _token = data.access_token;
    localStorage.setItem("token", _token);
    return data;
  },
  login: async (email, password) => {
    const data = await request("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    _token = data.access_token;
    localStorage.setItem("token", _token);
    return data;
  },
  logout: () => {
    _token = null;
    localStorage.removeItem("token");
  },
  getMe: () => request("/auth/me"),
  isLoggedIn: () => !!_token,
  changePassword: (currentPassword, newPassword) =>
    request("/auth/password", {
      method: "PUT",
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    }),
  setPassword: (newPassword) =>
    request("/auth/set-password", {
      method: "POST",
      body: JSON.stringify({ new_password: newPassword }),
    }),
  getAuthProviders: () => request("/auth/providers"),
  forgotPassword: (email) =>
    request("/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  resetPassword: (token, newPassword) =>
    request("/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token, new_password: newPassword }),
    }),
  setToken: (token) => {
    _token = token;
    localStorage.setItem("token", _token);
  },

  // Projects
  listProjects: () => request("/projects"),
  createProject: (name) =>
    request("/projects", { method: "POST", body: JSON.stringify({ name }) }),
  renameProject: (id, name) =>
    request(`/projects/${id}`, { method: "PATCH", body: JSON.stringify({ name }) }),
  deleteProject: (id) =>
    request(`/projects/${id}`, { method: "DELETE" }),

  // Threads
  listThreads: (projectId) => request(`/projects/${projectId}/threads`),
  createThread: (projectId, title, { visibility, editPermission, ticker, direction } = {}) =>
    request(`/projects/${projectId}/threads`, {
      method: "POST",
      body: JSON.stringify({ title, ticker, direction, visibility: visibility || undefined, edit_permission: editPermission || undefined }),
    }),
  renameThread: (id, title) =>
    request(`/threads/${id}`, { method: "PATCH", body: JSON.stringify({ title }) }),
  deleteThread: (id) =>
    request(`/threads/${id}`, { method: "DELETE" }),

  // Channels
  listChannels: (threadId) => request(`/threads/${threadId}/channels`),
  createChannel: (threadId, name, type) =>
    request(`/threads/${threadId}/channels`, {
      method: "POST",
      body: JSON.stringify({ name, type }),
    }),
  renameChannel: (id, name) =>
    request(`/channels/${id}`, { method: "PATCH", body: JSON.stringify({ name }) }),
  deleteChannel: (id) =>
    request(`/channels/${id}`, { method: "DELETE" }),

  // Messages
  listMessages: (channelId, { limit, before } = {}) => {
    const params = new URLSearchParams();
    if (limit) params.set("limit", limit);
    if (before) params.set("before", before);
    const qs = params.toString();
    return request(`/channels/${channelId}/messages${qs ? `?${qs}` : ""}`);
  },
  createMessage: (channelId, content) =>
    request(`/channels/${channelId}/messages`, {
      method: "POST",
      body: JSON.stringify({ content }),
    }),
  editMessage: (id, content) =>
    request(`/messages/${id}`, { method: "PATCH", body: JSON.stringify({ content }) }),
  deleteMessage: (id) =>
    request(`/messages/${id}`, { method: "DELETE" }),
  getMessageContext: (id) => request(`/messages/${id}/context`),
  streamMessage: async (channelId, content, onChunk, { signal, onToolStart, onToolResult, onToolError } = {}) => {
    const headers = { "Content-Type": "application/json" };
    if (_token) headers["Authorization"] = `Bearer ${_token}`;
    const res = await fetch(`${BASE}/channels/${channelId}/messages/stream`, {
      method: "POST",
      headers,
      body: JSON.stringify({ content }),
      signal,
    });
    if (res.status === 401) {
      _token = null;
      localStorage.removeItem("token");
      _onAuthError?.();
      throw new Error("Session expired. Please log in again.");
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "Request failed" }));
      // FastAPI validation errors (422) come back as a list of {loc, msg}
    const detail = Array.isArray(err.detail) ? err.detail.map((d) => d.msg).join("; ") : err.detail;
    throw new Error(detail || `HTTP ${res.status}`);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let result = { userMsg: null, aiMsg: null, toolResults: [] };
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        if (!line.startsWith("data: ")) continue;
        const data = JSON.parse(line.slice(6));
        if (data.type === "user_msg") result.userMsg = data.message;
        else if (data.type === "chunk") onChunk(data.content);
        else if (data.type === "ai_msg") result.aiMsg = data.message;
        else if (data.type === "tool_start") onToolStart?.(data.tools);
        else if (data.type === "tool_result") {
          onToolResult?.(data);
          result.toolResults.push(data);
        }
        else if (data.type === "tool_error") onToolError?.(data.error);
      }
    }
    return result;
  },

  // Attachments
  uploadFile: async (channelId, file) => {
    const formData = new FormData();
    formData.append("file", file);
    const headers = {};
    if (_token) headers["Authorization"] = `Bearer ${_token}`;
    const res = await fetch(`${BASE}/channels/${channelId}/upload`, {
      method: "POST",
      headers,
      body: formData,
    });
    if (res.status === 401) {
      _token = null;
      localStorage.removeItem("token");
      _onAuthError?.();
      throw new Error("Session expired. Please log in again.");
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "Upload failed" }));
      // FastAPI validation errors (422) come back as a list of {loc, msg}
    const detail = Array.isArray(err.detail) ? err.detail.map((d) => d.msg).join("; ") : err.detail;
    throw new Error(detail || `HTTP ${res.status}`);
    }
    return res.json();
  },
  getAttachmentUrl: (attachmentId) => `${BASE}/attachments/${attachmentId}`,

  // Activity
  getActivity: (projectId) => request(`/projects/${projectId}/activity`),

  // Insights
  getInsights: (projectId) => request(`/projects/${projectId}/insights`),
  extractInsights: (projectId) =>
    request(`/projects/${projectId}/extract`, { method: "POST" }),

  // Ask
  askProject: (projectId, question) =>
    request(`/projects/${projectId}/ask`, {
      method: "POST",
      body: JSON.stringify({ question }),
    }),

  // Export
  exportProject: async (projectId) => {
    const headers = {};
    if (_token) headers["Authorization"] = `Bearer ${_token}`;
    const res = await fetch(`${BASE}/projects/${projectId}/export`, { headers });
    if (!res.ok) throw new Error("Export failed");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `project-${projectId}-export.json`;
    a.click();
    URL.revokeObjectURL(url);
  },

  // Search
  searchMessages: (projectId, query) =>
    request(`/projects/${projectId}/search?q=${encodeURIComponent(query)}`),

  // Members
  listMembers: (projectId) => request(`/projects/${projectId}/members`),
  inviteMember: (projectId, email) =>
    request(`/projects/${projectId}/members`, {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  removeMember: (projectId, memberId) =>
    request(`/projects/${projectId}/members/${memberId}`, { method: "DELETE" }),
  changeMemberRole: (projectId, memberId, role) =>
    request(`/projects/${projectId}/members/${memberId}/role`, {
      method: "PATCH",
      body: JSON.stringify({ role }),
    }),
  leaveProject: (projectId) =>
    request(`/projects/${projectId}/leave`, { method: "POST" }),
  transferOwnership: (projectId, userId) =>
    request(`/projects/${projectId}/transfer`, {
      method: "POST",
      body: JSON.stringify({ user_id: userId }),
    }),

  // User search
  searchUsers: (q) => request(`/users/search?q=${encodeURIComponent(q)}`),

  // Permissions
  setItemPermissions: (itemType, id, visibility, editPermission) =>
    request(`/${itemType}/${id}/permissions`, {
      method: "PATCH",
      body: JSON.stringify({ visibility, edit_permission: editPermission || undefined }),
    }),
  listItemAccess: (itemType, id) =>
    request(`/${itemType}/${id}/access`),
  grantItemAccess: (itemType, id, userId, permission = "view") =>
    request(`/${itemType}/${id}/access`, {
      method: "POST",
      body: JSON.stringify({ user_id: userId, permission }),
    }),
  revokeItemAccess: (itemType, id, userId) =>
    request(`/${itemType}/${id}/access`, {
      method: "DELETE",
      body: JSON.stringify({ user_id: userId }),
    }),
  setAiAccess: (itemType, id, aiAccess) =>
    request(`/${itemType}/${id}/ai-access`, {
      method: "PATCH",
      body: JSON.stringify({ ai_access: aiAccess }),
    }),

  // Invites
  createInvite: (projectId, email, role = "editor") =>
    request(`/projects/${projectId}/invites`, {
      method: "POST",
      body: JSON.stringify({ email, role }),
    }),
  listInvites: (projectId) => request(`/projects/${projectId}/invites`),
  revokeInvite: (projectId, inviteId) =>
    request(`/projects/${projectId}/invites/${inviteId}`, { method: "DELETE" }),
  getInviteInfo: (token) => request(`/invites/${token}`),
  acceptInvite: (token) =>
    request(`/invites/${token}/accept`, { method: "POST" }),
  declineInvite: (token) =>
    request(`/invites/${token}/decline`, { method: "POST" }),
  getMyInvites: () => request("/auth/me/invites"),

  // Admin
  adminListUsers: (q = "") => request(`/admin/users?q=${encodeURIComponent(q)}`),
  adminUpdateUser: (id, data) =>
    request(`/admin/users/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  adminGetStats: () => request("/admin/stats"),
  adminListProjects: () => request("/admin/projects"),
  adminDeleteProject: (id) =>
    request(`/admin/projects/${id}`, { method: "DELETE" }),

  // Dashboard
  getDashboardStats: () => request("/dashboard/stats"),

  // Board
  getBoard: (projectId) => request(`/projects/${projectId}/board`),

  // Canvas
  getCanvas: (projectId) => request(`/projects/${projectId}/canvas`),
  saveCanvas: (projectId, canvasData) =>
    request(`/projects/${projectId}/canvas`, {
      method: "PUT",
      body: JSON.stringify({ canvas_data: canvasData }),
    }),

  // Thread summarize
  summarizeThread: (threadId) =>
    request(`/threads/${threadId}/summarize`, { method: "POST" }),

  // Thread update (status, owner, title)
  updateThread: (id, data) =>
    request(`/threads/${id}`, { method: "PATCH", body: JSON.stringify(data) }),

  // Briefing
  getBriefing: (projectId) =>
    request(`/projects/${projectId}/briefing`, { method: "POST" }),

  getDailySummary: (projectId) =>
    request(`/projects/${projectId}/daily-summary`, { method: "POST" }),

  // Sticky Notes
  createStickyNote: (threadId, content, color = "yellow") =>
    request(`/threads/${threadId}/sticky-notes`, {
      method: "POST",
      body: JSON.stringify({ content, color }),
    }),
  updateStickyNote: (id, data) =>
    request(`/sticky-notes/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteStickyNote: (id) =>
    request(`/sticky-notes/${id}`, { method: "DELETE" }),

  // Tasks
  createTask: (threadId, title) =>
    request(`/threads/${threadId}/tasks`, {
      method: "POST",
      body: JSON.stringify({ title }),
    }),
  updateTask: (id, data) =>
    request(`/tasks/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteTask: (id) =>
    request(`/tasks/${id}`, { method: "DELETE" }),

  // Documents
  createDocument: (threadId, title) =>
    request(`/threads/${threadId}/documents`, {
      method: "POST",
      body: JSON.stringify({ title }),
    }),
  getDocument: (id) => request(`/documents/${id}`),
  updateDocument: (id, data) =>
    request(`/documents/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteDocument: (id) =>
    request(`/documents/${id}`, { method: "DELETE" }),

  // Feed
  getFeed: (projectId) => request(`/projects/${projectId}/feed`),
  markProjectSeen: (projectId) =>
    request(`/projects/${projectId}/seen`, { method: "POST" }),

  // AI Snapshots
  getProjectSnapshot: (projectId) =>
    request(`/projects/${projectId}/ai/snapshot`, { method: "POST" }),
  getLatestProjectSnapshot: (projectId) =>
    request(`/projects/${projectId}/ai/snapshot/latest`),
  whatShouldIDo: (projectId) =>
    request(`/projects/${projectId}/ai/what-should-i-do`, { method: "POST" }),
  getThreadSnapshot: (threadId) =>
    request(`/threads/${threadId}/ai/snapshot`, { method: "POST" }),

  // Market data
  getQuote: (ticker) => request(`/market/quote/${encodeURIComponent(ticker)}`),
  getQuotes: (tickers) => request(`/market/quotes?tickers=${encodeURIComponent(tickers.join(","))}`),
  getPriceHistory: (ticker, range = "1y") =>
    request(`/market/history/${encodeURIComponent(ticker)}?range=${range}`),

  // Watchlist
  listWatchlist: (projectId) => request(`/projects/${projectId}/watchlist`),
  addToWatchlist: (projectId, ticker, note) =>
    request(`/projects/${projectId}/watchlist`, {
      method: "POST",
      body: JSON.stringify({ ticker, note: note || undefined }),
    }),
  removeFromWatchlist: (itemId) => request(`/watchlist/${itemId}`, { method: "DELETE" }),

  // Voting & decisions
  getVoteStatus: (threadId) => request(`/threads/${threadId}/votes`),
  castVote: (threadId, choice, comment) =>
    request(`/threads/${threadId}/vote`, {
      method: "PUT",
      body: JSON.stringify({ choice, comment: comment || undefined }),
    }),
  withdrawVote: (threadId) => request(`/threads/${threadId}/vote`, { method: "DELETE" }),
  closeVote: (threadId, note) =>
    request(`/threads/${threadId}/vote/close`, {
      method: "POST",
      body: JSON.stringify({ note: note || undefined }),
    }),
  listPitchDecisions: (threadId) => request(`/threads/${threadId}/decisions`),
  listFundDecisions: (projectId) => request(`/projects/${projectId}/decisions`),

  // Portfolio
  getPortfolio: (projectId) => request(`/projects/${projectId}/portfolio`),
  openPosition: (projectId, threadId, weight, entryDate) =>
    request(`/projects/${projectId}/positions`, {
      method: "POST",
      body: JSON.stringify({ thread_id: threadId, weight, entry_date: entryDate || undefined }),
    }),
  closePosition: (positionId, exitDate) =>
    request(`/positions/${positionId}/close`, {
      method: "POST",
      body: JSON.stringify({ exit_date: exitDate || undefined }),
    }),
  deletePosition: (positionId) => request(`/positions/${positionId}`, { method: "DELETE" }),

  // SEC filings & devil's advocate
  getSecReport: (ticker) => request(`/market/sec/${encodeURIComponent(ticker)}`),
  getCritique: (threadId) => request(`/threads/${threadId}/pitch/critique`),
  runCritique: (threadId) => request(`/threads/${threadId}/pitch/critique`, { method: "POST" }),

  draftPitch: (threadId) =>
    request(`/threads/${threadId}/pitch/draft`, { method: "POST" }),
};
