import { create } from "zustand";
import { api, setAuthErrorHandler } from "../api";

const useAuthStore = create((set, get) => ({
  user: null,
  loggedIn: (() => {
    const params = new URLSearchParams(window.location.search);
    const oauthToken = params.get("token");
    if (oauthToken) {
      api.setToken(oauthToken);
      window.history.replaceState({}, "", window.location.pathname);
      return true;
    }
    return api.isLoggedIn();
  })(),
  inviteToken: (() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("invite") || null;
  })(),

  // Initialize auth error handler
  init: () => {
    setAuthErrorHandler(() => {
      set({ loggedIn: false, user: null });
    });
    // If logged in, fetch user data
    if (get().loggedIn) {
      get().fetchUser();
    }
  },

  fetchUser: async () => {
    try {
      const user = await api.getMe();
      set({ user });
    } catch {
      set({ loggedIn: false, user: null });
      api.logout();
    }
  },

  login: () => {
    set({ loggedIn: true });
    get().fetchUser();
  },

  logout: () => {
    api.logout();
    set({ loggedIn: false, user: null });
  },

  setUser: (user) => set({ user }),
  setInviteToken: (token) => set({ inviteToken: token }),
  clearInvite: () => {
    set({ inviteToken: null });
    window.history.replaceState({}, "", window.location.pathname);
  },
}));

export default useAuthStore;
