import { createContext, useCallback, useContext, useRef, useState } from "react";

const ConfirmContext = createContext(null);

// eslint-disable-next-line react-refresh/only-export-components -- the hook belongs with its provider
export function useConfirm() {
  return useContext(ConfirmContext);
}

/** confirm("Delete this?") as a promise, shown as a styled dialog instead of the browser's blocking one. */
export function ConfirmProvider({ children }) {
  const [question, setQuestion] = useState(null);
  const resolveRef = useRef(null);

  const confirm = useCallback((message) => new Promise((resolve) => {
    resolveRef.current = resolve;
    setQuestion(message);
  }), []);

  const answer = (ok) => {
    resolveRef.current?.(ok);
    resolveRef.current = null;
    setQuestion(null);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {question && (
        <div className="overlay" onClick={() => answer(false)}>
          <div className="dialog" role="alertdialog" aria-modal="true" aria-describedby="confirm-text" onClick={(e) => e.stopPropagation()}>
            <p id="confirm-text">{question}</p>
            <div className="dialog-actions">
              <button className="btn" onClick={() => answer(false)} autoFocus>Cancel</button>
              <button className="btn btn-danger" onClick={() => answer(true)}>Confirm</button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}
