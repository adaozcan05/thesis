import { create } from "zustand";
import { api } from "../api";

const useProjectStore = create((set, get) => ({
  projects: [],
  projectId: null,
  projectName: "",
  projectRole: null,
  view: "dashboard", // "dashboard" | "project" | "chat" | "document" | "admin"
  channelId: null,
  threadId: null,
  documentId: null,
  channelType: null,
  channels: [],
  scrollToMessageId: null,
  projectTab: "overview", // "overview" | "board"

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

  selectProject: (id, name, role) => {
    set({
      projectId: id,
      projectName: name,
      projectRole: role || "owner",
      view: "project",
      projectTab: "overview",
      channelId: null,
      documentId: null,
    });
  },

  setProjectTab: (tab) => set({ projectTab: tab }),

  goHome: () => {
    set({
      view: "dashboard",
      projectId: null,
      channelId: null,
      documentId: null,
    });
  },

  openChat: (chId, thId, chName) => {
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
    set({
      documentId: docId,
      threadId: thId,
      view: "document",
    });
  },

  backToBoard: () => {
    set({
      view: "project",
      channelId: null,
      documentId: null,
    });
  },

  showAdmin: () => {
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
      projectTab: "overview",
    });
  },
}));

export default useProjectStore;
