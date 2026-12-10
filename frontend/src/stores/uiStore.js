import { create } from "zustand";

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("theme", theme);
}

const initialTheme = localStorage.getItem("theme")
  || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
applyTheme(initialTheme);

const useUIStore = create((set, get) => ({
  theme: initialTheme,
  showMembers: false,
  paletteOpen: false,

  toggleTheme: () => {
    const theme = get().theme === "dark" ? "light" : "dark";
    applyTheme(theme);
    set({ theme });
  },
  setShowMembers: (showMembers) => set({ showMembers }),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
}));

export default useUIStore;
