import { create } from "zustand";
import { api } from "../api";

const useProjectStore = create((set, get) => ({
  projects: [],
  projectId: null,
  projectName: "",
  projectRole: null,
  view: "dashboard", // "dashboard" | "project" | "chat" | "document" | "thread" | "admin"
  channelId: null,
  threadId: null,
  documentId: null,
  channelType: null,
  channels: [],
  scrollToMessageId: null,
  projectTab: "list", // "list" | "board" | "feed" | "calendar" | "daily-agenda"
  selectedDate: null, // "YYYY-MM-DD" for daily agenda
  focusThread: null, // { threadId, tab? } — triggers list/board focus
  navHistory: [], // stack of { view, projectId, projectName, projectRole, projectTab, channelId, documentId, threadId, selectedDate }

  fetchProjects: async () => {
    try {
      const projects = await api.listProjects();
      set({ projects });
    } catch (err) {
      console.error(err);
    }
  },

  setProjects: (projects) => set({ projects }),

  createProject: async (name) => {
    try {
      const p = await api.createProject(name);
      set((s) => ({ projects: [...s.projects, p] }));
      get().selectProject(p.id, p.name, "owner");
    } catch (err) {
      console.error(err);
    }
  },

  deleteProject: async (id) => {
    try {
      await api.deleteProject(id);
      set((s) => ({ projects: s.projects.filter((p) => p.id !== id) }));
      if (get().projectId === id) get().goHome();
    } catch (err) {
      console.error(err);
    }
  },

  _pushNav: () => {
    const s = get();
    const entry = { view: s.view, projectId: s.projectId, projectName: s.projectName, projectRole: s.projectRole, projectTab: s.projectTab, channelId: s.channelId, documentId: s.documentId, threadId: s.threadId, selectedDate: s.selectedDate };
    set((prev) => ({ navHistory: [...prev.navHistory.slice(-19), entry] }));
  },

  goBack: () => {
    const { navHistory } = get();
    if (navHistory.length === 0) {
      get().goHome();
      return;
    }
    const prev = navHistory[navHistory.length - 1];
    set({
      navHistory: navHistory.slice(0, -1),
      view: prev.view,
      projectId: prev.projectId,
      projectName: prev.projectName,
      projectRole: prev.projectRole,
      projectTab: prev.projectTab,
      channelId: prev.channelId,
      documentId: prev.documentId,
      threadId: prev.threadId,
      selectedDate: prev.selectedDate || null,
    });
  },

  selectProject: (id, name, role) => {
    get()._pushNav();
    set({
      projectId: id,
      projectName: name,
      projectRole: role || "owner",
      view: "project",
      projectTab: "list",
      channelId: null,
      documentId: null,
    });
  },

  setProjectTab: (tab) => {
    const s = get();
    // Push current state before switching tabs
    const entry = { view: s.view, projectId: s.projectId, projectName: s.projectName, projectRole: s.projectRole, projectTab: s.projectTab, channelId: s.channelId, documentId: s.documentId, threadId: s.threadId, selectedDate: s.selectedDate };
    set((prev) => ({ projectTab: tab, navHistory: [...prev.navHistory.slice(-19), entry] }));
  },

  openDailyAgenda: (date) => {
    const s = get();
    const entry = { view: s.view, projectId: s.projectId, projectName: s.projectName, projectRole: s.projectRole, projectTab: s.projectTab, channelId: s.channelId, documentId: s.documentId, threadId: s.threadId, selectedDate: s.selectedDate };
    set((prev) => ({ projectTab: "daily-agenda", selectedDate: date, navHistory: [...prev.navHistory.slice(-19), entry] }));
  },

  // Focus on a thread: switches to list tab and opens the thread detail panel
  focusOnThread: (threadId, tab) => set({
    projectTab: "list",
    focusThread: { threadId, tab: tab || "chat" },
  }),

  clearFocusThread: () => set({ focusThread: null }),

  goHome: () => {
    get()._pushNav();
    set({
      view: "dashboard",
      projectId: null,
      channelId: null,
      documentId: null,
    });
  },

  openChat: (chId, thId, chName) => {
    get()._pushNav();
    const { projectId, projectName, projectRole } = get();
    set({
      channelId: chId,
      threadId: thId,
      channelType: "ai_chat",
      view: "chat",
    });
    localStorage.setItem(
      "last_chat",
      JSON.stringify({
        channelId: chId,
        threadId: thId,
        channelName: chName || "",
        projectId,
        projectName,
        projectRole,
      })
    );
  },

  openDocument: (docId, thId) => {
    get()._pushNav();
    set({
      documentId: docId,
      threadId: thId,
      view: "document",
    });
  },

  openThread: (threadId) => {
    get()._pushNav();
    set({ threadId, view: "thread" });
  },

  backToBoard: () => {
    set({
      view: "project",
      channelId: null,
      documentId: null,
    });
  },

  showAdmin: () => {
    get()._pushNav();
    set({
      view: "admin",
      projectId: null,
    });
  },

  setChannelId: (id) => set({ channelId: id }),
  setChannelType: (type) => set({ channelType: type }),
  setChannels: (channels) => set({ channels }),
  setScrollToMessageId: (id) => set({ scrollToMessageId: id }),

  // Resume a chat from event or localStorage
  resumeChat: (detail) => {
    set({
      projectId: detail.projectId,
      projectName: detail.projectName,
      projectRole: detail.projectRole,
      channelId: detail.channelId,
      threadId: detail.threadId,
      channelType: "ai_chat",
      view: "chat",
    });
  },

  // Reset all state (for logout)
  reset: () => {
    set({
      projects: [],
      projectId: null,
      projectName: "",
      projectRole: null,
      view: "dashboard",
      channelId: null,
      threadId: null,
      documentId: null,
      channelType: null,
      channels: [],
      scrollToMessageId: null,
      projectTab: "list",
      selectedDate: null,
      focusThread: null,
      navHistory: [],
    });
  },
}));

export default useProjectStore;
