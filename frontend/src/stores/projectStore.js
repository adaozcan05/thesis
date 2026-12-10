import { create } from "zustand";
import { api } from "../api";

// Where the user is. view: "home" | "fund" | "pitch" | "document" | "profile" | "admin"
// tab (inside a fund): "pitches" | "watchlist" | "decisions" | "portfolio"
const HOME = { view: "home", projectId: null, projectName: "", projectRole: null, tab: "pitches", threadId: null, documentId: null };
const LOCATION_KEYS = Object.keys(HOME);

function location(state) {
  return Object.fromEntries(LOCATION_KEYS.map((k) => [k, state[k]]));
}

const useProjectStore = create((set, get) => ({
  projects: [],
  history: [],
  ...HOME,

  // Every navigation goes through here so Back always works
  navigate: (next) => set((s) => ({ history: [...s.history.slice(-19), location(s)], ...next })),

  goBack: () => {
    const { history } = get();
    if (!history.length) return set(HOME);
    set({ ...history.at(-1), history: history.slice(0, -1) });
  },

  fetchProjects: async () => {
    set({ projects: await api.listProjects() });
  },

  createProject: async (name) => {
    const p = await api.createProject(name);
    set((s) => ({ projects: [...s.projects, p] }));
    get().openFund(p.id, p.name, "owner");
  },

  deleteProject: async (id) => {
    await api.deleteProject(id);
    set((s) => ({ projects: s.projects.filter((p) => p.id !== id) }));
    if (get().projectId === id) get().goHome();
  },

  goHome: () => get().navigate({ ...HOME }),
  openFund: (projectId, projectName, projectRole) =>
    get().navigate({ view: "fund", projectId, projectName, projectRole, tab: "pitches", threadId: null, documentId: null }),
  openTab: (tab) => get().navigate({ view: "fund", tab, threadId: null, documentId: null }),
  openPitch: (threadId) => get().navigate({ view: "pitch", threadId }),
  openDocument: (documentId) => get().navigate({ view: "document", documentId }),
  openProfile: () => get().navigate({ ...HOME, view: "profile" }),
  openAdmin: () => get().navigate({ ...HOME, view: "admin" }),

  reset: () => set({ projects: [], history: [], ...HOME }),
}));

export default useProjectStore;
