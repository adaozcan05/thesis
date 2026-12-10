import { useEffect, useState } from "react";
import { api } from "../api";
import useProjectStore from "../stores/projectStore";
import { formatNumber } from "../format";
import PageHeader from "./PageHeader";
import { Change } from "./MarketPanel";
import Icon from "./Icon";

const MARKETS = [
  { ticker: "^GSPC", label: "S&P 500" },
  { ticker: "^IXIC", label: "Nasdaq" },
  { ticker: "^FTSE", label: "FTSE 100" },
  { ticker: "^STOXX50E", label: "Euro Stoxx 50" },
  { ticker: "GBPUSD=X", label: "GBP/USD", digits: 4 },
];

function MarketStrip() {
  const [quotes, setQuotes] = useState(null);

  useEffect(() => {
    api.getQuotes(MARKETS.map((m) => m.ticker)).then(setQuotes).catch(() => setQuotes({}));
  }, []);

  const rows = MARKETS.filter((m) => quotes?.[m.ticker]);
  if (quotes && !rows.length) return null;

  return (
    <section className="market-strip" aria-label="Markets">
      {(quotes ? rows : MARKETS).map((m) => {
        const q = quotes?.[m.ticker];
        return (
          <div key={m.ticker} className="market-strip-item">
            <span className="market-strip-label">{m.label}</span>
            <span className="market-strip-value num">{q ? formatNumber(q.price, m.digits ?? 2) : "—"}</span>
            {q && <Change pct={q.change_pct} />}
          </div>
        );
      })}
    </section>
  );
}

// Pitch counts per fund, loaded after the list so a slow fund never blocks the page
function useFundCounts(projects) {
  const [counts, setCounts] = useState({});
  useEffect(() => {
    projects.forEach((p) => {
      api.listPitches(p.id).then((pitches) => {
        const n = (...stages) => pitches.filter((t) => stages.includes(t.stage)).length;
        setCounts((c) => ({ ...c, [p.id]: {
          active: n("idea", "researching"), voting: n("voting"), held: n("in_portfolio"),
        } }));
      }).catch(() => {});
    });
  }, [projects]);
  return counts;
}

function NewFund({ onCancel }) {
  const createProject = useProjectStore((s) => s.createProject);
  const [name, setName] = useState("");
  const [error, setError] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    try {
      await createProject(name.trim());
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <form className="inline-form" onSubmit={submit}>
      <label className="field field-grow">
        <span>Fund name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. King's Investment Society"
          maxLength={200} required autoFocus />
      </label>
      <div className="inline-form-actions">
        {onCancel && <button type="button" className="btn" onClick={onCancel}>Cancel</button>}
        <button type="submit" className="btn btn-primary" disabled={!name.trim()}>Create fund</button>
      </div>
      {error && <p className="form-error">{error}</p>}
    </form>
  );
}

const STEPS = [
  ["Create a fund", "One workspace for your investment club. Invite analysts as editors and the committee as admins."],
  ["Pitch a stock", "Each idea gets a ticker, a long or short view, live prices and the company's reported financials."],
  ["Pressure-test it", "The AI drafts the memo from your research, then argues the other side before the committee votes."],
  ["Track the calls", "Approved pitches go into a paper portfolio, measured against the S&P 500 over the same dates."],
];

export default function HomePage({ user }) {
  const { projects, openFund } = useProjectStore();
  const counts = useFundCounts(projects);
  const [creating, setCreating] = useState(false);

  const today = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const firstName = user?.display_name?.split(" ")[0];

  return (
    <div className="page">
      <PageHeader kicker={today} title={firstName ? `Welcome back, ${firstName}` : "Welcome back"}
        actions={projects.length > 0 && !creating && (
          <button className="btn btn-primary" onClick={() => setCreating(true)}><Icon name="add" /> New fund</button>
        )}>
        Markets at a glance, and the funds you research with.
      </PageHeader>

      <MarketStrip />

      {projects.length === 0 ? (
        <section className="section">
          <h2 className="section-title">Set up your first fund</h2>
          <ol className="steps">
            {STEPS.map(([title, text], i) => (
              <li key={title}>
                <span className="steps-num num">{String(i + 1).padStart(2, "0")}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
          <NewFund />
        </section>
      ) : (
        <section className="section">
          <h2 className="section-title">Your funds</h2>
          {creating && <NewFund onCancel={() => setCreating(false)} />}
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Fund</th>
                  <th scope="col">Your role</th>
                  <th scope="col" className="num">In research</th>
                  <th scope="col" className="num">At vote</th>
                  <th scope="col" className="num">Positions</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((p) => {
                  const c = counts[p.id];
                  return (
                    <tr key={p.id} className="row-link" onClick={() => openFund(p.id, p.name, p.role)}>
                      <th scope="row">
                        <button className="link-strong" onClick={(e) => { e.stopPropagation(); openFund(p.id, p.name, p.role); }}>
                          {p.name}
                        </button>
                      </th>
                      <td className="capitalize">{p.role}</td>
                      <td className="num">{c ? c.active : "—"}</td>
                      <td className="num">{c ? c.voting : "—"}</td>
                      <td className="num">{c ? c.held : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
