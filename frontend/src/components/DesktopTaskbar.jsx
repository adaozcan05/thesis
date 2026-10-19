import Icon from "./Icon";

function getWindowIcon(win) {
  if (!win?.data) return "description";
  const thread = win.data;
  if (thread.chats?.length) return "chat_bubble";
  if (thread.documents?.length) return "description";
  if (thread.tasks?.length) return "list_alt";
  return "alt_route";
}

export default function DesktopTaskbar({ windows, onFocus, onRestore, onOpenOverview }) {
  const entries = Object.entries(windows);
  if (entries.length === 0 && !onOpenOverview) return null;

  const active = entries.filter(([, w]) => !w.minimized).sort((a, b) => b[1].zIndex - a[1].zIndex);
  const minimized = entries.filter(([, w]) => w.minimized);

  return (
    <div className="desk-taskbar">
      {/* Grid/overview button */}
      {onOpenOverview && (
        <>
          <button className="desk-taskbar-icon" onClick={onOpenOverview} title="Overview">
            <Icon name="grid_view" />
          </button>
          {entries.length > 0 && <div className="desk-taskbar-divider" />}
        </>
      )}

      {/* Active windows */}
      {active.map(([key, win]) => (
        <button
          key={key}
          className="desk-taskbar-icon desk-taskbar-icon-active"
          onClick={() => onFocus(key)}
          title={win.data?.title || key}
        >
          <Icon name={getWindowIcon(win)} />
        </button>
      ))}

      {/* Minimized windows */}
      {minimized.map(([key, win]) => (
        <button
          key={key}
          className="desk-taskbar-icon"
          onClick={() => onRestore(key)}
          title={win.data?.title || key}
        >
          <Icon name={getWindowIcon(win)} />
        </button>
      ))}
    </div>
  );
}
