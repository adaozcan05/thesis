import { useState, useRef, useImperativeHandle, forwardRef } from "react";
import { api } from "../api";

const SearchBar = forwardRef(function SearchBar({ projectId, onResultClick }, ref) {
  const inputRef = useRef(null);
  useImperativeHandle(ref, () => ({
    focus: () => inputRef.current?.focus(),
  }));
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);

  const handleSearch = async (e) => {
    e.preventDefault();
    if (!query.trim() || query.trim().length < 2) return;
    setSearching(true);
    setSearched(false);
    try {
      const res = await api.searchMessages(projectId, query.trim());
      setResults(res);
      setSearched(true);
    } catch (err) {
      console.error(err);
    } finally {
      setSearching(false);
    }
  };

  const handleClear = () => {
    setQuery("");
    setResults([]);
    setSearched(false);
  };

  if (!projectId) return null;

  return (
    <div className="search-bar">
      <form onSubmit={handleSearch} className="search-form">
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search messages... (⌘K)"
          maxLength={200}
        />
        <button type="submit" disabled={searching}>
          {searching ? "..." : "Search"}
        </button>
        {searched && (
          <button type="button" className="search-clear" onClick={handleClear}>
            Clear
          </button>
        )}
      </form>
      {searched && (
        <div className="search-results">
          {results.length === 0 ? (
            <p className="hint">No results found</p>
          ) : (
            <ul className="search-result-list">
              {results.map((m) => (
                <li
                  key={m.id}
                  className="search-result-item"
                  onClick={() => onResultClick(m.channel_id, m.id)}
                >
                  <span className="search-result-role">{m.role}</span>
                  <span className="search-result-content">
                    {m.content.length > 120 ? m.content.slice(0, 120) + "..." : m.content}
                  </span>
                  <span className="search-result-meta">
                    #{m.id} · {new Date(m.created_at).toLocaleDateString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
});

export default SearchBar;
