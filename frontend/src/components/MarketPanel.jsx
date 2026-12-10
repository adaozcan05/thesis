import { useEffect, useState } from "react";
import { api } from "../api";
import { formatPrice, formatCompactMoney, formatPct, formatRatio, formatNumber } from "../format";
import PriceChart from "./PriceChart";

const RANGES = [
  { id: "1m", label: "1M", long: "1 month" },
  { id: "6m", label: "6M", long: "6 months" },
  { id: "1y", label: "1Y", long: "1 year" },
  { id: "5y", label: "5Y", long: "5 years" },
];

/** A signed percentage move, with an arrow so the direction doesn't rely on colour. */
export function Change({ pct, suffix }) {
  if (pct == null) return null;
  const dir = pct > 0 ? "up" : pct < 0 ? "down" : "flat";
  return (
    <span className={`change change-${dir}`}>
      <span aria-hidden="true">{dir === "up" ? "▲" : dir === "down" ? "▼" : "■"}</span>
      {formatPct(pct, { signed: true })}
      {suffix && <span className="change-suffix">{suffix}</span>}
    </span>
  );
}

/** Where the price sits between its 52-week low and high. */
export function RangeBar({ low, high, value, currency, compact = false }) {
  if (low == null || high == null || value == null || high <= low) return <span className="muted">—</span>;
  const pos = Math.min(100, Math.max(0, ((value - low) / (high - low)) * 100));
  const label = `52-week range ${formatPrice(low, currency)} to ${formatPrice(high, currency)}; the price is ${Math.round(pos)}% of the way up`;
  return (
    <div className={`range ${compact ? "range-compact" : ""}`} title={compact ? label : undefined}>
      <div className="range-track"><span className="range-marker" style={{ left: `${pos}%` }} /></div>
      {compact ? <span className="sr-only">{label}</span> : (
        <div className="range-labels num">
          <span>{formatPrice(low, currency)}</span>
          <span>{formatPrice(high, currency)}</span>
        </div>
      )}
    </div>
  );
}

function Stat({ label, wide = false, children }) {
  return (
    <div className={`quote-stat ${wide ? "quote-stat-wide" : ""}`}>
      <dt>{label}</dt>
      <dd className="num">{children}</dd>
    </div>
  );
}

export default function MarketPanel({ ticker }) {
  const [range, setRange] = useState("1y");
  // Each result is stored with the request it answers, so a late response for a
  // previous ticker or range is ignored rather than shown.
  const [quoteRes, setQuoteRes] = useState({ ticker: null });
  const [historyRes, setHistoryRes] = useState({ key: null });

  useEffect(() => {
    if (!ticker) return;
    let cancelled = false;
    api.getQuote(ticker)
      .then((data) => { if (!cancelled) setQuoteRes({ ticker, data }); })
      .catch((err) => { if (!cancelled) setQuoteRes({ ticker, error: err.message }); });
    return () => { cancelled = true; };
  }, [ticker]);

  const historyKey = `${ticker}:${range}`;
  useEffect(() => {
    if (!ticker) return;
    let cancelled = false;
    api.getPriceHistory(ticker, range)
      .then((h) => { if (!cancelled) setHistoryRes({ key: `${ticker}:${range}`, points: h.points }); })
      .catch((err) => { if (!cancelled) setHistoryRes({ key: `${ticker}:${range}`, error: err.message }); });
    return () => { cancelled = true; };
  }, [ticker, range]);

  if (!ticker) {
    return (
      <section className="section quote">
        <p className="section-note">Add a ticker to this pitch to see its price chart and key statistics.</p>
      </section>
    );
  }

  const quote = quoteRes.ticker === ticker ? quoteRes.data : null;
  const quoteError = quoteRes.ticker === ticker ? quoteRes.error : null;
  const historyError = historyRes.key === historyKey ? historyRes.error : null;
  // While a new range loads, keep the previous chart for the same ticker on screen
  const history = historyRes.key?.startsWith(`${ticker}:`) ? historyRes.points : null;
  const historyRange = historyRes.key?.split(":")[1];

  if (quoteError) {
    return (
      <section className="section quote">
        <p className="section-note">
          No market data for <strong>{ticker}</strong>. Non-US listings need an exchange suffix,
          e.g. <code>RR.L</code> (London) or <code>MC.PA</code> (Paris).
        </p>
      </section>
    );
  }

  const cur = quote?.currency;
  const periodChange = history?.length > 1 ? (history.at(-1).close / history[0].close - 1) * 100 : null;
  const rangeLabel = RANGES.find((r) => r.id === historyRange)?.long;
  const asOf = quote && new Date(quote.as_of * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  return (
    <section className="section quote" aria-labelledby="quote-title">
      <div className="section-head">
        <h2 className="section-title" id="quote-title">Market</h2>
        <div className="segmented segmented-sm" role="group" aria-label="Chart range">
          {RANGES.map((r) => (
            <button key={r.id} aria-pressed={range === r.id} onClick={() => setRange(r.id)}>{r.label}</button>
          ))}
        </div>
      </div>

      <div className="quote-price">
        {quote ? (
          <>
            <span className="quote-last num">{formatPrice(quote.price, cur)}</span>
            <Change pct={quote.change_pct} suffix="today" />
            {periodChange != null && <Change pct={periodChange} suffix={`over ${rangeLabel}`} />}
          </>
        ) : <span className="skeleton skeleton-price" />}
      </div>
      <p className="quote-meta">
        {[quote?.exchange, cur, asOf ? `as of ${asOf}` : "Loading…"].filter(Boolean).join(" · ")}
      </p>

      <div className="quote-chart">
        {historyError ? <p className="section-note">Price history is unavailable right now.</p>
          : history ? <PriceChart key={historyRes.key} points={history} currency={cur} />
          : <div className="skeleton skeleton-chart" />}
      </div>

      {quote && (
        <>
          <dl className="quote-stats">
            <Stat label="Market cap">{formatCompactMoney(quote.market_cap, cur)}</Stat>
            <Stat label="P/E, trailing">{formatRatio(quote.pe_trailing)}</Stat>
            <Stat label="P/E, forward">{formatRatio(quote.pe_forward)}</Stat>
            <Stat label="Dividend yield">{quote.dividend_yield != null ? formatPct(quote.dividend_yield) : "—"}</Stat>
            <Stat label="Beta">{formatNumber(quote.beta)}</Stat>
            <Stat label="52-week range" wide>
              <RangeBar low={quote.year_low} high={quote.year_high} value={quote.price} currency={cur} />
            </Stat>
          </dl>
          <p className="source">
            {[quote.sector, quote.industry].filter(Boolean).join(" · ")}
            <span>Source: Yahoo Finance, may be delayed.</span>
          </p>
        </>
      )}
    </section>
  );
}
