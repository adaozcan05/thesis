import { create } from "zustand";

const useUIStore = create((set, get) => ({
  sidebarCollapsed: false,
  showAI: false,
  showProfile: false,
  showMembers: false,
  showActivity: false,
  showOnboarding: !localStorage.getItem("onboarding_done"),
  theme: localStorage.getItem("theme") || "light",

  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setShowAI: (val) => set({ showAI: val }),
  setShowProfile: (val) => set({ showProfile: val }),
  setShowMembers: (val) => set({ showMembers: val }),
  setShowActivity: (val) => set({ showActivity: val }),
  setShowOnboarding: (val) => set({ showOnboarding: val }),

  toggleTheme: () => {
    const newTheme = get().theme === "dark" ? "light" : "dark";
    set({ theme: newTheme });
    document.documentElement.setAttribute("data-theme", newTheme);
    localStorage.setItem("theme", newTheme);
  },

  closeAllPanels: () => {
    set({
      showAI: false,
      showMembers: false,
      showActivity: false,
    });
  },

  // Initialize theme on mount
  initTheme: () => {
    document.documentElement.setAttribute("data-theme", get().theme);
  },
}));

export default useUIStore;
