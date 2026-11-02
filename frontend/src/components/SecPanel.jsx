import { useEffect, useState } from "react";
import { api } from "../api";
import { formatCompactMoney, formatDay } from "../format";
import Icon from "./Icon";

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

  if (error) return <section className="mk sec"><p className="sec-note">SEC data is unavailable right now.</p></section>;
  if (!data) return <section className="mk sec"><div className="mk-skeleton sec-skeleton" /></section>;
  if (!data.sec_filer) {
    return (
      <section className="mk mk-empty sec">
        <Icon name="account_balance" />
        <p><strong>{ticker}</strong> doesn&apos;t file with the US SEC, so there are no EDGAR filings to show. Use the company&apos;s own annual report for its financials.</p>
      </section>
    );
  }

  const fin = data.financials;
  const KEY_ROWS = ["revenue", "revenue_growth", "gross_margin", "operating_margin", "net_income", "eps_diluted", "free_cash_flow"];
  const rows = showAll ? fin.rows : fin.rows.filter((r) => KEY_ROWS.includes(r.key));

  return (
    <section className="mk sec" aria-labelledby="sec-title">
      <div className="sec-head">
        <div>
          <h2 id="sec-title">Reported financials</h2>
          <p>{data.name} · from annual reports filed with the SEC · {fin.currency}</p>
        </div>
        <a className="pt-btn" href={`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${data.cik}`} target="_blank" rel="noopener noreferrer">
          EDGAR <Icon name="open_in_new" />
        </a>
      </div>

      {fin.rows.length > 0 ? (
        <div className="wl-table-wrap sec-table-wrap">
          <table className="wl-table sec-table">
            <thead>
              <tr>
                <th scope="col"><span className="sr-only">Figure</span></th>
                {fin.periods.map((p) => {
                  const l = fiscalLabel(p);
                  return <th key={p} scope="col" className="wl-num">{l.year}<span className="sec-period">{l.end}</span></th>;
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className={r.unit === "pct" ? "sec-derived" : ""}>
                  <th scope="row">{r.label}</th>
                  {fin.periods.map((p) => (
                    <td key={p} className="wl-num">{formatCell(r.values[p], r.unit, fin.currency)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="sec-note">No annual financials in the company&apos;s XBRL data.</p>}

      <div className="sec-actions">
        {fin.rows.length > rows.length || showAll ? (
          <button className="dc-toggle" onClick={() => setShowAll((s) => !s)} aria-expanded={showAll}>
            <Icon name={showAll ? "expand_less" : "expand_more"} />
            {showAll ? "Key figures only" : `All ${fin.rows.length} figures`}
          </button>
        ) : <span />}
        <span className="sec-note">Margins, growth and free cash flow are calculated from the reported figures.</span>
      </div>

      {data.filings.length > 0 && (
        <div className="sec-filings">
          <h3>Recent filings</h3>
          <ul>
            {data.filings.slice(0, 6).map((f) => (
              <li key={f.url}>
                <span className="sec-form">{f.form}</span>
                <a href={f.url} target="_blank" rel="noopener noreferrer">{f.description}</a>
                <span className="sec-date">{formatDay(f.filed)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
