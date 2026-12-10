import { useEffect, useState } from "react";
import { api } from "../api";
import { formatCompactMoney, formatDay } from "../format";
import Icon from "./Icon";

const KEY_ROWS = ["revenue", "revenue_growth", "gross_margin", "operating_margin", "net_income", "eps_diluted", "free_cash_flow"];

function formatCell(value, unit, currency) {
  if (value == null) return "—";
  if (unit === "pct") return `${value.toFixed(1)}%`;
  if (unit.includes("/")) return value.toFixed(2); // per-share, e.g. EPS
  return formatCompactMoney(value, currency);
}

function fiscalLabel(periodEnd) {
  const [y, m] = periodEnd.split("-").map(Number);
  const month = new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "short" });
  return { year: `FY${String(y).slice(2)}`, end: `to ${month} ${y}` };
}

/** Reported annual financials and recent filings from SEC EDGAR. */
export default function SecPanel({ ticker }) {
  const [res, setRes] = useState({ ticker: null });
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    if (!ticker) return;
    let cancelled = false;
    api.getSecReport(ticker)
      .then((data) => { if (!cancelled) setRes({ ticker, data }); })
      .catch((err) => { if (!cancelled) setRes({ ticker, error: err.message }); });
    return () => { cancelled = true; };
  }, [ticker]);

  if (!ticker) return null;
  const { data, error } = res.ticker === ticker ? res : {};

  const heading = <h2 className="section-title" id="fin-title">Reported financials</h2>;
  if (error || !data || !data.sec_filer) {
    return (
      <section className="section" aria-labelledby="fin-title">
        {heading}
        {error ? <p className="section-note">SEC data is unavailable right now.</p>
          : !data ? <div className="skeleton skeleton-table" />
          : <p className="section-note"><strong>{ticker}</strong> doesn&apos;t file with the US SEC, so there are no EDGAR filings. Use the company&apos;s own annual report for its financials.</p>}
      </section>
    );
  }

  const fin = data.financials;
  const rows = showAll ? fin.rows : fin.rows.filter((r) => KEY_ROWS.includes(r.key));

  return (
    <section className="section" aria-labelledby="fin-title">
      <div className="section-head">
        {heading}
        <a className="btn btn-sm" href={`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${data.cik}`} target="_blank" rel="noopener noreferrer">
          EDGAR <Icon name="open_in_new" />
        </a>
      </div>
      <p className="section-note">{data.name} · annual reports filed with the SEC · {fin.currency}</p>

      {fin.rows.length > 0 ? (
        <div className="table-wrap">
          <table className="table table-financials">
            <thead>
              <tr>
                <th scope="col"><span className="sr-only">Line item</span></th>
                {fin.periods.map((p) => {
                  const l = fiscalLabel(p);
                  return <th key={p} scope="col" className="num">{l.year}<span className="period-end">{l.end}</span></th>;
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className={r.unit === "pct" ? "is-derived" : ""}>
                  <th scope="row">{r.label}</th>
                  {fin.periods.map((p) => <td key={p} className="num">{formatCell(r.values[p], r.unit, fin.currency)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="section-note">No annual financials in the company&apos;s XBRL data.</p>}

      <div className="table-foot">
        {fin.rows.length > rows.length || showAll ? (
          <button className="link" onClick={() => setShowAll((s) => !s)} aria-expanded={showAll}>
            {showAll ? "Key figures only" : `Show all ${fin.rows.length} line items`}
          </button>
        ) : <span />}
        <span className="source">Margins, growth and free cash flow are calculated from the reported figures.</span>
      </div>

      {data.filings.length > 0 && (
        <div className="filings">
          <h3 className="subhead">Recent filings</h3>
          <ul>
            {data.filings.slice(0, 6).map((f) => (
              <li key={f.url}>
                <span className="filing-form">{f.form}</span>
                <a href={f.url} target="_blank" rel="noopener noreferrer">{f.description}</a>
                <span className="muted num">{formatDay(f.filed)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
