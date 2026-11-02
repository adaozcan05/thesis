import { useEffect, useState } from "react";
import { api } from "../api";
import { formatPrice, formatCompactMoney, formatPct, formatRatio, formatNumber } from "../format";
import Icon from "./Icon";
import PriceChart from "./PriceChart";

const RANGES = [
  { id: "1m", label: "1M", long: "1 month" },
  { id: "6m", label: "6M", long: "6 months" },
  { id: "1y", label: "1Y", long: "1 year" },
  { id: "5y", label: "5Y", long: "5 years" },
];

export function Change({ pct, suffix }) {
  if (pct == null) return null;
  const dir = pct > 0 ? "up" : pct < 0 ? "down" : "flat";
  return (
    <span className={`mk-change mk-change-${dir}`}>
      <Icon name={dir === "up" ? "arrow_drop_up" : dir === "down" ? "arrow_drop_down" : "remove"} />
      {formatPct(pct, { signed: true })}
      {suffix && <span className="mk-change-suffix">{suffix}</span>}
    </span>
  );
}

function RangeBar({ low, high, value, currency }) {
  if (low == null || high == null || value == null || high <= low) return <span>—</span>;
  const pos = Math.min(100, Math.max(0, ((value - low) / (high - low)) * 100));
  return (
    <div className="mk-range" aria-label={`52-week range ${formatPrice(low, currency)} to ${formatPrice(high, currency)}; current price is ${Math.round(pos)}% of the way up`}>
      <div className="mk-range-track"><span className="mk-range-marker" style={{ left: `${pos}%` }} /></div>
      <div className="mk-range-labels">
        <span>{formatPrice(low, currency)}</span>
        <span>{formatPrice(high, currency)}</span>
      </div>
    </div>
  );
}

function Stat({ label, children }) {
  return (
    <div className="mk-stat">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export default function MarketPanel({ ticker }) {
  const [range, setRange] = useState("1y");
  // Results are stored with the request they answer, so a stale response for a
  // previous ticker or range is ignored instead of needing to be reset.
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

  const quote = quoteRes.ticker === ticker ? quoteRes.data : null;
  const quoteError = quoteRes.ticker === ticker ? quoteRes.error : null;
  const historyError = historyRes.key === historyKey ? historyRes.error : null;
  // While a new range loads, keep showing the previous chart for the same ticker
  const history = historyRes.key?.startsWith(`${ticker}:`) ? historyRes.points : null;
  const historyRange = historyRes.key?.split(":")[1];

  if (!ticker) {
    return (
      <section className="mk mk-empty">
        <Icon name="candlestick_chart" />
        <p>Add a ticker to this pitch to see its price chart and key stats.</p>
      </section>
    );
  }

  if (quoteError) {
    return (
      <section className="mk mk-empty">
        <Icon name="error" />
        <p>
          No market data for <strong>{ticker}</strong>. Check the ticker: non-US listings need an
          exchange suffix, e.g. <code>RR.L</code> (London) or <code>MC.PA</code> (Paris).
        </p>
      </section>
    );
  }

  const cur = quote?.currency;
  const periodChange = history?.length > 1
    ? (history[history.length - 1].close / history[0].close - 1) * 100
    : null;
  const rangeLabel = RANGES.find((r) => r.id === historyRange)?.long;
  const asOf = quote ? new Date(quote.as_of * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : null;

  return (
    <section className="mk" aria-labelledby="mk-title">
      <h2 id="mk-title" className="sr-only">Market data for {ticker}</h2>
      <div className="mk-top">
        <div className="mk-price-block">
          {quote ? (
            <>
              <span className="mk-price">{formatPrice(quote.price, cur)}</span>
              <Change pct={quote.change_pct} suffix="today" />
            </>
          ) : <span className="mk-skeleton mk-skeleton-price" />}
        </div>
        <div className="mk-ranges" role="group" aria-label="Chart range">
          {RANGES.map((r) => (
            <button key={r.id} className={range === r.id ? "active" : ""} aria-pressed={range === r.id}
              onClick={() => setRange(r.id)}>
              {r.label}
            </button>
          ))}
        </div>
      </div>
      <p className="mk-sub">
        {periodChange != null && <><Change pct={periodChange} suffix={`over ${rangeLabel}`} /> · </>}
        {quote?.exchange && <>{quote.exchange} · </>}
        {cur && <>{cur} · </>}
        {asOf ? `Updated ${asOf}` : "Loading…"}
      </p>

      <div className="mk-chart">
        {historyError ? <p className="mk-chart-msg">Price history is unavailable right now.</p>
          : history ? <PriceChart key={historyRes.key} points={history} currency={cur} range={historyRange} />
          : <div className="mk-skeleton mk-skeleton-chart" />}
      </div>

      {quote && (
        <>
          <dl className="mk-stats">
            <Stat label="Market cap">{formatCompactMoney(quote.market_cap, cur)}</Stat>
            <Stat label="P/E (trailing)">{formatRatio(quote.pe_trailing)}</Stat>
            <Stat label="P/E (forward)">{formatRatio(quote.pe_forward)}</Stat>
            <Stat label="Dividend yield">{quote.dividend_yield != null ? formatPct(quote.dividend_yield) : "—"}</Stat>
            <Stat label="Beta">{formatNumber(quote.beta)}</Stat>
            <Stat label="52-week range">
              <RangeBar low={quote.year_low} high={quote.year_high} value={quote.price} currency={cur} />
            </Stat>
          </dl>
          <p className="mk-foot">
            {[quote.sector, quote.industry].filter(Boolean).join(" · ")}
            <span>Data from Yahoo Finance, may be delayed.</span>
          </p>
        </>
      )}
    </section>
  );
}
