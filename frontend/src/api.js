const BASE = "http://localhost:8000";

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
    throw new Error(err.detail || `HTTP ${res.status}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

export const api = {
  // Auth
  register: async (email, password) => {
    const data = await request("/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password }),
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

  // Projects
  listProjects: () => request("/projects"),
  createProject: (name) =>
    request("/projects", { method: "POST", body: JSON.stringify({ name }) }),
  deleteProject: (id) =>
    request(`/projects/${id}`, { method: "DELETE" }),

  // Threads
  listThreads: (projectId) => request(`/projects/${projectId}/threads`),
  createThread: (projectId, title) =>
    request(`/projects/${projectId}/threads`, {
      method: "POST",
      body: JSON.stringify({ title }),
    }),
  deleteThread: (id) =>
    request(`/threads/${id}`, { method: "DELETE" }),

  // Channels
  listChannels: (threadId) => request(`/threads/${threadId}/channels`),
  createChannel: (threadId, name, type) =>
    request(`/threads/${threadId}/channels`, {
      method: "POST",
      body: JSON.stringify({ name, type }),
    }),
  deleteChannel: (id) =>
    request(`/channels/${id}`, { method: "DELETE" }),

  // Messages
  listMessages: (channelId) => request(`/channels/${channelId}/messages`),
  createMessage: (channelId, content) =>
    request(`/channels/${channelId}/messages`, {
      method: "POST",
      body: JSON.stringify({ content }),
    }),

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
};
