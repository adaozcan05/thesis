import "./SearchInput.css";

export default function SearchInput({
  value,
  onChange,
  placeholder = "Search...",
  className = "",
  autoFocus = false,
}) {
  return (
    <div className={`search-input-wrap ${className}`}>
      <span className="search-input-icon">{"\u2315"}</span>
      <input
        className="search-input"
        type="text"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        autoFocus={autoFocus}
      />
      {value && (
        <button
          className="search-input-clear"
          onClick={() => onChange({ target: { value: "" } })}
        >
          &times;
        </button>
      )}
    </div>
  );
}
