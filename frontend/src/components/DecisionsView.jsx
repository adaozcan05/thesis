import { useEffect, useState } from "react";
import { api } from "../api";
import useProjectStore from "../stores/projectStore";
import { formatPrice, formatPct, formatDate, toneOf } from "../format";
import PageHeader from "./PageHeader";
import Kpi from "./Kpi";
import { Change } from "./MarketPanel";
import { DirectionBadge } from "./PitchList";
import { VoteTally, OutcomeBadge } from "./Voting";

/** Price move since the decision, flipped for shorts so positive always means the call made money. */
function callReturn(decision, quote) {
  if (decision.price == null || !quote || quote.currency !== decision.currency) return null;
  const move = (quote.price / decision.price - 1) * 100;
  return decision.direction === "short" ? -move : move;
}

export default function DecisionsView({ projectId, projectName }) {
  const openPitch = useProjectStore((s) => s.openPitch);
  const [decisions, setDecisions] = useState(null);
  const [quotes, setQuotes] = useState({});

  useEffect(() => {
    let cancelled = false;
    api.listFundDecisions(projectId).then((rows) => {
      if (cancelled) return;
      setDecisions(rows);
      const tickers = [...new Set(rows.map((d) => d.ticker).filter(Boolean))];
      if (tickers.length) api.getQuotes(tickers).then((q) => { if (!cancelled) setQuotes(q); }).catch(() => {});
    }).catch(() => { if (!cancelled) setDecisions([]); });
    return () => { cancelled = true; };
  }, [projectId]);

  const header = (
    <PageHeader kicker={projectName} title="Decisions">
      Every call the committee has voted on, and how each stock has moved since.
    </PageHeader>
  );

  if (decisions === null) return <div className="page">{header}<p className="loading">Loading decisions…</p></div>;

  const approved = decisions.filter((d) => d.outcome === "approved");
  const returns = approved.map((d) => callReturn(d, quotes[d.ticker])).filter((r) => r != null);
  const avgReturn = returns.length ? returns.reduce((a, b) => a + b, 0) / returns.length : null;
  const hits = returns.filter((r) => r > 0).length;

  return (
    <div className="page">
      {header}

      {decisions.length === 0 ? (
        <div className="empty">
          <p className="empty-title">No decisions yet</p>
          <p>Move a pitch to Voting, let the committee vote, then close the vote. The result, the ballots and the share price at that moment are recorded here.</p>
        </div>
      ) : (
        <>
          <dl className="kpis">
            <Kpi label="Decisions" value={decisions.length} />
            <Kpi label="Approved" value={`${approved.length} of ${decisions.length}`} />
            <Kpi label="Average return, approved calls" tone={toneOf(avgReturn)}
              value={avgReturn == null ? "—" : formatPct(avgReturn, { signed: true, digits: 1 })}
              note={returns.length ? `${hits} of ${returns.length} in profit since the vote` : "Needs live prices"} />
          </dl>

          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Pitch</th>
                  <th scope="col">Outcome</th>
                  <th scope="col">Votes</th>
                  <th scope="col" className="num">Price at vote</th>
                  <th scope="col" className="num">Now</th>
                  <th scope="col" className="num" title="Price move since the vote; for shorts a fall counts as a gain">Call return</th>
                </tr>
              </thead>
              <tbody>
                {decisions.map((d) => {
                  const q = quotes[d.ticker];
                  const ret = callReturn(d, q);
                  return (
                    <tr key={d.id}>
                      <th scope="row">
                        <button className="pitch-name" onClick={() => openPitch(d.thread_id)}>
                          <span className="ticker">{d.ticker || "—"}</span>
                          <span>{d.pitch_title}</span>
                        </button>
                      </th>
                      <td>
                        <span className="cell-stack">
                          <OutcomeBadge outcome={d.outcome} />
                          {d.direction && <DirectionBadge direction={d.direction} />}
                        </span>
                      </td>
                      <td className="cell-tally"><VoteTally compact buy={d.buy_count} hold={d.hold_count} pass={d.pass_count} /></td>
                      <td className="num">
                        {d.price != null ? formatPrice(d.price, d.currency) : "—"}
                        <span className="cell-sub">{formatDate(d.created_at)}</span>
                      </td>
                      <td className="num">{q ? formatPrice(q.price, q.currency) : "—"}</td>
                      <td className="num">
                        {ret != null ? <Change pct={ret} /> : "—"}
                        {ret != null && d.outcome !== "approved" && <span className="cell-sub">if we had</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="source">
            Returns are price moves since each vote, flipped for shorts, excluding dividends and costs. This is a record of calls;
            for position sizes and performance against the S&amp;P 500, see Portfolio.
          </p>
        </>
      )}
    </div>
  );
}
