import { createContext, useContext, useState, useCallback, useRef } from "react";

const ToastContext = createContext(null);

export function useToast() {
  return useContext(ToastContext);
}

let confirmResolve = null;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [confirmData, setConfirmData] = useState(null);
  const idRef = useRef(0);

  const addToast = useCallback((message, type = "info") => {
    const id = ++idRef.current;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

  const confirm = useCallback((message) => {
    return new Promise((resolve) => {
      confirmResolve = resolve;
      setConfirmData({ message });
    });
  }, []);

  const handleConfirm = (result) => {
    confirmResolve?.(result);
    confirmResolve = null;
    setConfirmData(null);
  };

  return (
    <ToastContext.Provider value={{ addToast, confirm }}>
      {children}
      <div className="toast-container">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.type}`}>
            {t.message}
          </div>
        ))}
      </div>
      {confirmData && (
        <>
          <div className="confirm-overlay" onClick={() => handleConfirm(false)} />
          <div className="confirm-dialog">
            <p className="confirm-message">{confirmData.message}</p>
            <div className="confirm-actions">
              <button className="confirm-cancel" onClick={() => handleConfirm(false)}>
                Cancel
              </button>
              <button className="confirm-ok" onClick={() => handleConfirm(true)}>
                Confirm
              </button>
            </div>
          </div>
        </>
      )}
    </ToastContext.Provider>
  );
}
