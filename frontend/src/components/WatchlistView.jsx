import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import useProjectStore from "../stores/projectStore";
import { canEditFund } from "../pitch";
import { formatPrice, formatCompactMoney, formatRatio } from "../format";
import Icon from "./Icon";
import PageHeader from "./PageHeader";
import { Change, RangeBar } from "./MarketPanel";

export default function WatchlistView({ projectId, projectName, projectRole }) {
  const openPitch = useProjectStore((s) => s.openPitch);
  const canEdit = canEditFund(projectRole);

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
    if (list.length) api.getQuotes(list.map((i) => i.ticker)).then(setQuotes).catch(() => {});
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

  // Turning a name into a pitch keeps the watchlist note as the pitch's first research note
  const pitchIt = async (item) => {
    setBusyId(item.id);
    try {
      const title = quotes[item.ticker]?.name || item.ticker;
      const pitch = await api.createPitch(projectId, { title, ticker: item.ticker, direction: "long" });
      if (item.note) await api.createStickyNote(pitch.id, `From the watchlist: ${item.note}`);
      await api.removeFromWatchlist(item.id);
      openPitch(pitch.id);
    } catch (err) {
      setError(err.message);
      setBusyId(null);
    }
  };

  return (
    <div className="page">
      <PageHeader kicker={projectName} title="Watchlist">
        Names the fund is keeping an eye on. When one looks interesting, turn it into a pitch.
      </PageHeader>

      {canEdit && (
        <form className="inline-form" onSubmit={add}>
          <label className="field field-ticker">
            <span>Ticker</span>
            <input value={ticker} onChange={(e) => setTicker(e.target.value.toUpperCase())} placeholder="MSFT" maxLength={12} required />
          </label>
          <label className="field field-grow">
            <span>Why watch it? <em className="muted">Optional</em></span>
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Waiting for a pullback after earnings" maxLength={300} />
          </label>
          <div className="inline-form-actions">
            <button type="submit" className="btn btn-primary" disabled={!ticker.trim() || adding}>
              {adding ? "Checking…" : "Add to watchlist"}
            </button>
          </div>
          <p className="hint">Yahoo Finance tickers: <code>AAPL</code>, <code>RR.L</code> for London, <code>MC.PA</code> for Paris.</p>
          {error && <p className="form-error">{error}</p>}
        </form>
      )}

      {items === null ? (
        <p className="loading">Loading watchlist…</p>
      ) : items.length === 0 ? (
        <div className="empty">
          <p className="empty-title">Nothing on the watchlist yet</p>
          <p>Add tickers the fund wants to track before anyone commits to a full pitch.</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Company</th>
                <th scope="col" className="num">Price</th>
                <th scope="col" className="num">Today</th>
                <th scope="col">52-week range</th>
                <th scope="col" className="num">Fwd P/E</th>
                <th scope="col" className="num">Mkt cap</th>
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
                      <span className="pitch-name">
                        <span className="ticker">{item.ticker}</span>
                        <span>{q?.name || (q === null ? "No data" : "…")}</span>
                      </span>
                    </th>
                    <td className="num strong">{q ? formatPrice(q.price, q.currency) : "—"}</td>
                    <td className="num">{q ? <Change pct={q.change_pct} /> : "—"}</td>
                    <td>{q ? <RangeBar low={q.year_low} high={q.year_high} value={q.price} currency={q.currency} compact /> : "—"}</td>
                    <td className="num">{q ? formatRatio(q.pe_forward) : "—"}</td>
                    <td className="num">{q ? formatCompactMoney(q.market_cap, q.currency) : "—"}</td>
                    <td className="watch-note">{item.note || <span className="muted">—</span>}</td>
                    {canEdit && (
                      <td className="row-actions">
                        <button className="btn btn-sm" disabled={busyId === item.id} onClick={() => pitchIt(item)}>Pitch it</button>
                        <button className="icon-btn" disabled={busyId === item.id} onClick={() => remove(item)}
                          aria-label={`Remove ${item.ticker} from the watchlist`} title="Remove">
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
