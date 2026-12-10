export const BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

let token = localStorage.getItem("token");
let onAuthError = null;

export function setAuthErrorHandler(handler) {
  onAuthError = handler;
}

function storeToken(value) {
  token = value;
  if (value) localStorage.setItem("token", value);
  else localStorage.removeItem("token");
}

function authHeaders(extra = {}) {
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

// Shared by every call: a 401 logs the user out, other errors carry the API's message
async function checked(res) {
  if (res.status === 401) {
    storeToken(null);
    onAuthError?.();
    throw new Error("Session expired. Please log in again.");
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    // FastAPI validation errors (422) come back as a list of {loc, msg}
    const detail = Array.isArray(err.detail) ? err.detail.map((d) => d.msg).join("; ") : err.detail;
    throw new Error(detail || `Request failed (${res.status})`);
  }
  return res;
}

async function request(path, { method = "GET", body } = {}) {
  const res = await checked(await fetch(`${BASE}${path}`, {
    method,
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
  return res.status === 204 ? null : res.json();
}

const post = (path, body) => request(path, { method: "POST", body });
const patch = (path, body) => request(path, { method: "PATCH", body });
const put = (path, body) => request(path, { method: "PUT", body });
const del = (path, body) => request(path, { method: "DELETE", body });
const enc = encodeURIComponent;

async function readEvents(res, handlers) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const result = { userMsg: null, aiMsg: null, toolResults: [] };
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return result;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      const event = JSON.parse(line.slice(6));
      if (event.type === "user_msg") result.userMsg = event.message;
      else if (event.type === "ai_msg") result.aiMsg = event.message;
      else if (event.type === "chunk") handlers.onChunk(event.content);
      else if (event.type === "tool_start") handlers.onToolStart?.(event.tools);
      else if (event.type === "tool_result") result.toolResults.push(event);
      else if (event.type === "tool_error") handlers.onToolError?.(event.error);
    }
  }
}

export const api = {
  isLoggedIn: () => Boolean(token),
  setToken: storeToken,
  logout: () => storeToken(null),

  register: async (email, password, displayName) => {
    const data = await post("/auth/register", { email, password, display_name: displayName || undefined });
    storeToken(data.access_token);
    return data;
  },
  login: async (email, password) => {
    const data = await post("/auth/login", { email, password });
    storeToken(data.access_token);
    return data;
  },
  getMe: () => request("/auth/me"),
  getAuthProviders: () => request("/auth/providers"),
  changePassword: (currentPassword, newPassword) =>
    put("/auth/password", { current_password: currentPassword, new_password: newPassword }),
  forgotPassword: (email) => post("/auth/forgot-password", { email }),
  resetPassword: (resetToken, newPassword) =>
    post("/auth/reset-password", { token: resetToken, new_password: newPassword }),

  // Funds (called projects by the API)
  listProjects: () => request("/projects"),
  createProject: (name) => post("/projects", { name }),
  deleteProject: (id) => del(`/projects/${id}`),

  listMembers: (projectId) => request(`/projects/${projectId}/members`),
  addMember: (projectId, email) => post(`/projects/${projectId}/members`, { email }),
  removeMember: (projectId, memberId) => del(`/projects/${projectId}/members/${memberId}`),
  changeMemberRole: (projectId, memberId, role) =>
    patch(`/projects/${projectId}/members/${memberId}/role`, { role }),
  leaveProject: (projectId) => post(`/projects/${projectId}/leave`),

  createInvite: (projectId, email, role) => post(`/projects/${projectId}/invites`, { email, role }),
  listInvites: (projectId) => request(`/projects/${projectId}/invites`),
  revokeInvite: (projectId, inviteId) => del(`/projects/${projectId}/invites/${inviteId}`),
  getInviteInfo: (inviteToken) => request(`/invites/${inviteToken}`),
  acceptInvite: (inviteToken) => post(`/invites/${inviteToken}/accept`),
  declineInvite: (inviteToken) => post(`/invites/${inviteToken}/decline`),

  // Pitches (threads) and the research attached to them
  listPitches: (projectId) => request(`/projects/${projectId}/pitches`).then((r) => r.threads),
  createPitch: (projectId, { title, ticker, direction }) =>
    post(`/projects/${projectId}/threads`, { title, ticker, direction }),
  updatePitch: (id, fields) => patch(`/threads/${id}`, fields),
  draftPitch: (id) => post(`/threads/${id}/pitch/draft`),
  getCritique: (id) => request(`/threads/${id}/pitch/critique`),
  runCritique: (id) => post(`/threads/${id}/pitch/critique`),

  createChannel: (threadId, name, type) => post(`/threads/${threadId}/channels`, { name, type }),
  deleteChannel: (id) => del(`/channels/${id}`),
  listMessages: (channelId, { limit } = {}) =>
    request(`/channels/${channelId}/messages${limit ? `?limit=${limit}` : ""}`),
  createMessage: (channelId, content) => post(`/channels/${channelId}/messages`, { content }),
  streamMessage: async (channelId, content, { onChunk, onToolStart, onToolError, signal }) => {
    const res = await checked(await fetch(`${BASE}/channels/${channelId}/messages/stream`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ content }),
      signal,
    }));
    return readEvents(res, { onChunk, onToolStart, onToolError });
  },
  uploadFile: async (channelId, file) => {
    const form = new FormData();
    form.append("file", file);
    const res = await checked(await fetch(`${BASE}/channels/${channelId}/upload`, {
      method: "POST",
      headers: authHeaders(),
      body: form,
    }));
    return res.json();
  },
  attachmentUrl: (id) => `${BASE}/attachments/${id}`,

  createStickyNote: (threadId, content) => post(`/threads/${threadId}/sticky-notes`, { content }),
  deleteStickyNote: (id) => del(`/sticky-notes/${id}`),
  createTask: (threadId, title) => post(`/threads/${threadId}/tasks`, { title }),
  updateTask: (id, fields) => patch(`/tasks/${id}`, fields),
  deleteTask: (id) => del(`/tasks/${id}`),
  createDocument: (threadId, title) => post(`/threads/${threadId}/documents`, { title }),
  getDocument: (id) => request(`/documents/${id}`),
  updateDocument: (id, fields) => patch(`/documents/${id}`, fields),
  deleteDocument: (id) => del(`/documents/${id}`),

  // itemType is the URL segment: threads, channels, documents, sticky-notes or tasks
  setPermissions: (itemType, id, visibility, editPermission) =>
    patch(`/${itemType}/${id}/permissions`, { visibility, edit_permission: editPermission }),
  setAiAccess: (itemType, id, aiAccess) => patch(`/${itemType}/${id}/ai-access`, { ai_access: aiAccess }),

  // Market data
  getQuote: (ticker) => request(`/market/quote/${enc(ticker)}`),
  getQuotes: (tickers) => request(`/market/quotes?tickers=${enc(tickers.join(","))}`),
  getPriceHistory: (ticker, range) => request(`/market/history/${enc(ticker)}?range=${range}`),
  getSecReport: (ticker) => request(`/market/sec/${enc(ticker)}`),

  listWatchlist: (projectId) => request(`/projects/${projectId}/watchlist`),
  addToWatchlist: (projectId, ticker, note) =>
    post(`/projects/${projectId}/watchlist`, { ticker, note: note || undefined }),
  removeFromWatchlist: (itemId) => del(`/watchlist/${itemId}`),

  // Votes and decisions
  getVoteStatus: (threadId) => request(`/threads/${threadId}/votes`),
  castVote: (threadId, choice, comment) => put(`/threads/${threadId}/vote`, { choice, comment: comment || undefined }),
  withdrawVote: (threadId) => del(`/threads/${threadId}/vote`),
  closeVote: (threadId, note) => post(`/threads/${threadId}/vote/close`, { note: note || undefined }),
  listPitchDecisions: (threadId) => request(`/threads/${threadId}/decisions`),
  listFundDecisions: (projectId) => request(`/projects/${projectId}/decisions`),

  // Paper portfolio
  getPortfolio: (projectId) => request(`/projects/${projectId}/portfolio`),
  openPosition: (projectId, threadId, weight, entryDate) =>
    post(`/projects/${projectId}/positions`, { thread_id: threadId, weight, entry_date: entryDate || undefined }),
  closePosition: (positionId, exitDate) => post(`/positions/${positionId}/close`, { exit_date: exitDate || undefined }),
  deletePosition: (positionId) => del(`/positions/${positionId}`),

  // Site admin
  adminStats: () => request("/admin/stats"),
  adminListUsers: (q = "") => request(`/admin/users?q=${enc(q)}`),
  adminUpdateUser: (id, fields) => patch(`/admin/users/${id}`, fields),
  adminListProjects: () => request("/admin/projects"),
  adminDeleteProject: (id) => del(`/admin/projects/${id}`),
};
