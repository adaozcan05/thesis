import { useState, useCallback } from "react";

function getWinStore(storageKey) {
  try { return JSON.parse(localStorage.getItem(storageKey) || "{}"); }
  catch { return {}; }
}

function saveWinStore(storageKey, key, pos, size) {
  const s = getWinStore(storageKey);
  s[key] = { pos, size };
  localStorage.setItem(storageKey, JSON.stringify(s));
}

export default function useFloatingWindows(projectId, storagePrefix = "pb-wins") {
  const [windows, setWindows] = useState({});
  const [topZ, setTopZ] = useState(100);
  const storageKey = `${storagePrefix}-${projectId}`;

  const openWindow = useCallback((key, data, opts = {}) => {
    setTopZ(z => {
      setWindows(prev => {
        if (prev[key]) {
          return { ...prev, [key]: { ...prev[key], minimized: false, zIndex: z + 1, activeTab: opts.tab || prev[key].activeTab || "chat" } };
        }
        const saved = getWinStore(storageKey)[key];
        const off = Object.keys(prev).length * 30;
        return { ...prev, [key]: {
          type: opts.type || "thread",
          data,
          pos: saved?.pos || { x: 200 + off, y: 80 + off },
          size: saved?.size || { w: 520, h: 600 },
          minimized: false,
          maximized: false,
          zIndex: z + 1,
          activeTab: opts.tab || "chat",
        }};
      });
      return z + 1;
    });
  }, [storageKey]);

  const closeWindow = useCallback((key) => {
    setWindows(prev => {
      const w = prev[key];
      if (w) saveWinStore(storageKey, key, w.pos, w.size);
      const { [key]: _, ...rest } = prev;
      return rest;
    });
  }, [storageKey]);

  const focusWindow = useCallback((key) => {
    setTopZ(z => {
      setWindows(p => p[key] ? { ...p, [key]: { ...p[key], zIndex: z + 1 } } : p);
      return z + 1;
    });
  }, []);

  const minimizeWindow = useCallback((key) => {
    setWindows(p => p[key] ? { ...p, [key]: { ...p[key], minimized: true } } : p);
  }, []);

  const maximizeWindow = useCallback((key) => {
    setWindows(p => p[key] ? { ...p, [key]: { ...p[key], maximized: !p[key].maximized } } : p);
  }, []);

  const updateWinPos = useCallback((key, pos) => {
    setWindows(p => p[key] ? { ...p, [key]: { ...p[key], pos } } : p);
  }, []);

  const updateWinSize = useCallback((key, size) => {
    setWindows(p => p[key] ? { ...p, [key]: { ...p[key], size } } : p);
  }, []);

  const updateWinData = useCallback((key, data) => {
    setWindows(p => p[key] ? { ...p, [key]: { ...p[key], data } } : p);
  }, []);

  const minimizedWindows = Object.entries(windows).filter(([, w]) => w.minimized);
  const activeWindows = Object.entries(windows).filter(([, w]) => !w.minimized);

  return {
    windows, openWindow, closeWindow, focusWindow,
    minimizeWindow, maximizeWindow,
    updateWinPos, updateWinSize, updateWinData,
    minimizedWindows, activeWindows, topZ,
  };
}
