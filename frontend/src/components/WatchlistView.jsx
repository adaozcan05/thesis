import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import useProjectStore from "../stores/projectStore";
import { formatPrice, formatCompactMoney, formatRatio } from "../format";
import Icon from "./Icon";
import { Change } from "./MarketPanel";

function YearPosition({ quote }) {
  const { year_low: lo, year_high: hi, price } = quote;
  if (lo == null || hi == null || hi <= lo) return <span className="wl-dim">—</span>;
  const pos = Math.min(100, Math.max(0, ((price - lo) / (hi - lo)) * 100));
  return (
    <div className="wl-pos" title={`52-week range ${formatPrice(lo, quote.currency)} – ${formatPrice(hi, quote.currency)}`}>
      <div className="mk-range-track"><span className="mk-range-marker" style={{ left: `${pos}%` }} /></div>
      <span className="sr-only">{Math.round(pos)}% of the way from the 52-week low to the high</span>
    </div>
  );
}

export default function WatchlistView({ projectId, projectName, projectRole }) {
  const openThread = useProjectStore((s) => s.openThread);
  const canEdit = projectRole === "owner" || projectRole === "admin" || projectRole === "editor";

  const [items, setItems] = useState(null);
  const [quotes, setQuotes] = useState({});
  const [ticker, setTicker] = useState("");
  const [note, setNote] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    const list = await api.listWatchlist(projectId);
    setItems(list);
    if (list.length) {
      api.getQuotes(list.map((i) => i.ticker)).then(setQuotes).catch(() => {});
    }
  }, [projectId]);

  useEffect(() => { load().catch(() => setItems([])); }, [load]);

  const add = async (e) => {
    e.preventDefault();
    if (!ticker.trim() || adding) return;
    setAdding(true);
    setError(null);
    try {
      const item = await api.addToWatchlist(projectId, ticker.trim(), note.trim());
      setItems((prev) => [item, ...(prev || [])]);
      setTicker("");
      setNote("");
      api.getQuote(item.ticker).then((q) => setQuotes((prev) => ({ ...prev, [item.ticker]: q }))).catch(() => {});
    } catch (err) {
      setError(err.message);
    } finally {
      setAdding(false);
    }
  };

  const remove = async (item) => {
    setBusyId(item.id);
    try {
      await api.removeFromWatchlist(item.id);
      setItems((prev) => prev.filter((i) => i.id !== item.id));
    } finally {
      setBusyId(null);
    }
  };

  const pitchIt = async (item) => {
    setBusyId(item.id);
    try {
      const name = quotes[item.ticker]?.name || item.ticker;
      const pitch = await api.createThread(projectId, name, { ticker: item.ticker, direction: "long" });
      if (item.note) await api.createStickyNote(pitch.id, `From the watchlist: ${item.note}`);
      await api.removeFromWatchlist(item.id);
      openThread(pitch.id);
    } catch (err) {
      setError(err.message);
      setBusyId(null);
    }
  };

  return (
    <div className="pt">
      <div className="pt-header">
        <div>
          <h1 className="pt-title">Watchlist</h1>
          <p className="pt-subtitle">
            Names {projectName} is keeping an eye on. When one looks interesting, turn it into a pitch.
          </p>
        </div>
      </div>

      {canEdit && (
        <form className="pt-new wl-add" onSubmit={add}>
          <div className="pt-new-fields">
            <label className="pt-field pt-field-ticker">
              <span>Ticker</span>
              <input value={ticker} onChange={(e) => setTicker(e.target.value.toUpperCase())}
                placeholder="MSFT" maxLength={12} required />
            </label>
            <label className="pt-field pt-field-grow">
              <span>Why watch it? <em className="wl-optional">optional</em></span>
              <input value={note} onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Waiting for a pullback after earnings" maxLength={300} />
            </label>
            <button type="submit" className="pt-btn pt-btn-primary wl-add-btn" disabled={!ticker.trim() || adding}>
              <Icon name="add" /> {adding ? "Checking…" : "Add"}
            </button>
          </div>
          <p className="wl-hint">Use Yahoo Finance tickers: <code>AAPL</code>, <code>RR.L</code> for London, <code>MC.PA</code> for Paris.</p>
          {error && <p className="pt-error">{error}</p>}
        </form>
      )}

      {items === null ? (
        <div className="pt-loading">Loading watchlist…</div>
      ) : items.length === 0 ? (
        <div className="pt-empty">
          <Icon name="visibility" className="pt-empty-icon" />
          <p className="pt-empty-title">Nothing on the watchlist yet</p>
          <p className="pt-empty-text">Add tickers the club wants to track before anyone commits to a full pitch.</p>
        </div>
      ) : (
        <div className="wl-table-wrap">
          <table className="wl-table">
            <thead>
              <tr>
                <th scope="col">Company</th>
                <th scope="col" className="wl-num">Price</th>
                <th scope="col" className="wl-num">Today</th>
                <th scope="col">52-week</th>
                <th scope="col" className="wl-num">Fwd P/E</th>
                <th scope="col" className="wl-num">Mkt cap</th>
                <th scope="col">Note</th>
                {canEdit && <th scope="col"><span className="sr-only">Actions</span></th>}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const q = quotes[item.ticker];
                return (
                  <tr key={item.id}>
                    <th scope="row">
                      <span className="pt-ticker">{item.ticker}</span>
                      <span className="wl-name">{q?.name || (q === null ? "No data" : "…")}</span>
                    </th>
                    <td className="wl-num wl-strong">{q ? formatPrice(q.price, q.currency) : "—"}</td>
                    <td className="wl-num">{q ? <Change pct={q.change_pct} /> : "—"}</td>
                    <td>{q ? <YearPosition quote={q} /> : "—"}</td>
                    <td className="wl-num">{q ? formatRatio(q.pe_forward) : "—"}</td>
                    <td className="wl-num">{q ? formatCompactMoney(q.market_cap, q.currency) : "—"}</td>
                    <td className="wl-note">{item.note || <span className="wl-dim">—</span>}</td>
                    {canEdit && (
                      <td className="wl-actions">
                        <button className="pt-btn" disabled={busyId === item.id} onClick={() => pitchIt(item)}>
                          Pitch it
                        </button>
                        <button className="pp-icon-btn" disabled={busyId === item.id} onClick={() => remove(item)}
                          title={`Remove ${item.ticker}`} aria-label={`Remove ${item.ticker} from the watchlist`}>
                          <Icon name="close" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
