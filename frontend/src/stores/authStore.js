import { create } from "zustand";
import { api, setAuthErrorHandler } from "../api";

// After Google/GitHub sign-in the API redirects back with #token=… in the URL
// fragment, which browsers never send to servers (unlike ?query parameters).
function takeOAuthToken() {
  const oauthToken = new URLSearchParams(window.location.hash.slice(1)).get("token");
  if (!oauthToken) return;
  api.setToken(oauthToken);
  window.history.replaceState({}, "", window.location.pathname + window.location.search);
}
takeOAuthToken();

const useAuthStore = create((set, get) => ({
  user: null,
  loggedIn: api.isLoggedIn(),
  inviteToken: new URLSearchParams(window.location.search).get("invite"),

  init: () => {
    setAuthErrorHandler(() => set({ loggedIn: false, user: null }));
    if (get().loggedIn) get().fetchUser();
  },

  fetchUser: async () => {
    try {
      set({ user: await api.getMe() });
    } catch {
      api.logout();
      set({ loggedIn: false, user: null });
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

  clearInvite: () => {
    set({ inviteToken: null });
    window.history.replaceState({}, "", window.location.pathname);
  },
}));

export default useAuthStore;
