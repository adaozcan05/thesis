import { useEffect, useCallback } from "react";
import "./Modal.css";

export default function Modal({ children, onClose, className = "", title = "" }) {
  const handleKeyDown = useCallback(
    (e) => {
      if (e.key === "Escape" && onClose) onClose();
    },
    [onClose]
  );

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  return (
    <>
      <div className="modal-overlay" onClick={onClose} />
      <div className={`modal-panel ${className}`}>
        {title && (
          <div className="modal-header">
            <h3 className="modal-title">{title}</h3>
            {onClose && (
              <button className="modal-close" onClick={onClose}>
                &times;
              </button>
            )}
          </div>
        )}
        <div className="modal-body">{children}</div>
      </div>
    </>
  );
}
