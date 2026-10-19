import Icon from "./Icon";

export default function FloatingWindowShell({
  title,
  icon = "alt_route",
  pos, size, zIndex, minimized, maximized,
  onClose, onFocus, onMinimize, onMaximize,
  onPosChange, onSizeChange,
  children,
}) {
  if (minimized) return null;

  const handleDrag = (e) => {
    if (maximized) return;
    if (e.target.closest("button") || e.target.closest("select") || e.target.closest("input")) return;
    e.preventDefault();
    const sx = e.clientX - pos.x;
    const sy = e.clientY - pos.y;
    const move = (ev) => onPosChange({ x: ev.clientX - sx, y: ev.clientY - sy });
    const up = () => { document.removeEventListener("mousemove", move); document.removeEventListener("mouseup", up); };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  };

  // Generic edge/corner resize handler
  const handleEdgeResize = (e, edges) => {
    if (maximized) return;
    e.preventDefault();
    e.stopPropagation();
    const sx = e.clientX, sy = e.clientY;
    const sw = size.w, sh = size.h, spx = pos.x, spy = pos.y;

    const move = (ev) => {
      const dx = ev.clientX - sx;
      const dy = ev.clientY - sy;
      let newW = sw, newH = sh, newX = spx, newY = spy;

      if (edges.includes("right")) newW = Math.max(360, sw + dx);
      if (edges.includes("bottom")) newH = Math.max(300, sh + dy);
      if (edges.includes("left")) {
        const dw = Math.min(dx, sw - 360);
        newW = sw - dw;
        newX = spx + dw;
      }
      if (edges.includes("top")) {
        const dh = Math.min(dy, sh - 300);
        newH = sh - dh;
        newY = spy + dh;
      }

      onSizeChange({ w: newW, h: newH });
      if (edges.includes("left") || edges.includes("top")) {
        onPosChange({ x: newX, y: newY });
      }
    };
    const up = () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", up);
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  };

  const style = maximized
    ? { left: 0, top: 0, width: "100%", height: "100%", zIndex, borderRadius: 0 }
    : { left: pos.x, top: pos.y, width: size.w, height: size.h, zIndex };

  return (
    <div className="desk-win" style={style} onMouseDown={onFocus}>
      {/* Edge resize handles */}
      {!maximized && (
        <>
          <div className="desk-win-edge desk-win-edge-t" onMouseDown={(e) => handleEdgeResize(e, ["top"])} />
          <div className="desk-win-edge desk-win-edge-b" onMouseDown={(e) => handleEdgeResize(e, ["bottom"])} />
          <div className="desk-win-edge desk-win-edge-l" onMouseDown={(e) => handleEdgeResize(e, ["left"])} />
          <div className="desk-win-edge desk-win-edge-r" onMouseDown={(e) => handleEdgeResize(e, ["right"])} />
          <div className="desk-win-edge desk-win-edge-tl" onMouseDown={(e) => handleEdgeResize(e, ["top", "left"])} />
          <div className="desk-win-edge desk-win-edge-tr" onMouseDown={(e) => handleEdgeResize(e, ["top", "right"])} />
          <div className="desk-win-edge desk-win-edge-bl" onMouseDown={(e) => handleEdgeResize(e, ["bottom", "left"])} />
          <div className="desk-win-edge desk-win-edge-br" onMouseDown={(e) => handleEdgeResize(e, ["bottom", "right"])} />
        </>
      )}

      {/* Titlebar */}
      <div className="desk-win-titlebar" onMouseDown={handleDrag}>
        <div className="desk-win-titlebar-left">
          <Icon name={icon} className="desk-win-icon" />
          <span className="desk-win-title">{title}</span>
        </div>
        <div className="desk-win-dots">
          <button className="desk-win-dot desk-win-dot-min" onClick={(e) => { e.stopPropagation(); onMinimize(); }} title="Minimize" />
          <button className="desk-win-dot desk-win-dot-max" onClick={(e) => { e.stopPropagation(); onMaximize(); }} title="Maximize" />
          <button className="desk-win-dot desk-win-dot-close" onClick={(e) => { e.stopPropagation(); onClose(); }} title="Close" />
        </div>
      </div>

      {/* Body */}
      <div className="desk-win-body">
        {children}
      </div>
    </div>
  );
}
